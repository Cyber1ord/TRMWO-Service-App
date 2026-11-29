// "rsvcam-receiver.exe --selftest": checks the whole chain on this computer without a real camera or NDI source.
//   1. the picture pipe: server -> the camera's own reader code
//   2. NDI: an NDI sender inside this program, received by the receiver code (picture + sound)
// Exit code 0 = all fine, 1 = something is broken, 2 = pipe is fine but NDI did not deliver (network?).
#include "core.h"
#include "../src/feed.h"
#include <cstdio>
#include <cstdarg>
#include <cmath>

static int g_fail = 0;
static void Say(const char* fmt, ...)
{
    va_list ap;
    va_start(ap, fmt);
    char buf[512];
    vsnprintf(buf, sizeof(buf), fmt, ap);
    va_end(ap);
    printf("%s\n", buf);
    fflush(stdout);
    Log(L"selftest: %S", buf);
}
#define CHECK(cond, ...) do { if (!(cond)) { g_fail++; Say("FAIL: " __VA_ARGS__); } else Say("ok:   " __VA_ARGS__); } while (0)

static bool Near(int a, int b, int tol) { return a >= b - tol && a <= b + tol; }

int RunSelfTest()
{
    Say("Revival Studio Camera receiver self-test");

    // ---- 1. the pipe ----------------------------------------------------------------------------------
    {
        FeedServer srv;
        bool started = srv.Start();
        CHECK(started, "picture pipe opens");
        if (started)
        {
            FeedClient cli;
            cli.Start();
            for (int i = 0; i < 100 && !srv.Connected(); i++) Sleep(50);
            CHECK(srv.Connected(), "the camera side connects to the pipe");

            std::vector<uint32_t> frame((size_t)kFeedW * kFeedH);
            for (int y = 0; y < kFeedH; y++)
                for (int x = 0; x < kFeedW; x++)
                    frame[(size_t)y * kFeedW + x] = 0xFF000000u | (uint32_t)(x & 255) << 16 | (uint32_t)(y & 255) << 8 | 77u;
            for (int i = 0; i < 150 && cli.Seq() == 0; i++) { srv.Publish(frame.data()); Sleep(33); }
            CHECK(cli.Seq() != 0, "a picture goes through the pipe");

            TestPattern tp;
            tp.Init(kFeedW, kFeedH);
            bool live = cli.Fetch(tp);
            CHECK(live, "the camera takes the live picture");
            if (live)
            {
                uint32_t want = 0xFF000000u | (uint32_t)(500 & 255) << 16 | (uint32_t)(300 & 255) << 8 | 77u;
                CHECK(tp.Pixels()[(size_t)300 * kFeedW + 500] == want, "pixel (500,300) arrives unchanged (%08X)", tp.Pixels()[(size_t)300 * kFeedW + 500]);
            }
            srv.NoSignal();
            Sleep(500);
            CHECK(!cli.Fetch(tp), "after 'no signal' the camera goes back to the test pattern");
            cli.Stop();
        }
    }

    // ---- 2. NDI loopback --------------------------------------------------------------------------------
    ndi::Lib& L = ndi::Get();
    CHECK(L.ok, "NDI runtime loads (%S)", L.ok ? L.from.c_str() : L.why.c_str());
    int ndiProblems = 0;
    if (L.ok && L.send_create)
    {
        const char* sendName = "RS Receiver Selftest";
        ndi::SendCreate sc = { sendName, nullptr, true, true };
        void* sender = L.send_create(&sc);
        CHECK(sender != nullptr, "NDI sender starts");
        if (sender)
        {
            FeedServer feed;      // not started: the receiver converts anyway (ConvertAlways)
            AudioOut audio;       // not started: only counts sound
            NdiReceiver rx(feed, audio);
            rx.ConvertAlways(true);
            rx.SetExtraIps("127.0.0.1");      // the finder with an address list must keep working
            rx.Start();

            const int W = 640, H = 360;
            std::vector<uint8_t> pic((size_t)W * H * 4);
            for (size_t i = 0; i < pic.size(); i += 4) { pic[i] = 200; pic[i + 1] = 100; pic[i + 2] = 50; pic[i + 3] = 255; }   // B,G,R,A
            const int N = 1600;     // 33 ms of sound
            std::vector<float> snd((size_t)N * 2);
            double ph = 0;

            ndi::VideoFrame vf = {};
            vf.xres = W; vf.yres = H; vf.FourCC = ndi::FourCC('B', 'G', 'R', 'A');
            vf.frame_rate_N = 30000; vf.frame_rate_D = 1001; vf.picture_aspect_ratio = 16.f / 9.f;
            vf.frame_format_type = ndi::Progressive; vf.p_data = pic.data(); vf.line_stride_in_bytes = W * 4;

            std::string chosen;
            ULONGLONG t0 = GetTickCount64();
            while (GetTickCount64() - t0 < 25000)
            {
                for (int i = 0; i < N; i++)
                {
                    float s = (float)(0.3 * sin(ph)); ph += 2 * 3.14159265358979 * 1000 / 48000;
                    snd[i] = s; snd[N + i] = s;       // planar: left then right
                }
                ndi::AudioFrame af = {};
                af.sample_rate = 48000; af.no_channels = 2; af.no_samples = N; af.p_data = snd.data(); af.channel_stride_in_bytes = N * (int)sizeof(float);
                L.send_send_video_v2(sender, &vf);
                L.send_send_audio_v2(sender, &af);

                if (chosen.empty())
                    for (auto& s : rx.Sources())
                        if (s.name.find(sendName) != std::string::npos) { chosen = s.name; rx.Select(chosen); Say("found the NDI source \"%s\"", chosen.c_str()); }
                if (rx.VideoFrames() >= 10 && rx.AudioSamples() >= 24000) break;
                Sleep(33);
            }
            bool gotVideo = rx.VideoFrames() >= 10, gotAudio = rx.AudioSamples() >= 24000;
            Say("NDI source %s; picture frames %llu, sound samples %llu", chosen.empty() ? "NOT found" : "found", rx.VideoFrames(), rx.AudioSamples());
            if (!gotVideo || !gotAudio) ndiProblems++;
            if (gotVideo)
            {
                uint32_t px = rx.Probe(kFeedW / 2, kFeedH / 2);
                int b = px & 255, g = (px >> 8) & 255, r = (px >> 16) & 255;
                CHECK(Near(b, 200, 2) && Near(g, 100, 2) && Near(r, 50, 2), "received picture colour is right (B%d G%d R%d)", b, g, r);
                uint32_t corner = rx.Probe(2, 2);
                CHECK(Near(corner & 255, 200, 2), "the 16:9 picture fills the frame (corner B%d)", (int)(corner & 255));
            }
            Say("stopping the receiver");
            rx.Stop();
            Say("receiver stopped, closing the NDI sender");
            L.send_destroy(sender);
            Say("NDI sender closed");
        }
    }

    Say("listing sound outputs");
    auto names = AudioOut::RenderDeviceNames();
    Say("sound outputs on this computer: %u", (unsigned)names.size());
    for (auto& n : names) Say("  - %S", n.c_str());
    Say("virtual microphone (VB-Cable CABLE Input): %s", [&] { for (auto& n : names) if (n.find(L"CABLE Input") != std::wstring::npos) return "found"; return "not installed here"; }());

    if (g_fail) { Say("SELF-TEST FAILED (%d)", g_fail); return 1; }
    if (ndiProblems) { Say("PIPE OK, but NDI did not deliver on this computer (network/discovery?) - try on a real PC"); return 2; }
    Say("SELF-TEST PASSED");
    return 0;
}
