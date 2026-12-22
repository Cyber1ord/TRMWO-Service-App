#include "timer_core.hpp"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <regex>

namespace trmwo {

static std::string p2(int64_t n) { char b[24]; std::snprintf(b, sizeof b, "%02lld", (long long)n); return b; }

std::string ServiceTimer::addId() {
  static std::atomic<unsigned> n{0};
  auto t = std::chrono::system_clock::now().time_since_epoch().count();
  char b[40]; std::snprintf(b, sizeof b, "t%llx%x", (unsigned long long)t, n++);
  return b;
}

ServiceTimer::ServiceTimer() {
  const struct { const char* n; int m; } d[] = {{"Opening prayer", 5}, {"Praise & worship", 20}, {"Choir ministration", 10}, {"Announcements", 5},
                                                {"Offering", 10}, {"Sermon", 45}, {"Closing prayer & benediction", 5}};
  for (auto& x : d) sections.push_back({addId(), x.n, x.m});
  remainMs = fullMs = (int64_t)sections[0].mins * 60000;
}

const Section* ServiceTimer::current() const { return idx >= 0 && idx < (int)sections.size() ? &sections[idx] : nullptr; }
const Section* ServiceTimer::next() const { return idx + 1 >= 0 && idx + 1 < (int)sections.size() ? &sections[idx + 1] : nullptr; }

void ServiceTimer::advance(int64_t now) {
  if (running) remainMs -= now - lastMs;
  lastMs = now;
}

bool ServiceTimer::left(const std::string& id, int64_t now, Left& out) const {
  const auto k = kept.find(id);
  if (k == kept.end()) return false;
  const bool passed = k->second.stay > 0 && now - k->second.at >= k->second.stay;   // this part had the shorter stay: as it was before
  if (passed && !k->second.had) return false;
  out = passed ? k->second.before : static_cast<const Left&>(k->second);
  return now - out.at <= kKeepMs;
}

// Opens part i. asLeft: with the time it had, when it was left in the last 10 minutes; else with its full time.
void ServiceTimer::enter(int i, bool run, int64_t now, bool asLeft) {
  advance(now);
  Left was;
  const bool had = left(sections[i].id, now, was), back = asLeft && had;
  if (const Section* c = current()) {
    const int64_t stay = now - enteredMs_;
    if (back && stay <= kSlipMs && !changed_) {   // the part in between was perhaps only passed through (see Kept)
      Kept k;
      if (stay >= kPassMs) { k = {{remainMs, fullMs, running, now}, stay, hadBefore_, before_}; kept[c->id] = k; }
      else if (hadBefore_) { static_cast<Left&>(k) = before_; kept[c->id] = k; }
      else kept.erase(c->id);
    } else if (std::llabs((int64_t)c->mins * 60000 - remainMs) >= kPassMs) {
      kept[c->id] = {{remainMs, fullMs, running, now}, 0, false, {}};
    }
  }
  hadBefore_ = had;
  before_ = was;
  idx = i;
  if (back) {
    const int64_t gap = now - was.at;
    remainMs = was.remainMs - (was.ran && run && gap <= kSlipMs ? gap : 0);
    fullMs = was.fullMs;
  } else {
    remainMs = fullMs = (int64_t)sections[i].mins * 60000;
  }
  kept.erase(sections[i].id);
  running = run; enteredMs_ = now; autoFired = back && remainMs <= 0; changed_ = false;
}

void ServiceTimer::remember(UndoKind kind, int64_t now) {
  advance(now);
  const Section* c = current();
  undo.on = c != nullptr;
  undo.kind = kind;
  undo.at = now;
  undo.was = {c ? c->id : std::string(), remainMs, fullMs, running, kept};
}

void ServiceTimer::go(int i, bool run, int64_t now) {
  if (sections.empty()) return;
  enter(std::max(0, std::min((int)sections.size() - 1, i)), run, now, false);
}

bool ServiceTimer::jump(int i, bool run, int64_t now) {
  if (i < 0 || i >= (int)sections.size() || i == idx) return false;
  remember(UndoKind::Jump, now);
  enter(i, run, now, true);
  return true;
}

bool ServiceTimer::next(int64_t now) { return jump(idx + 1, running, now); }
bool ServiceTimer::prev(int64_t now) { return jump(idx - 1, running, now); }

void ServiceTimer::restart(int64_t now) {
  const Section* c = current();
  if (!c) return;
  const int64_t full = (int64_t)c->mins * 60000;
  if (remainMs != full || running) remember(UndoKind::Restart, now);
  remainMs = fullMs = full;
  running = false; lastMs = now; autoFired = false; changed_ = false;
}

void ServiceTimer::newService(int64_t now) {
  if (sections.empty()) return;
  remember(UndoKind::NewService, now);
  kept.clear();
  idx = 0;
  remainMs = fullMs = (int64_t)sections[0].mins * 60000;
  running = false; lastMs = enteredMs_ = now; autoFired = hadBefore_ = changed_ = false;
}

bool ServiceTimer::undoLast(int64_t now) {
  if (!undo.on) return false;
  undo.on = false;
  int at = -1;
  for (int i = 0; i < (int)sections.size(); ++i) if (sections[i].id == undo.was.id) { at = i; break; }
  if (at < 0) return false;
  const int64_t gap = now - undo.at;
  idx = at;
  remainMs = undo.was.remainMs - (undo.was.running && gap <= kSlipMs ? gap : 0);
  fullMs = undo.was.fullMs;
  running = undo.was.running;
  kept = undo.was.kept;
  lastMs = enteredMs_ = now; autoFired = remainMs <= 0; hadBefore_ = changed_ = false;
  return true;
}

bool ServiceTimer::undoShown(int64_t now) const {
  return undo.on && !(undo.was.remainMs <= 60000 && now - undo.at > 30000);
}

bool ServiceTimer::undoOffered(int64_t now) const {
  if (!undoShown(now) || undo.kind != UndoKind::Jump) return undoShown(now);
  for (const auto& s : sections) if (s.id == undo.was.id) return std::llabs((int64_t)s.mins * 60000 - undo.was.remainMs) >= kPassMs;
  return false;
}

void ServiceTimer::syncTo(int i, int64_t remain, bool run, int64_t now) {
  undo.on = false;
  if (sections.empty()) return;
  i = std::max(0, std::min((int)sections.size() - 1, i));
  if (i != idx) { enteredMs_ = now; hadBefore_ = changed_ = false; fullMs = 0; }
  idx = i;
  kept.erase(sections[i].id);
  remainMs = remain;
  fullMs = std::max(std::max(fullMs, (int64_t)sections[i].mins * 60000), remain);
  running = run; lastMs = now; autoFired = remain <= 0;
}

void ServiceTimer::play(int64_t now) {
  if (!current()) return;
  running = !running; lastMs = now;
}

void ServiceTimer::tick(int64_t now) {
  if (!running) return;
  advance(now);
  if (remainMs <= 0 && !autoFired && settings.autoNext && idx < (int)sections.size() - 1) {
    autoFired = true;
    go(idx + 1, true, now);
  }
}

void ServiceTimer::adjust(int64_t deltaMs) {
  if (!current()) return;
  remainMs += deltaMs; autoFired = remainMs <= 0; changed_ = true;
  fullMs = std::max(fullMs, remainMs);
}

bool ServiceTimer::setFrom(const std::string& text, int64_t now) {
  static const std::regex re(R"(^(?:(\d+):)?(\d{1,3})(?::(\d{1,2}))?$)");
  std::string s = text;
  s.erase(0, s.find_first_not_of(" \t\r\n")); s.erase(s.find_last_not_of(" \t\r\n") + 1);
  std::smatch m;
  if (s.empty() || !std::regex_match(s, m, re)) return false;
  int64_t ms;
  if (m[3].matched) ms = ((m[1].matched ? std::stoll(m[1]) : 0) * 3600 + std::stoll(m[2]) * 60 + std::stoll(m[3])) * 1000;
  else if (m[1].matched) ms = (std::stoll(m[1]) * 60 + std::stoll(m[2])) * 1000;
  else ms = std::stoll(m[2]) * 60000;
  if (!current()) return false;
  remember(UndoKind::Time, now);
  remainMs = fullMs = ms; autoFired = false; lastMs = now; changed_ = true;
  return true;
}

bool ServiceTimer::setHms(int h, int m, int s, int64_t now) {
  if (h < 0 || m < 0 || s < 0 || h > 99 || m > 999 || s > 999) return false;
  const int64_t ms = ((int64_t)h * 3600 + (int64_t)m * 60 + s) * 1000;
  if (ms <= 0 || !current()) return false;
  remember(UndoKind::Time, now);
  remainMs = fullMs = ms; autoFired = false; lastMs = now; changed_ = true;
  return true;
}

bool ServiceTimer::setEndsAt(int h, int m, int s, int64_t todayMs, int64_t now) {
  if (h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59 || !current()) return false;
  int64_t d = ((int64_t)h * 3600 + m * 60 + s) * 1000 - todayMs;
  if (d <= 0) d += 86400000;
  remember(UndoKind::Time, now);
  remainMs = fullMs = d; autoFired = false; lastMs = now; changed_ = true;
  return true;
}

std::string ServiceTimer::shown(int64_t ms) { return ms < 0 ? "TIME UP" : fmt(ms); }

TimerState ServiceTimer::state() const {
  if (!current()) return TimerState::Idle;
  if (remainMs < 0) return TimerState::Over;
  if (remainMs <= (int64_t)settings.warnMin * 60000) return TimerState::Warn;
  return running ? TimerState::Run : TimerState::Ready;
}

void ServiceTimer::restore(int savedIdx, int64_t savedRemainMs, bool wasRunning, int64_t savedAtWallMs, int64_t wallNowMs, int64_t now) {
  if (savedIdx >= 0 && savedIdx < (int)sections.size()) {
    idx = savedIdx; remainMs = savedRemainMs;
    if (wasRunning) { remainMs -= std::max<int64_t>(0, wallNowMs - savedAtWallMs); running = true; lastMs = now; }
  } else if (!sections.empty()) { idx = 0; remainMs = (int64_t)sections[0].mins * 60000; running = false; }
  enteredMs_ = now;
  fullMs = current() ? std::max((int64_t)current()->mins * 60000, remainMs) : 0;
}

std::string ServiceTimer::fmt(int64_t ms) {
  const bool over = ms < 0;
  const int64_t a = over ? -ms : ms;
  const int64_t s = over ? a / 1000 : (a + 999) / 1000;   // counting down rounds up (0:00.4 still reads 00:01); over time rounds down
  const int64_t h = s / 3600, m = (s / 60) % 60, sec = s % 60;
  std::string body = (h ? std::to_string(h) + ":" + p2(m) : p2(m)) + ":" + p2(sec);
  return over ? "+" + body : body;
}

std::string ServiceTimer::clockText(int hour, int minute, int second, const std::string& f) {
  const bool h24 = f == "24" || f == "24s", secs = f == "12s" || f == "24s";
  std::string out;
  if (h24) out = p2(hour) + ":" + p2(minute);
  else { int h = hour % 12; if (h == 0) h = 12; out = std::to_string(h) + ":" + p2(minute); }
  if (secs) out += ":" + p2(second);
  if (!h24) out += hour >= 12 ? " PM" : " AM";
  return out;
}

}  // namespace trmwo

namespace trmwo {
void ServiceTimer::applyOrder(const std::vector<Section>& ns, int64_t now) {
  const Section* cur = current();
  const std::string curId = cur ? cur->id : "";
  const int oldMins = cur ? cur->mins : 0;
  const bool untouched = cur && remainMs == (int64_t)oldMins * 60000 && !running;
  for (const auto& n : ns)          // a new length wins over the time a part had
    for (const auto& o : sections) if (o.id == n.id && o.mins != n.mins) kept.erase(n.id);
  sections = ns;
  auto has = [this](const std::string& id) { return std::any_of(sections.begin(), sections.end(), [&](const Section& s) { return s.id == id; }); };
  for (auto it = kept.begin(); it != kept.end();) it = has(it->first) ? std::next(it) : kept.erase(it);
  if (undo.on && !has(undo.was.id)) undo.on = false;
  if (sections.empty()) { idx = 0; remainMs = fullMs = 0; running = false; return; }
  int found = -1;
  for (int i = 0; i < (int)sections.size(); ++i) if (!curId.empty() && sections[i].id == curId) { found = i; break; }
  if (found < 0) {                  // the part that was on is gone: back to the first part, waiting
    idx = 0; remainMs = fullMs = (int64_t)sections[0].mins * 60000;
    running = false; lastMs = enteredMs_ = now; autoFired = hadBefore_ = changed_ = false;
    return;
  }
  idx = found;
  if (untouched) remainMs = fullMs = (int64_t)sections[found].mins * 60000;   // not started yet: take the new length
}
}  // namespace trmwo
