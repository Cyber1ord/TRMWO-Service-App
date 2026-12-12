// Checks for the timer logic. Run:  cmake -S . -B build -DBUILD_GUI=OFF && cmake --build build && ctest --test-dir build --output-on-failure
#include "../src/timer_core.hpp"
#include <cstdio>
#include <string>
using namespace trmwo;
static int fails = 0, passes = 0;
#define OK(cond, msg) do { if (cond) { ++passes; } else { ++fails; std::printf("FAIL  %s  (%s:%d)\n", msg, __FILE__, __LINE__); } } while (0)
#define EQ(a, b, msg) do { auto _a = (a); auto _b = (b); if (_a == _b) { ++passes; } else { ++fails; std::printf("FAIL  %s: got [%s] want [%s]\n", msg, std::string(_a).c_str(), std::string(_b).c_str()); } } while (0)

int main() {
  // formatting
  EQ(ServiceTimer::fmt(0), "00:00", "zero");
  EQ(ServiceTimer::fmt(1), "00:01", "a tick of time left still reads 00:01");
  EQ(ServiceTimer::fmt(59001), "01:00", "59.001 s left rounds up to 01:00");
  EQ(ServiceTimer::fmt(60000), "01:00", "one minute");
  EQ(ServiceTimer::fmt(300000), "05:00", "five minutes");
  EQ(ServiceTimer::fmt(3600000), "1:00:00", "one hour");
  EQ(ServiceTimer::fmt(3725000), "1:02:05", "an hour and a bit");
  EQ(ServiceTimer::fmt(-1), "+00:00", "just over (RS shows +00:00)");
  EQ(ServiceTimer::fmt(-999), "+00:00", "under a second over");
  EQ(ServiceTimer::fmt(-1000), "+00:01", "one second over");
  EQ(ServiceTimer::fmt(-125000), "+02:05", "two minutes over");
  EQ(ServiceTimer::fmt(-3661000), "+1:01:01", "over an hour over");
  EQ(ServiceTimer::shown(1000), "00:01", "shown: counting down");
  EQ(ServiceTimer::shown(0), "00:00", "shown: zero");
  EQ(ServiceTimer::shown(-1), "TIME UP", "shown: over means TIME UP, not +00:00");
  EQ(ServiceTimer::shown(-125000), "TIME UP", "shown: stays TIME UP, never counts up");
  {
    ServiceTimer h;
    OK(h.setHms(0, 12, 30, 0) && h.remainMs == 750000, "hms: 12 min 30 s");
    OK(h.setHms(1, 5, 0, 0) && h.remainMs == 3900000, "hms: 1 h 5 min");
    OK(!h.setHms(0, 0, 0, 0), "hms: zero is refused");
    OK(h.setHms(0, 0, 90, 0) && h.remainMs == 90000, "hms: 90 s");
    const int64_t at1pm = 13LL * 3600000;   // it is 1:00 pm
    OK(h.setEndsAt(13, 45, 0, at1pm, 0) && h.remainMs == 45 * 60000, "ends at 1:45 pm from 1:00 pm = 45 min");
    OK(h.setEndsAt(13, 0, 0, at1pm, 0) && h.remainMs == 86400000, "ends at the same time = tomorrow");
    OK(h.setEndsAt(9, 30, 15, at1pm, 0) && h.remainMs == (20LL * 3600 + 30 * 60 + 15) * 1000, "a time already past means tomorrow");
    OK(!h.setEndsAt(24, 0, 0, 0, 0) && !h.setEndsAt(1, 60, 0, 0, 0), "ends at: bad times are refused");
  }
  // time of day
  EQ(ServiceTimer::clockText(13, 45, 30, "12"), "1:45 PM", "12-hour");
  EQ(ServiceTimer::clockText(13, 45, 30, "12s"), "1:45:30 PM", "12-hour with seconds");
  EQ(ServiceTimer::clockText(13, 45, 30, "24"), "13:45", "24-hour");
  EQ(ServiceTimer::clockText(9, 5, 7, "24s"), "09:05:07", "24-hour with seconds");
  EQ(ServiceTimer::clockText(0, 5, 0, "12"), "12:05 AM", "midnight");
  EQ(ServiceTimer::clockText(12, 0, 0, "12"), "12:00 PM", "noon");

  ServiceTimer t;
  OK(t.sections.size() == 7, "seven default parts");
  OK(t.remainMs == 5 * 60000, "starts on the first part, full time");
  OK(t.state() == TimerState::Ready, "ready before it starts");
  // start, count, pause
  t.play(1000); OK(t.running, "play starts it");
  t.tick(2000); OK(t.remainMs == 5 * 60000 - 1000, "one second counted");
  t.play(3000); OK(!t.running, "play again pauses it");
  t.tick(9000); OK(t.remainMs == 5 * 60000 - 1000, "paused: no counting");
  t.play(10000); t.tick(11000); OK(t.remainMs == 5 * 60000 - 2000, "resume counts from the resume moment, not the pause");
  // warn and over
  t.settings.warnMin = 2;
  t.remainMs = 2 * 60000 + 1; OK(t.state() == TimerState::Run, "above the warning: running");
  t.remainMs = 2 * 60000; OK(t.state() == TimerState::Warn, "at the warning: amber");
  t.remainMs = 0; OK(t.state() == TimerState::Warn, "exactly zero is still the warning state");
  t.remainMs = -1; OK(t.state() == TimerState::Over, "below zero: over time");
  // adjust
  t.go(0, false, 0); t.adjust(60000); OK(t.remainMs == 6 * 60000, "+1 minute");
  t.adjust(-10 * 60000); OK(t.remainMs == -4 * 60000, "taking away more than is left goes over");
  // typed time
  OK(t.setFrom("12", 0) && t.remainMs == 12 * 60000, "12 = 12 minutes");
  OK(t.setFrom("12:30", 0) && t.remainMs == (12 * 60 + 30) * 1000, "12:30 = 12 min 30 s");
  OK(t.setFrom("1:12:30", 0) && t.remainMs == (3600 + 12 * 60 + 30) * 1000, "1:12:30");
  OK(t.setFrom("  7  ", 0) && t.remainMs == 7 * 60000, "spaces around are fine");
  int64_t keep = t.remainMs;
  OK(!t.setFrom("abc", 0) && t.remainMs == keep, "words are refused and nothing changes");
  OK(!t.setFrom("", 0), "empty is refused");
  OK(!t.setFrom("1234", 0), "four digits of minutes are refused");
  // go, next, previous limits
  t.go(99, false, 0); OK(t.idx == 6, "go past the end stops on the last part");
  t.go(-5, false, 0); OK(t.idx == 0, "go before the start stops on the first part");
  OK(t.next() && t.next()->name == "Praise & worship", "next part named");
  t.go(6, false, 0); OK(t.next() == nullptr, "no next part after the last");
  // auto-next fires once and never past the last part
  ServiceTimer a; a.settings.autoNext = true; a.go(0, true, 0);
  a.tick(5 * 60000 - 1); OK(a.idx == 0, "not yet");
  a.tick(5 * 60000 + 10); OK(a.idx == 1 && a.running && a.remainMs == 20 * 60000, "time up: the next part starts by itself with its full time");
  a.go(5, true, 0); a.tick(45 * 60000 + 5); OK(a.idx == 6, "sermon ends: closing prayer starts");
  a.tick(45 * 60000 + 5 + 5 * 60000 + 5); OK(a.idx == 6 && a.remainMs < 0, "last part: no next, it simply goes over time");
  ServiceTimer b; b.settings.autoNext = false; b.go(0, true, 0); b.tick(6 * 60000); OK(b.idx == 0 && b.remainMs < 0, "auto-next off: stays and goes over");
  // auto-next fires only once even with +1 minute pressed after
  ServiceTimer c; c.settings.autoNext = true; c.go(0, true, 0); c.adjust(-5 * 60000); OK(c.autoFired, "adjusting to zero marks it fired");
  c.tick(1000); OK(c.idx == 0, "so it does not jump when adjusted to zero by hand");
  // restart: a running timer keeps counting through the time the app was closed
  ServiceTimer r; r.restore(2, 300000, true, 1000, 31000, 5000);
  OK(r.idx == 2 && r.running && r.remainMs == 270000, "running timer loses the 30 s the app was closed");
  ServiceTimer r2; r2.restore(3, 123000, false, 1000, 999999, 5000);
  OK(r2.idx == 3 && !r2.running && r2.remainMs == 123000, "paused timer comes back as it was");
  ServiceTimer r3; r3.restore(40, 1, true, 0, 0, 0);
  OK(r3.idx == 0 && !r3.running && r3.remainMs == 5 * 60000, "a bad saved index falls back to the first part");
  ServiceTimer r4; r4.restore(1, 1000, true, 5000, 1000, 0);   // clock set back: never adds time
  OK(r4.remainMs == 1000, "a clock set back does not add time");
  // empty order of service
  ServiceTimer e; e.sections.clear(); e.idx = 0; OK(e.state() == TimerState::Idle && e.current() == nullptr, "no sections: idle");
  e.play(0); OK(!e.running, "nothing to start");

  // an order sent from RS
  ServiceTimer o; o.go(1, true, 0);
  o.applyOrder({{o.sections[0].id, "Prayer", 3}, {o.sections[1].id, "Worship", 30}, {"x9", "Offering", 8}}, 10);
  OK(o.idx == 1 && o.running && o.sections.size() == 3, "new order: the running part is kept by its id");
  o.applyOrder({{"n1", "Only", 4}}, 20);
  OK(o.idx == 0 && !o.running && o.remainMs == 4 * 60000, "running part removed: back to the first part, paused");
  ServiceTimer o2; o2.applyOrder({{o2.sections[0].id, "Prayer", 9}}, 0);
  OK(o2.idx == 0 && o2.remainMs == 9 * 60000, "untouched part takes its new length");
  o2.applyOrder({}, 0); OK(o2.current() == nullptr && !o2.running, "empty order is allowed");

  std::printf("%d passed, %d failed\n", passes, fails);
  return fails ? 1 : 0;
}
