#include "timer_core.hpp"
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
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
  remainMs = (int64_t)sections[0].mins * 60000;
}

const Section* ServiceTimer::current() const { return idx >= 0 && idx < (int)sections.size() ? &sections[idx] : nullptr; }
const Section* ServiceTimer::next() const { return idx + 1 >= 0 && idx + 1 < (int)sections.size() ? &sections[idx + 1] : nullptr; }

void ServiceTimer::go(int i, bool run, int64_t now) {
  if (sections.empty()) return;
  idx = std::max(0, std::min((int)sections.size() - 1, i));
  remainMs = (int64_t)current()->mins * 60000;
  running = run; lastMs = now; autoFired = false;
}

void ServiceTimer::play(int64_t now) {
  if (!current()) return;
  running = !running; lastMs = now;
}

void ServiceTimer::tick(int64_t now) {
  if (!running) return;
  remainMs -= now - lastMs; lastMs = now;
  if (remainMs <= 0 && !autoFired && settings.autoNext && idx < (int)sections.size() - 1) {
    autoFired = true;
    go(idx + 1, true, now);
  }
}

void ServiceTimer::adjust(int64_t deltaMs) {
  if (!current()) return;
  remainMs += deltaMs; autoFired = remainMs <= 0;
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
  remainMs = ms; autoFired = false; lastMs = now;
  return true;
}

bool ServiceTimer::setHms(int h, int m, int s, int64_t now) {
  if (h < 0 || m < 0 || s < 0 || h > 99 || m > 999 || s > 999) return false;
  const int64_t ms = ((int64_t)h * 3600 + (int64_t)m * 60 + s) * 1000;
  if (ms <= 0) return false;
  remainMs = ms; autoFired = false; lastMs = now;
  return true;
}

bool ServiceTimer::setEndsAt(int h, int m, int s, int64_t todayMs, int64_t now) {
  if (h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59) return false;
  int64_t d = ((int64_t)h * 3600 + m * 60 + s) * 1000 - todayMs;
  if (d <= 0) d += 86400000;
  remainMs = d; autoFired = false; lastMs = now;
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
  sections = ns;
  if (sections.empty()) { idx = 0; remainMs = 0; running = false; return; }
  int found = -1;
  for (int i = 0; i < (int)sections.size(); ++i) if (!curId.empty() && sections[i].id == curId) { found = i; break; }
  if (found < 0) { go(0, false, now); return; }
  idx = found;
  if (untouched) remainMs = (int64_t)sections[found].mins * 60000;   // not started yet: take the new length
}
}  // namespace trmwo
