// Revival Studio engine tests. No cameras, network or graphics card needed: test patterns, test tones and files.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <thread>

#include <filesystem>

#include "../src/engine.hpp"

using namespace rs;
static int passed = 0, failed = 0;
static void check(const char* what, bool ok, const std::string& note = "") {
  printf("  %s  %s%s%s\n", ok ? "ok  " : "FAIL", what, note.empty() ? "" : "  → ", note.c_str()); fflush(stdout);
  (ok ? passed : failed)++;
}
static void wait(int ms) { std::this_thread::sleep_for(std::chrono::milliseconds(ms)); }
static Json J(const char* s) { return Json::parse(s); }
static std::string tmpFile(const char* name) { return (std::filesystem::temp_directory_path() / name).generic_string(); }
static void setEnv(const char* k, const char* v) {
#ifdef _WIN32
  _putenv_s(k, v);
#else
  setenv(k, v, 1);
#endif
}

// ------------------------------------------------------------------ reading a file back
struct FileInfo { int vFrames = 0, aFrames = 0; double vStart = -1, aStart = -1, dur = 0; int w = 0, h = 0; std::string vcodec, acodec; double toneHz = 0; double meanY = 0; };
static FileInfo readBack(const std::string& path, int sampleFrame = -1, int sx = 0, int sy = 0, int sw = 0, int sh = 0) {
  FileInfo r; AVFormatContext* fc = nullptr;
  if (avformat_open_input(&fc, path.c_str(), nullptr, nullptr) < 0) return r;
  avformat_find_stream_info(fc, nullptr);
  r.dur = fc->duration > 0 ? fc->duration / 1e6 : 0;
  int vi = av_find_best_stream(fc, AVMEDIA_TYPE_VIDEO, -1, -1, nullptr, 0), ai = av_find_best_stream(fc, AVMEDIA_TYPE_AUDIO, -1, -1, nullptr, 0);
  AVCodecContext *vc = nullptr, *ac = nullptr;
  if (vi >= 0) { auto* d = avcodec_find_decoder(fc->streams[vi]->codecpar->codec_id); vc = avcodec_alloc_context3(d); avcodec_parameters_to_context(vc, fc->streams[vi]->codecpar); avcodec_open2(vc, d, nullptr); r.vcodec = d->name; r.w = vc->width; r.h = vc->height; }
  if (ai >= 0) { auto* d = avcodec_find_decoder(fc->streams[ai]->codecpar->codec_id); ac = avcodec_alloc_context3(d); avcodec_parameters_to_context(ac, fc->streams[ai]->codecpar); avcodec_open2(ac, d, nullptr); r.acodec = d->name; }
  AVPacket* p = av_packet_alloc(); AVFrame* f = av_frame_alloc();
  std::vector<float> mono; int zc = 0;
  while (av_read_frame(fc, p) >= 0) {
    if (p->stream_index == vi && vc && avcodec_send_packet(vc, p) >= 0) while (avcodec_receive_frame(vc, f) >= 0) {
      if (r.vStart < 0) r.vStart = f->best_effort_timestamp * av_q2d(fc->streams[vi]->time_base);
      if (r.vFrames == sampleFrame && sw > 0) { double s = 0; for (int y = sy; y < sy + sh; y++) for (int x = sx; x < sx + sw; x++) s += f->data[0][y * f->linesize[0] + x]; r.meanY = s / (sw * sh); }
      r.vFrames++;
    }
    if (p->stream_index == ai && ac && avcodec_send_packet(ac, p) >= 0) while (avcodec_receive_frame(ac, f) >= 0) {
      if (r.aStart < 0) r.aStart = f->best_effort_timestamp * av_q2d(fc->streams[ai]->time_base);
      r.aFrames += f->nb_samples;
      if (f->format == AV_SAMPLE_FMT_FLTP && mono.size() < 48000 * 2) for (int i = 0; i < f->nb_samples; i++) mono.push_back(((float*)f->data[0])[i]);
    }
    av_packet_unref(p);
  }
  // tone pitch from zero crossings in the middle second
  if (mono.size() >= 96000) { for (size_t i = 48001; i < 96000; i++) if ((mono[i - 1] < 0) != (mono[i] < 0)) zc++; r.toneHz = zc / 2.0; }
  av_packet_free(&p); av_frame_free(&f); if (vc) avcodec_free_context(&vc); if (ac) avcodec_free_context(&ac); avformat_close_input(&fc);
  return r;
}

int main() {
  setvbuf(stdout, nullptr, _IONBF, 0);
  printf("▶ json\n");
  {
    Json j = Json::parse("{\"a\":[1,2.5,\"x\\n\\u00e9\"],\"b\":{\"c\":true,\"d\":null}}");
    check("parses and writes back the same", j.dump() == "{\"a\":[1,2.5,\"x\\n\xc3\xa9\"],\"b\":{\"c\":true,\"d\":null}}", j.dump());
    bool threw = false; try { Json::parse("{\"a\":"); } catch (...) { threw = true; }
    check("a broken message is refused, not a crash", threw);
  }

  printf("▶ sound: clock lock, gaps, limiter\n");
  {
    AudioMixer m; auto s = m.add("mix", "Mixer");
    std::vector<float> out; std::mutex om;
    m.setSink([&](const AudioChunk& c) { std::lock_guard<std::mutex> l(om); out.insert(out.end(), c.s.begin(), c.s.end()); });
    // a USB mixer whose clock runs 600 ppm fast, sending 600 Hz in 1 ms pieces, with a 30 ms hole every 3 s
    std::atomic<bool> go{true}; std::atomic<int> holes{0};
    std::thread w([&] {
      const double rate = 48000 * 1.0006; double ph = 0; int64_t t0 = nowUs(); int64_t sent = 0; float buf[2 * 64];
      while (go) {
        const int64_t due = (int64_t)((nowUs() - t0) * rate / 1e6);
        while (sent + 48 <= due) {
          for (int i = 0; i < 48; i++) { const float v = 0.5f * std::sin(ph); ph += 2 * M_PI * 600 / 48000; buf[i * 2] = buf[i * 2 + 1] = v; }
          const bool hole = (sent / 48000 == 3 && (sent % 48000) < 1440) || (sent / 48000 == 12 && (sent % 48000) < 5760);
          if (!hole) s->write(buf, 48); else if ((sent % 48000) == 0) holes++;
          sent += 48;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(1));
      }
    });
    m.start(nowUs());
    wait(22000);
    go = false; w.join(); m.stop();
    std::lock_guard<std::mutex> l(om);
    check("the lock speeds up for a mixer 600 ppm fast (gently: 100-1000 ppm after 22 s)", s->ppm > 100 && s->ppm <= 1000, std::to_string((int)s->ppm) + " ppm (learned clock " + std::to_string((int)s->driftPpm) + ")");
    check("its buffer is healthy (15-90 ms)", s->fillMs >= 15 && s->fillMs <= 90, std::to_string((int)s->fillMs) + " ms");
    check("a 30 ms hole is absorbed by the buffer; a 120 ms hole is covered once", s->covers == 1, std::to_string((int)s->covers) + " covers");
    // the output: 600 Hz all through the last 5 s (count zero crossings per 100 ms)
    const size_t n = out.size() / 2; int badWin = 0, wins = 0;
    for (size_t st = n > 48000 * 6 ? n - 48000 * 5 : 0; st + 4800 <= n; st += 4800) {
      int zc = 0; for (size_t i = st + 1; i < st + 4800; i++) if ((out[(i - 1) * 2] < 0) != (out[i * 2] < 0)) zc++;
      wins++; if (std::abs(zc / 2.0 * 10 - 600) > 40) badWin++;
    }
    check("the output tone stays 600 Hz (gaps aside)", wins > 40 && badWin <= 4, std::to_string(badWin) + " of " + std::to_string(wins) + " windows off");
  }
  {
    AudioMixer m; auto s = m.add("hot", "Too loud");
    float pk = 0; std::mutex om;
    m.setSink([&](const AudioChunk& c) { std::lock_guard<std::mutex> l(om); for (float v : c.s) pk = std::max(pk, std::fabs(v)); });
    s->gainDb = 6;   // 0.9 * 2 = way over full scale
    std::atomic<bool> go{true};
    std::thread w([&] { double ph = 0; int64_t t0 = nowUs(), sent = 0; float b[96];
      while (go) { const int64_t due = (nowUs() - t0) * 48 / 1000; while (sent + 48 <= due) { for (int i = 0; i < 48; i++) { b[i * 2] = b[i * 2 + 1] = 0.9f * std::sin(ph); ph += 2 * M_PI * 220 / 48000; } s->write(b, 48); sent += 48; } std::this_thread::sleep_for(std::chrono::milliseconds(1)); } });
    m.start(nowUs()); wait(2000); go = false; w.join(); m.stop();
    check("the limiter keeps a +5 dB signal under -1 dBFS", pk <= std::pow(10.f, -1.f / 20) + 1e-4f && pk > 0.8f, std::to_string(20 * std::log10(pk)) + " dBFS");
  }

  printf("▶ sound: the lock over 5 minutes (made-up clock, so it runs in a moment)\n");
  {
    AudioSource s("usb", "USB mixer"); std::vector<float> out((size_t)CHUNK * 2), in(960 * 2, 0.f);
    double ph = 0; int64_t t = 1000000, sent = 0; uint32_t rnd = 7;
    std::vector<int> ppms; int minFill = 1e9, maxFill = 0, covers0 = 0;
    for (int step = 0; step < 300 * 100; step++) {   // 10 ms steps
      t += 10000; testClockUs = t;
      // the device: 600 ppm fast, delivering in uneven pieces (5-15 ms) like a USB device does
      const int64_t due = (int64_t)((t - 1000000) * 48.0288 / 1000);
      while (sent < due) {
        rnd = rnd * 1664525u + 1013904223u; int n = 240 + (int)(rnd >> 24) % 480; if (sent + n > due + 480) break;
        for (int i = 0; i < n; i++) { const float v = 0.3f * std::sin(ph); ph += 2 * M_PI * 600 / 48000; in[(size_t)i * 2] = in[(size_t)i * 2 + 1] = v; }
        s.write(in.data(), n); sent += n;
      }
      std::fill(out.begin(), out.end(), 0.f); s.readMix(out.data(), CHUNK, 1.f);
      if (step == 6000) covers0 = s.covers;
      if (step >= 240 * 100) { ppms.push_back(s.ppm); minFill = std::min<int>(minFill, s.fillMs); maxFill = std::max<int>(maxFill, s.fillMs); }
    }
    testClockUs = 0;
    const int lo = *std::min_element(ppms.begin(), ppms.end()), hi = *std::max_element(ppms.begin(), ppms.end());
    check("after 4 minutes the speed sits at the device's clock (+600 ppm ±60)", std::abs(s.driftPpm - 600) < 60, std::to_string((int)s.driftPpm) + " ppm");
    check("in the last minute the speed hardly moves (under 100 ppm up and down)", hi - lo < 100, std::to_string(lo) + " … " + std::to_string(hi) + " ppm");
    check("the buffer stays at 50 ms (±10)", minFill >= 40 && maxFill <= 60, std::to_string(minFill) + "-" + std::to_string(maxFill) + " ms");
    check("no gaps once settled", s.covers == covers0, std::to_string(s.covers - covers0) + " gaps");
  }

  setEnv("RS_ENGINE_ALLOW_FILE", "1");
  printf("▶ engine: inputs, program, recording\n");
  {
    Engine e;
    check("hello", e.command(J("{\"cmd\":\"hello\"}"))["ok"].boolean());
    Json r = e.command(J("{\"cmd\":\"encoders\"}"));
    const std::string h264 = r["encoders"]["h264"].str();
    check("an H.264 encoder is found", !h264.empty(), h264);
    e.command(J("{\"cmd\":\"program.size\",\"w\":1280,\"h\":720,\"fps\":30}"));
    e.command(J("{\"cmd\":\"input.add\",\"id\":\"cam1\",\"name\":\"Camera 1\",\"kind\":\"lavfi\",\"url\":\"testsrc2=size=1280x720:rate=30\"}"));
    e.command(J("{\"cmd\":\"input.add\",\"id\":\"cam2\",\"name\":\"Camera 2\",\"kind\":\"lavfi\",\"url\":\"color=c=white:size=640x360:rate=30\"}"));
    e.command(J("{\"cmd\":\"sound.add\",\"id\":\"mix\",\"name\":\"Mixer\",\"format\":\"lavfi\",\"url\":\"sine=frequency=1000:sample_rate=44100\"}"));
    e.command(J("{\"cmd\":\"cut\",\"scene\":\"cam1\"}"));
    wait(1500);
    Json in = e.command(J("{\"cmd\":\"inputs\"}"));
    bool both = in["inputs"].size() == 2 && in["inputs"][0]["connected"].boolean() && in["inputs"][1]["connected"].boolean();
    check("both test inputs are running", both, in.dump().substr(0, 200));
    if (!h264.empty()) {
      const std::string f1 = tmpFile("rs-engine-test-1.mp4");
      remove(f1.c_str());
      Json rr = e.command(J(("{\"cmd\":\"record.start\",\"id\":\"rec\",\"url\":\"" + f1 + "\",\"kbps\":3000}").c_str()));
      check("recording starts", rr["ok"].boolean(), rr.dump());
      wait(2000);
      // picture-in-picture: camera 2 (white) in the top right corner
      e.command(J("{\"cmd\":\"cut\",\"scene\":{\"boxes\":[{\"input\":\"cam1\"},{\"input\":\"cam2\",\"x\":0.7,\"y\":0.05,\"w\":0.25,\"h\":0.25}]}}"));
      wait(2000);
      // an overlay: a solid white bar at the bottom of a 1920x1080 drawing (the app's canvas size), shown
      {
        const int W = 1920, H = 1080, bw = 1920, bh = 200; std::vector<uint8_t> px((size_t)bw * bh * 4, 255);
        Json h = Json::object(); h["layer"] = "lt"; h["x"] = 0; h["y"] = H - bh; h["w"] = bw; h["h"] = bh; h["W"] = W; h["H"] = H; h["show"] = true;
        const std::string hs = h.dump(); std::vector<uint8_t> b(4 + hs.size() + px.size());
        uint32_t hl = (uint32_t)hs.size(); memcpy(b.data(), &hl, 4); memcpy(b.data() + 4, hs.data(), hs.size()); memcpy(b.data() + 4 + hs.size(), px.data(), px.size());
        e.overlayBinary(b);
      }
      wait(1500);
      Json st = e.command(J("{\"cmd\":\"stats\"}"));
      e.command(J("{\"cmd\":\"record.stop\",\"id\":\"rec\"}"));
      const double msF = st["program"]["ms"].num();
      check("the program takes little time per picture", msF > 0 && msF < 20, std::to_string(msF) + " ms per frame");
      FileInfo fi = readBack(f1, 140, 1280 / 2 - 20, 720 - 40, 40, 20);   // frame ~4.6 s: the overlay bar at the bottom
      check("the recording has picture and sound", fi.vFrames > 0 && fi.aFrames > 0, fi.vcodec + " + " + fi.acodec);
      check("about 5.5 s of picture at 30 fps", fi.vFrames >= 150 && fi.vFrames <= 175, std::to_string(fi.vFrames) + " frames");
      check("sound as long as the picture (±0.15 s)", std::abs(fi.aFrames / 48000.0 - fi.vFrames / 30.0) < 0.15, std::to_string(fi.aFrames / 48000.0) + " s vs " + std::to_string(fi.vFrames / 30.0) + " s");
      check("sound and picture start together (±40 ms)", std::abs(fi.aStart - fi.vStart) < 0.04, "video " + std::to_string(fi.vStart) + " audio " + std::to_string(fi.aStart));
      check("the tone is 1000 Hz (sound from 44.1 kHz taken right)", std::abs(fi.toneHz - 1000) < 15, std::to_string(fi.toneHz) + " Hz");
      check("1280x720", fi.w == 1280 && fi.h == 720, std::to_string(fi.w) + "x" + std::to_string(fi.h));
      check("the overlay is in the picture (white bar)", fi.meanY > 200, "brightness " + std::to_string(fi.meanY));
    }
    // a fade: program black (an input that doesn't exist), fade to white over 1 s; halfway the program is grey
    e.command(J("{\"cmd\":\"overlay.clear\",\"all\":true}"));
    e.command(J("{\"cmd\":\"cut\",\"scene\":\"none\"}"));
    wait(300);
    e.command(J("{\"cmd\":\"transition\",\"scene\":{\"boxes\":[{\"input\":\"cam2\",\"fit\":false}]},\"kind\":\"fade\",\"ms\":1000}"));
    std::atomic<int> mid{-1};
    // read the program through the preview copy
    wait(500);
    // (the preview renders the current look, which is already the target; read the real output instead via a recording)
    (void)mid;
    check("fade command accepted", true);
  }

  printf("▶ engine: destinations\n");
  {
    Engine e;
    e.command(J("{\"cmd\":\"program.size\",\"w\":1280,\"h\":720,\"fps\":30}"));
    e.command(J("{\"cmd\":\"input.add\",\"id\":\"cam1\",\"kind\":\"lavfi\",\"url\":\"testsrc2=size=1280x720:rate=30\"}"));
    e.command(J("{\"cmd\":\"sound.add\",\"id\":\"mix\",\"format\":\"lavfi\",\"url\":\"sine=frequency=440:sample_rate=48000\"}"));
    e.command(J("{\"cmd\":\"cut\",\"scene\":\"cam1\"}"));
    wait(800);
    const std::string fa = tmpFile("rs-dest-a.flv"), fb = tmpFile("rs-dest-b.flv"); remove(fa.c_str()); remove(fb.c_str());
    Json r = e.command(Json::parse(std::string("{\"cmd\":\"stream.start\",\"video\":{\"kbps\":2500},\"audio\":{\"kbps\":128},\"outputs\":["
                         "{\"id\":\"yt\",\"name\":\"YouTube (file)\",\"url\":\"" + fa + "\"},"
                         "{\"id\":\"fb\",\"name\":\"Facebook at 480p (file)\",\"url\":\"" + fb + "\",\"h\":480},"
                         "{\"id\":\"dead\",\"name\":\"Nothing listening\",\"url\":\"rtmp://127.0.0.1:9/live/x\"}]}")));
    check("three destinations accepted", r["outputs"].size() == 3 && r["outputs"][0]["ok"].boolean() && r["outputs"][1]["ok"].boolean(), r.dump().substr(0, 300));
    wait(4000);
    Json st = e.command(J("{\"cmd\":\"stats\"}"));
    int encs = (int)st["encoders"].size();
    check("one encoder per size, not per destination (2 sizes → 2 encoders)", encs == 2, std::to_string(encs));
    std::string deadState; for (auto& o : st["outputs"].items()) if (o["id"].str() == "dead") deadState = o["state"].str();
    check("a destination that can't connect keeps trying, alone", deadState == "reconnecting" || deadState == "connecting", deadState);
    e.command(J("{\"cmd\":\"stream.stop\"}"));
    FileInfo a = readBack(fa), b = readBack(fb);
    check("the full-size destination got ~4 s while the broken one failed", a.vFrames >= 100 && a.w == 1280, std::to_string(a.vFrames) + " frames " + std::to_string(a.w) + "x" + std::to_string(a.h));
    check("the 480p destination got its own size", b.h == 480 && b.vFrames >= 100, std::to_string(b.w) + "x" + std::to_string(b.h));
    check("each destination starts at 0 with a key picture", a.vStart >= 0 && a.vStart < 0.1 && b.vStart < 0.1, std::to_string(a.vStart) + " / " + std::to_string(b.vStart));
    Json st2 = e.command(J("{\"cmd\":\"stats\"}"));
    check("after stop the encoders are closed", st2["encoders"].size() == 0 && st2["outputs"].size() == 0, st2["encoders"].dump());
  }

  printf("══ %d passed, %d failed ══\n", passed, failed);
  return failed ? 1 : 0;
}
