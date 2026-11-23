#include "engine.hpp"

extern "C" {
#include <libavdevice/avdevice.h>
#include <libavutil/base64.h>
}
#include <cmath>
#include <cstring>
#ifdef _WIN32
#include <process.h>
#else
#include <unistd.h>
#endif

namespace rs {

Engine::Engine() : t0_(nowUs()), comp_([this](const std::string& id) { return findInput(id); }) {
  avdevice_register_all();
  avformat_network_init();
  av_log_set_level(AV_LOG_ERROR);
  // the program and the sound run from the start (so the preview and the meters work before going live)
  comp_.configure(1920, 1080, 30, 1);
  comp_.addSink("enc", [this](FrameRef f, int64_t n) {
    std::vector<std::shared_ptr<VideoPipe>> ps;
    { std::lock_guard<std::mutex> l(pipeM_); for (auto& kv : vpipes_) ps.push_back(kv.second); }
    for (auto& p : ps) p->push(f, n);
    std::lock_guard<std::mutex> l(ndiM_);
    if (ndi_) ndi_->video(f.get(), comp_.fpsN(), comp_.fpsD());
  });
  mix_.setSink([this](const AudioChunk& c) {
    std::vector<std::shared_ptr<AudioPipe>> ps;
    { std::lock_guard<std::mutex> l(pipeM_); for (auto& kv : apipes_) ps.push_back(kv.second); }
    for (auto& p : ps) p->push(c);
    std::lock_guard<std::mutex> l(ndiM_);
    if (ndi_) ndi_->audio(c.s.data(), CHUNK);
  });
  comp_.start(t0_);
  mix_.start(t0_);
  statRun_ = true; statTh_ = std::thread([this] { statsLoop(); });
}

Engine::~Engine() {
  prevRun_ = false; if (prevTh_.joinable()) prevTh_.join();
  statRun_ = false; if (statTh_.joinable()) statTh_.join();
  { std::map<std::string, std::shared_ptr<Output>> o; { std::lock_guard<std::mutex> l(pipeM_); o.swap(outs_); } for (auto& kv : o) kv.second->stop(); }
  comp_.stop(); mix_.stop();
  { std::lock_guard<std::mutex> l(pipeM_); for (auto& kv : vpipes_) kv.second->stop(); for (auto& kv : apipes_) kv.second->stop(); vpipes_.clear(); apipes_.clear(); }
  std::lock_guard<std::mutex> l(inM_);
  for (auto& kv : inputs_) kv.second->stop();
  for (auto& kv : sounds_) kv.second->stop();
}

VideoInput* Engine::findInput(const std::string& id) {
  std::lock_guard<std::mutex> l(inM_);
  auto it = inputs_.find(id); return it == inputs_.end() ? nullptr : it->second.get();
}

static Json ok(Json j = Json::object()) { j["ok"] = true; return j; }
static Json fail(const std::string& m) { Json j = Json::object(); j["ok"] = false; j["error"] = m; return j; }

std::shared_ptr<VideoPipe> Engine::videoPipe(const VideoCfg& c, std::string* key, std::string* err) {
  *key = c.codec + ":" + c.encoder + ":" + std::to_string(c.w) + "x" + std::to_string(c.h) + ":" + std::to_string(c.kbps);
  std::lock_guard<std::mutex> l(pipeM_);
  auto it = vpipes_.find(*key); if (it != vpipes_.end()) return it->second;
  auto p = std::make_shared<VideoPipe>(c); p->t0Us = t0_;
  if (!p->open(err)) return nullptr;
  vpipes_[*key] = p; return p;
}
std::shared_ptr<AudioPipe> Engine::audioPipe(const AudioCfg& c, std::string* key, std::string* err) {
  *key = c.encoder + ":" + std::to_string(c.kbps);
  std::lock_guard<std::mutex> l(pipeM_);
  auto it = apipes_.find(*key); if (it != apipes_.end()) return it->second;
  auto p = std::make_shared<AudioPipe>(c); p->t0Us = t0_;
  if (!p->open(err)) return nullptr;
  apipes_[*key] = p; return p;
}
void Engine::dropUnusedPipes() {
  std::vector<std::shared_ptr<VideoPipe>> v; std::vector<std::shared_ptr<AudioPipe>> a;
  {
    std::lock_guard<std::mutex> l(pipeM_);
    for (auto it = vpipes_.begin(); it != vpipes_.end();) { if (!it->second->subscribers()) { v.push_back(it->second); it = vpipes_.erase(it); } else ++it; }
    for (auto it = apipes_.begin(); it != apipes_.end();) { if (!it->second->subscribers()) { a.push_back(it->second); it = apipes_.erase(it); } else ++it; }
  }
  for (auto& p : v) p->stop();
  for (auto& p : a) p->stop();
}

// a destination or a recording. Streams share the main encode; a smaller size or other format gets its own (shared by all who want it).
Json Engine::startOutput(const Json& o, bool record) {
  OutputSpec s; s.id = o["id"].str(); s.name = o["name"].str(s.id); s.url = o["url"].str(); s.format = o["format"].str(); s.record = record;
  if (s.id.empty() || s.url.empty()) return fail("an output needs an id and an address");
  if (!record && !(s.url.rfind("rtmp://", 0) == 0 || s.url.rfind("rtmps://", 0) == 0 || s.url.rfind("srt://", 0) == 0 || s.url.rfind("udp://", 0) == 0 || getenv("RS_ENGINE_ALLOW_FILE")))
    return fail("The server address should start with rtmp://, rtmps:// or srt://");
  { std::lock_guard<std::mutex> l(pipeM_); if (outs_.count(s.id)) return fail("already running"); }
  const Json& sv = streamCfg_["video"];
  const Json& sa = streamCfg_["audio"];
  VideoCfg vc; vc.codec = o["codec"].str(record ? "h264" : "h264");
  vc.w = comp_.width(); vc.h = comp_.height(); vc.fpsN = comp_.fpsN(); vc.fpsD = comp_.fpsD();
  vc.kbps = sv["kbps"].i(6000); vc.preset = sv["preset"].str();
  const std::string mode = sv["encoder"].str("auto");
  const int wantH = o["h"].i(0), wantK = o["kbps"].i(0);
  if (wantH > 0 && wantH < vc.h) { vc.w = (int)std::lround((double)vc.w * wantH / vc.h) & ~1; vc.h = wantH & ~1; if (!wantK) vc.kbps = wantH >= 1080 ? std::min(vc.kbps, 6000) : wantH >= 720 ? std::min(vc.kbps, 4000) : std::min(vc.kbps, 1500); }
  if (wantK > 0) vc.kbps = std::min(vc.kbps, wantK);
  if (record && o["kbps"].i(0) > 0) vc.kbps = o["kbps"].i();
  vc.encoder = bestVideoEncoder(vc.codec, mode, vc.codec == "h264" ? &hwName_ : nullptr);
  if (vc.encoder.empty()) return fail("No " + vc.codec + " encoder works on this computer");
  AudioCfg ac; ac.codec = o["acodec"].str("aac"); ac.kbps = o["akbps"].i(sa["kbps"].i(160)); ac.encoder = bestAudioEncoder(ac.codec);
  if (ac.encoder.empty()) return fail("No " + ac.codec + " sound encoder");
  std::string vk, ak, err;
  auto vp = videoPipe(vc, &vk, &err);
  if (!vp && vc.encoder != "libx264" && vc.codec == "h264") {   // the graphics card refused (busy, driver): the processor instead
    LOGW("%s; using the processor encoder instead", err.c_str());
    vc.encoder = bestVideoEncoder("h264", "software"); err.clear(); vp = videoPipe(vc, &vk, &err);
  }
  if (!vp) return fail(err);
  auto ap = audioPipe(ac, &ak, &err);
  if (!ap && ac.encoder != "aac" && ac.codec == "aac") { ac.encoder = "aac"; err.clear(); ap = audioPipe(ac, &ak, &err); }
  if (!ap) { dropUnusedPipes(); return fail(err); }
  s.maxQueueMs = o["maxQueueMs"].i(record ? 600000 : 3000);
  auto out = std::make_shared<Output>(s, vp->ctx(), ap->ctx());
  { std::lock_guard<std::mutex> l(pipeM_); outs_[s.id] = out; outPipes_[s.id] = {vk, ak}; }
  out->start();
  std::weak_ptr<Output> w = out;
  const int pre = record ? std::max(0, std::min(o["preroll"].i(0), prSecs_)) : 0;
  int preGot = 0;
  if (pre > 0 && vk == prV_ && ak == prA_) {
    // Mark: the recording starts with the last seconds (from the key picture at or just before that moment)
    out->beginHold();
    vp->subscribe(s.id, [w](const Packet& p) { if (auto o = w.lock()) o->feed(p); });
    ap->subscribe(s.id, [w](const Packet& p) { if (auto o = w.lock()) o->feed(p); });
    std::vector<Packet> before;
    {
      std::lock_guard<std::mutex> l(prM_);
      const int64_t target = nowUs() - (int64_t)pre * 1000000;
      size_t k = pr_.size();
      for (size_t i = 0; i < pr_.size(); i++) if (pr_[i].kind == 0 && pr_[i].key) { if (pr_[i].us <= target || k == pr_.size()) k = i; if (pr_[i].us > target) break; }
      if (k < pr_.size()) { const int64_t ku = pr_[k].us; for (size_t i = k; i < pr_.size(); i++) if (pr_[i].kind == 0 || pr_[i].us >= ku) before.push_back(pr_[i]); preGot = (int)((nowUs() - ku) / 1000000); }
    }
    out->prefill(before);
    out->endHold();
  } else {
    vp->subscribe(s.id, [w](const Packet& p) { if (auto o = w.lock()) o->feed(p); });
    ap->subscribe(s.id, [w](const Packet& p) { if (auto o = w.lock()) o->feed(p); });
    vp->forceKey();   // a new destination starts at once instead of waiting up to 2 s for the next key picture
  }
  LOGI("%s %s: %s %dx%d %d kbps + %s %d kbps", record ? "Recording" : "Destination", s.name.c_str(), vc.encoder.c_str(), vc.w, vc.h, vc.kbps, ac.encoder.c_str(), ac.kbps);
  Json r = ok(); r["encoder"] = vc.encoder; r["hw"] = hwName_; r["w"] = vc.w; r["h"] = vc.h; r["kbps"] = vc.kbps; r["audio"] = ac.encoder;
  if (pre > 0) r["preroll"] = preGot;
  return r;
}

void Engine::stopOutput(const std::string& id) {
  std::shared_ptr<Output> o; std::pair<std::string, std::string> pk;
  {
    std::lock_guard<std::mutex> l(pipeM_);
    auto it = outs_.find(id); if (it == outs_.end()) return;
    o = it->second; outs_.erase(it); pk = outPipes_[id]; outPipes_.erase(id);
  }
  o->stop();   // still fed while it ends (so the last pictures arrive), then let go
  {
    std::lock_guard<std::mutex> l(pipeM_);
    if (vpipes_.count(pk.first)) vpipes_[pk.first]->unsubscribe(id);
    if (apipes_.count(pk.second)) apipes_[pk.second]->unsubscribe(id);
  }
  dropUnusedPipes();
}

void Engine::overlayBinary(const std::vector<uint8_t>& b) {
  if (b.size() < 4) return;
  const uint32_t hl = b[0] | b[1] << 8 | b[2] << 16 | (uint32_t)b[3] << 24;
  if (4 + (size_t)hl > b.size()) return;
  Json h; try { h = Json::parse(std::string((const char*)b.data() + 4, hl)); } catch (...) { return; }
  const uint8_t* px = b.data() + 4 + hl; const size_t n = b.size() - 4 - hl;
  const std::string id = h["layer"].str("main");
  if (!comp_.overlayPut(id, h["x"].i(), h["y"].i(), h["w"].i(), h["h"].i(), h["W"].i(), h["H"].i(), px, n)) LOGW("Overlay %s: bad picture", id.c_str());
  if (h.has("show")) comp_.overlayShow(id, h["show"].boolean(), h["fadeMs"].i(0), h["z"].i(0));
}

void Engine::frameBinary(const std::vector<uint8_t>& b) {
  if (b.size() < 4) return;
  const uint32_t hl = b[0] | b[1] << 8 | b[2] << 16 | (uint32_t)b[3] << 24;
  if (4 + (size_t)hl > b.size()) return;
  Json h; try { h = Json::parse(std::string((const char*)b.data() + 4, hl)); } catch (...) { return; }
  std::lock_guard<std::mutex> l(inM_);
  auto it = inputs_.find(h["input"].str());
  if (it == inputs_.end()) return;
  if (auto* p = dynamic_cast<PageInput*>(it->second.get())) p->putJpeg(b.data() + 4 + hl, b.size() - 4 - hl);
}

Json Engine::status() {
  Json j = Json::object(); j["type"] = "stats"; j["program"] = comp_.stats();
  Json ins = Json::array(); { std::lock_guard<std::mutex> l(inM_); for (auto& kv : inputs_) ins.push(kv.second->status()); } j["inputs"] = ins;
  Json enc = Json::array(), outs = Json::array();
  {
    std::lock_guard<std::mutex> l(pipeM_);
    for (auto& kv : vpipes_) { Json e = Json::object(); e["key"] = kv.first; e["encoder"] = kv.second->encoderName(); e["frames"] = (int64_t)kv.second->encoded; e["dropped"] = (int64_t)kv.second->dropped; e["ms"] = std::round(kv.second->msPerFrame.load() * 10) / 10; enc.push(e); }
    for (auto& kv : outs_) outs.push(kv.second->status());
  }
  j["encoders"] = enc; j["outputs"] = outs; j["audioMs"] = (int64_t)(mix_.samplesOut() * 1000 / SR);
  return j;
}

void Engine::statsLoop() {
  int n = 0;
  while (statRun_) {
    std::this_thread::sleep_for(std::chrono::milliseconds(100));
    if (!ctl_.connected()) continue;
    emit(mix_.meters());                     // meters 10 times a second
    if (++n % 10 == 0) emit(status());       // the rest once a second
  }
}

// small JPEG pictures for the app's screen: the program (with overlays), the preview look and each input
void Engine::previewLoop() {
  setThreadPrio(Prio::Background);
  const AVCodec* jc = avcodec_find_encoder(AV_CODEC_ID_MJPEG);
  std::map<std::string, Scaler> sc;
  AVPacket* pk = av_packet_alloc();
  while (prevRun_) {
    Json cfg; { std::lock_guard<std::mutex> l(prevM_); cfg = prevCfg_; }
    const int fps = std::max(1, std::min(30, cfg["fps"].i(10)));
    const int64_t next = nowUs() + 1000000 / fps;
    if (!ctl_.connected() || !jc) { sleepUntilUs(next); continue; }
    auto jpeg = [&](const std::string& src, FrameRef f) {
      if (!f) return;
      AVCodecContext* c = avcodec_alloc_context3(jc);
      c->width = f->width; c->height = f->height; c->time_base = {1, 30}; c->pix_fmt = AV_PIX_FMT_YUVJ420P; c->color_range = AVCOL_RANGE_JPEG;
      c->flags |= AV_CODEC_FLAG_QSCALE; c->global_quality = FF_QP2LAMBDA * cfg["q"].i(5);
      if (avcodec_open2(c, jc, nullptr) >= 0) {
        auto j = newVideoFrame(f->width, f->height, AV_PIX_FMT_YUVJ420P);
        if (j && sc[src].run(f.get(), j.get(), SWS_POINT)) {
          j->pts = 0; j->quality = c->global_quality;
          if (avcodec_send_frame(c, j.get()) >= 0 && avcodec_receive_packet(c, pk) >= 0) {
            Json h = Json::object(); h["src"] = src; h["w"] = f->width; h["h"] = f->height;
            ctl_.sendWithHeader(MSG_PREVIEW, h.dump(), pk->data, pk->size); av_packet_unref(pk);
          }
        }
      }
      avcodec_free_context(&c);
    };
    const int pw = cfg["w"].i(640) & ~1, ph = cfg["h"].i(360) & ~1, tw = cfg["tw"].i(320) & ~1, th = cfg["th"].i(180) & ~1;
    if (cfg["program"].boolean(true)) jpeg("program", comp_.renderScene(comp_.program(), pw, ph, true));
    if (cfg["preview"].boolean(true)) jpeg("preview", comp_.renderScene(comp_.preview(), pw, ph, false));
    for (auto& id : cfg["inputs"].items()) {   // the inputs as they come (the app puts each tile's turning and colour on itself)
      VideoInput* in = findInput(id.str()); FrameRef f = in ? in->latest() : nullptr; if (!f) continue;
      const int w = tw, h = std::max(2, (int)std::lround((double)tw * f->height / f->width)) & ~1;
      auto t = newVideoFrame(w, std::min(h, th * 2)); if (!t) continue;
      if (sc["raw:" + id.str()].run(f.get(), t.get(), SWS_FAST_BILINEAR)) jpeg("input:" + id.str(), t);
    }
    sleepUntilUs(next);
  }
  av_packet_free(&pk);
}

Json Engine::prerollSet(bool on, int secs) {
  // off, or the size changed: let go of the earlier one
  { std::lock_guard<std::mutex> l(pipeM_); if (vpipes_.count(prV_)) vpipes_[prV_]->unsubscribe("preroll"); if (apipes_.count(prA_)) apipes_[prA_]->unsubscribe("preroll"); }
  { std::lock_guard<std::mutex> l(prM_); pr_.clear(); prSecs_ = 0; }
  prV_.clear(); prA_.clear(); dropUnusedPipes();
  if (!on || secs <= 0) return ok();
  // the same encoders the stream uses (same size and rate), so while live it costs nothing extra
  const Json& sv = streamCfg_["video"]; const Json& sa = streamCfg_["audio"];
  VideoCfg vc; vc.w = comp_.width(); vc.h = comp_.height(); vc.fpsN = comp_.fpsN(); vc.fpsD = comp_.fpsD(); vc.kbps = sv["kbps"].i(6000); vc.preset = sv["preset"].str();
  vc.encoder = bestVideoEncoder("h264", sv["encoder"].str("auto"), &hwName_);
  if (vc.encoder.empty()) return fail("No H.264 encoder works on this computer");
  AudioCfg ac; ac.kbps = sa["kbps"].i(160); ac.encoder = bestAudioEncoder("aac");
  std::string vk, ak, err;
  auto vp = videoPipe(vc, &vk, &err); if (!vp) return fail(err);
  auto ap = audioPipe(ac, &ak, &err); if (!ap) { dropUnusedPipes(); return fail(err); }
  const int keep = std::min(120, secs);
  { std::lock_guard<std::mutex> l(prM_); prSecs_ = keep; }
  prV_ = vk; prA_ = ak;
  auto sink = [this](const Packet& p) {
    std::lock_guard<std::mutex> l(prM_);
    pr_.push_back(p);
    const int64_t cut = p.us - (int64_t)(prSecs_ + 4) * 1000000;   // a little more than asked, so a key picture is always there
    while (!pr_.empty() && pr_.front().us < cut) pr_.pop_front();
  };
  vp->subscribe("preroll", sink); ap->subscribe("preroll", sink);
  LOGI("Mark: the last %d s are kept ready (%s)", keep, vc.encoder.c_str());
  Json r = ok(); r["secs"] = keep; r["encoder"] = vc.encoder; return r;
}

Json Engine::command(const Json& c) {
  const std::string cmd = c["cmd"].str();
  try {
    if (cmd == "hello") {
      if (!token_.empty() && c["token"].str() != token_) return fail("wrong token");
      authed_ = true;
      Json r = ok(); r["version"] = ENGINE_VERSION; r["encoders"] = encoderReport(); std::string why; r["ndi"] = ndiAvailable(&why); if (!why.empty()) r["ndiWhy"] = why;
      return r;
    }
    if (!token_.empty() && !authed_) return fail("say hello first");
    if (cmd == "devices") { Json r = ok(); r["devices"] = listDevices(); return r; }
    if (cmd == "program.size") {   // size and rate of the program (a running stream keeps its encoders at their size: they scale)
      comp_.configure(c["w"].i(1920), c["h"].i(1080), c["fpsN"].i(c["fps"].i(30)), c["fpsD"].i(1));
      return ok();
    }
    if (cmd == "input.add") {
      InputSpec s = specFromJson(c);
      if (s.id.empty()) return fail("an input needs an id");
      std::unique_ptr<VideoInput> old;
      { std::lock_guard<std::mutex> l(inM_); auto it = inputs_.find(s.id); if (it != inputs_.end()) { old = std::move(it->second); inputs_.erase(it); } }
      if (old) old->stop();
      auto in = makeInput(s, &mix_); in->start();
      std::lock_guard<std::mutex> l(inM_); inputs_[s.id] = std::move(in); return ok();
    }
    if (cmd == "input.remove") {
      std::unique_ptr<VideoInput> old;
      { std::lock_guard<std::mutex> l(inM_); auto it = inputs_.find(c["id"].str()); if (it != inputs_.end()) { old = std::move(it->second); inputs_.erase(it); } }
      if (old) old->stop();
      return ok();
    }
    if (cmd == "input.look") {   // an input's colour, turning and framing (sent again whenever the operator changes it)
      std::lock_guard<std::mutex> l(inM_); auto it = inputs_.find(c["id"].str()); if (it == inputs_.end()) return fail("no such input");
      it->second->setLook(Look::fromJson(c["look"])); return ok();
    }
    if (cmd == "lut.put") {   // a LUT (built-in look or .cube) as base64 RGBA, n points a side
      const std::string b64 = c["data"].str(); std::vector<uint8_t> d((b64.size() / 4) * 3 + 3);
      const int n = av_base64_decode(d.data(), b64.c_str(), (int)d.size()); if (n <= 0) return fail("bad LUT data");
      d.resize(n); lutPut(c["id"].str(), c["n"].i(), std::move(d)); return ok();
    }
    if (cmd == "inputs") { Json r = ok(); Json a = Json::array(); std::lock_guard<std::mutex> l(inM_); for (auto& kv : inputs_) a.push(kv.second->status()); r["inputs"] = a; return r; }
    if (cmd == "sound.add") {   // a sound-only input: the mixer's USB, a microphone, a test tone
      const std::string id = c["id"].str(); if (id.empty()) return fail("a sound input needs an id");
      std::map<std::string, std::string> opts; for (auto& kv : c["opts"].fields()) opts[kv.first] = kv.second.isStr() ? kv.second.str() : kv.second.dump();
      std::string fmt = c["format"].str();
      if (fmt.empty()) {
#ifdef _WIN32
        fmt = "dshow"; if (!opts.count("audio_buffer_size")) opts["audio_buffer_size"] = "20";
#elif defined(__APPLE__)
        fmt = "avfoundation";
#else
        fmt = "pulse";
#endif
      }
      std::unique_ptr<AudioCapture> old;
      { std::lock_guard<std::mutex> l(inM_); auto it = sounds_.find(id); if (it != sounds_.end()) { old = std::move(it->second); sounds_.erase(it); } }
      if (old) old->stop();
      auto src = mix_.add(id, c["name"].str(id));
      auto cap = std::make_unique<AudioCapture>(src, fmt, c["url"].str(), opts); cap->start();
      std::lock_guard<std::mutex> l(inM_); sounds_[id] = std::move(cap); return ok();
    }
    if (cmd == "sound.remove") {
      std::unique_ptr<AudioCapture> old; const std::string id = c["id"].str();
      { std::lock_guard<std::mutex> l(inM_); auto it = sounds_.find(id); if (it != sounds_.end()) { old = std::move(it->second); sounds_.erase(it); } }
      if (old) old->stop();
      mix_.remove(id); return ok();
    }
    if (cmd == "sound.set") {
      auto s = mix_.get(c["id"].str()); if (!s) return fail("no such sound input");
      if (c.has("gainDb")) s->gainDb = (float)clampd(c["gainDb"].num(), -90, 24);
      if (c.has("mute")) s->mute = c["mute"].boolean();
      if (c.has("delayMs")) s->delayMs = (int)clampd(c["delayMs"].num(), 0, 2000);
      if (c.has("pan")) s->pan = (float)clampd(c["pan"].num(), -1, 1);
      if (c.has("program")) s->toProgram = c["program"].boolean();
      return ok();
    }
    if (cmd == "sound.fx") {   // a channel's (or the master's) effects, as set in the app's mixer; pure = every effect off
      const FxCfg f = FxCfg::fromJson(c["fx"]); const bool pure = c["pure"].boolean(false);
      if (c["id"].str() == "master") { mix_.setFx(f, pure); return ok(); }
      auto s = mix_.get(c["id"].str()); if (!s) return fail("no such sound input");
      s->setFx(f, pure); return ok();
    }
    if (cmd == "sound.master") {
      if (c.has("gainDb")) mix_.masterDb = (float)clampd(c["gainDb"].num(), -90, 24);
      if (c.has("limiter")) mix_.limiter = c["limiter"].boolean();
      if (c.has("ceilingDb")) mix_.ceilingDb = (float)clampd(c["ceilingDb"].num(), -12, 0);
      return ok();
    }
    if (cmd == "levels") { Json r = mix_.meters(); r["ok"] = true; return r; }
    if (cmd == "cut") { comp_.setProgram(Scene::fromJson(c["scene"])); return ok(); }
    if (cmd == "transition") { comp_.transition(Scene::fromJson(c["scene"]), c["kind"].str("fade"), c["ms"].i(500)); return ok(); }
    if (cmd == "preview.set") { comp_.setPreview(Scene::fromJson(c["scene"])); return ok(); }
    if (cmd == "ftb") { comp_.fadeToBlack(c["on"].boolean(), c["ms"].i(500)); return ok(); }
    if (cmd == "overlay.show") { comp_.overlayShow(c["id"].str("main"), c["on"].boolean(true), c["fadeMs"].i(0), c["z"].i(0)); return ok(); }
    if (cmd == "overlay.clear") { if (c["all"].boolean()) comp_.overlayClearAll(); else comp_.overlayClear(c["id"].str("main")); return ok(); }
    if (cmd == "stream.config") { streamCfg_ = c; return ok(); }
    if (cmd == "dest.start") return startOutput(c["output"].isObj() ? c["output"] : c, false);
    if (cmd == "dest.stop") { stopOutput(c["id"].str()); return ok(); }
    if (cmd == "stream.start") {   // config + every destination at once
      streamCfg_ = c;
      Json r = ok(); Json res = Json::array();
      for (auto& o : c["outputs"].items()) { Json x = startOutput(o, false); x["id"] = o["id"]; res.push(x); }
      r["outputs"] = res; return r;
    }
    if (cmd == "stream.stop") {
      std::vector<std::string> ids;
      { std::lock_guard<std::mutex> l(pipeM_); for (auto& kv : outs_) if (!kv.second->spec().record) ids.push_back(kv.first); }
      for (auto& id : ids) stopOutput(id);
      return ok();
    }
    if (cmd == "preroll") return prerollSet(c["on"].boolean(true), c["secs"].i(30));
    if (cmd == "record.start") return startOutput(c, true);
    if (cmd == "record.stop") { stopOutput(c["id"].str()); return ok(); }
    if (cmd == "keyframe") { std::lock_guard<std::mutex> l(pipeM_); for (auto& kv : vpipes_) kv.second->forceKey(); return ok(); }
    if (cmd == "ndi.out") {
      std::lock_guard<std::mutex> l(ndiM_);
      if (!c["on"].boolean()) { ndi_.reset(); return ok(); }
      std::string why; if (!ndiAvailable(&why)) return fail(why);
      ndi_ = std::make_unique<NdiSender>(c["name"].str("Revival Studio")); return ndi_->ok() ? ok() : fail("NDI output can't start");
    }
    if (cmd == "preview") {
      { std::lock_guard<std::mutex> l(prevM_); prevCfg_ = c; }
      if (c["on"].boolean(true) && !prevRun_) { prevRun_ = true; prevTh_ = std::thread([this] { previewLoop(); }); }
      if (!c["on"].boolean(true) && prevRun_) { prevRun_ = false; if (prevTh_.joinable()) prevTh_.join(); }
      return ok();
    }
    if (cmd == "stats") { Json r = status(); r["ok"] = true; return r; }
    if (cmd == "encoders") { Json r = ok(); r["encoders"] = encoderReport(); return r; }
    return fail("unknown command: " + cmd);
  } catch (const std::exception& e) {
    return fail(std::string("engine error: ") + e.what());
  }
}

int Engine::run(int port, const std::string& token, bool exitWhenAlone, const std::string& stateFile) {
  token_ = token;
  const int p = ctl_.listen(port);
  if (p < 0) { fprintf(stderr, "can't listen on port %d\n", port); return 2; }
  setEmitter([this](const Json& j) { if (ctl_.connected()) ctl_.sendText(j.dump()); });
  printf("RS-ENGINE READY %d\n", p); fflush(stdout);
  if (!stateFile.empty()) {   // where a helper started again finds this engine
    if (FILE* f = fopen(stateFile.c_str(), "wb")) {
#ifdef _WIN32
      const long pid = (long)_getpid();
#else
      const long pid = (long)getpid();
#endif
      fprintf(f, "{\"port\":%d,\"token\":\"%s\",\"pid\":%ld}", p, token.c_str(), pid); fclose(f);
    }
  }
  lastSeen_ = nowUs();
  std::atomic<bool> quit{false};
  // alone (the helper gone) for a minute and nothing going out: the engine ends; while streaming or recording it keeps going
  std::thread watch([&] {
    while (!quit) {
      std::this_thread::sleep_for(std::chrono::seconds(1));
      if (!exitWhenAlone || ctl_.connected()) { lastSeen_ = nowUs(); continue; }
      bool busy; { std::lock_guard<std::mutex> l(pipeM_); busy = !outs_.empty(); }
      if (busy) { lastSeen_ = nowUs(); continue; }
      if (nowUs() - lastSeen_ > 60000000) { quit = true; ctl_.stop(); }
    }
  });
  ctl_.serve(
      [&](uint8_t kind, const std::vector<uint8_t>& body) {
        if (kind == MSG_OVERLAY) { if (token_.empty() || authed_) overlayBinary(body); return; }
        if (kind == MSG_FRAME) { if (token_.empty() || authed_) frameBinary(body); return; }
        if (kind != MSG_JSON) return;
        Json c, r;
        try { c = Json::parse(std::string(body.begin(), body.end())); } catch (const std::exception& e) { r = fail(std::string("bad message: ") + e.what()); ctl_.sendText(r.dump()); return; }
        if (c["cmd"].str() == "quit") { quit = true; Json q = ok(); q["type"] = "reply"; q["rid"] = c["rid"]; ctl_.sendText(q.dump()); ctl_.stop(); return; }
        r = command(c); r["type"] = "reply"; if (c.has("rid")) r["rid"] = c["rid"];
        ctl_.sendText(r.dump());
      },
      [&] { authed_ = false; LOGI("The app is connected"); },
      [&] { authed_ = false; fprintf(stderr, "[info] the app disconnected\n"); });
  quit = true; watch.join();
  if (!stateFile.empty()) remove(stateFile.c_str());
  return 0;
}

}  // namespace rs
