// Checks for the timer logic. Run:  cmake -S . -B build -DBUILD_GUI=OFF && cmake --build build && ctest --test-dir build --output-on-failure
#include "../src/screen_find.hpp"
#include "../src/service_plan.hpp"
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


  // ---- a part keeps its time ----
  const int64_t MIN = 60000;
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(33 * MIN);                    // the sermon, 12:00 left
    OK(t2.remainMs == 12 * MIN, "sermon: 12 minutes left");
    OK(t2.next(33 * MIN) && t2.idx == 6 && t2.remainMs == 5 * MIN && t2.running, "Next: the closing prayer with its full time");
    t2.tick(33 * MIN + 20000);
    OK(t2.prev(33 * MIN + 20000) && t2.idx == 5 && t2.running, "Previous: back on the sermon");
    OK(t2.remainMs == 12 * MIN - 20000, "the sermon carries on: 12:00 less the 20 s in between, not 45:00");
    OK(t2.fullMs == 45 * MIN, "and its bar still measures 45 minutes");
    OK(t2.next(34 * MIN) && t2.remainMs == 5 * MIN, "the part that was opened by mistake has its full time again");
  }
  {
    ServiceTimer t2; t2.go(1, true, 0); t2.tick(8 * MIN);                     // worship, 12:00 left, then two stray presses
    t2.next(8 * MIN); t2.next(8 * MIN + 1000); OK(t2.idx == 3, "two stray presses");
    t2.prev(8 * MIN + 3000); t2.prev(8 * MIN + 5000);
    OK(t2.idx == 1 && t2.remainMs == 12 * MIN - 5000, "two presses back: worship carries on");
    t2.next(9 * MIN); OK(t2.remainMs == 10 * MIN, "the choir was only passed through: full time");
  }
  {
    // the other way round: the service has moved on, and Previous is the stray press. The shorter stay was the slip
    ServiceTimer t2; Left l; t2.go(5, true, 0); t2.tick(33 * MIN); t2.next(33 * MIN); t2.tick(34 * MIN + 30000); const std::string id = t2.sections[6].id;
    t2.prev(34 * MIN + 30000); OK(t2.remainMs == 12 * MIN - 90000, "Previous after 90 s: the sermon");
    OK(t2.left(id, 34 * MIN + 34000, l) && l.remainMs == 3 * MIN + 30000, "the closing prayer still has 3:30, and the list says so");
    OK(!t2.left(id, 36 * MIN + 1000, l), "once the sermon has gone on for longer than those 90 s, Next was the slip: the closing prayer is full again");
    t2.next(34 * MIN + 35000); OK(t2.idx == 6 && t2.remainMs == 5 * MIN - 95000, "Next puts it right: the closing prayer carries on, it does not start again");
    t2.prev(34 * MIN + 36000); OK(t2.remainMs == 12 * MIN - 96000, "and the sermon is as it was when it was left");
  }
  {
    // the time of the next part is set in advance: Next, set it, Previous
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(10 * MIN); t2.next(10 * MIN); t2.setHms(0, 12, 0, 10 * MIN + 5000); t2.prev(10 * MIN + 20000);
    OK(t2.idx == 5 && t2.remainMs == 35 * MIN - 20000, "back on the sermon");
    t2.next(15 * MIN); OK(t2.remainMs == 12 * MIN - 15000, "the time that was set by hand is still there, not 5:00");
  }
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(46 * MIN); t2.next(46 * MIN); t2.prev(46 * MIN + 10000);
    OK(t2.state() == TimerState::Over && t2.remainMs == -MIN - 10000, "a part that was over time comes back over time");
  }
  {
    ServiceTimer t2; t2.go(4, true, 0); t2.tick(8 * MIN); t2.next(8 * MIN); t2.tick(13 * MIN); t2.prev(13 * MIN);
    OK(t2.idx == 4 && t2.remainMs == 2 * MIN, "back after 5 minutes: it carries on from the time it had");
    OK(t2.next(13 * MIN + 1000) && t2.remainMs == 40 * MIN - 1000, "and the sermon, which ran for 5 minutes, carries on too");
    t2.go(6, true, 14 * MIN); t2.tick(40 * MIN);
    t2.jump(4, false, 40 * MIN); OK(t2.remainMs == 10 * MIN && !t2.running, "after more than 10 minutes a part has its full time again (a second service)");
  }
  {
    ServiceTimer t2; t2.go(6, true, 0); t2.tick(4 * MIN);
    OK(!t2.next(4 * MIN) && t2.idx == 6 && t2.remainMs == MIN && t2.running, "Next on the last part does nothing: the clock is not refilled");
    OK(!t2.undo.on, "and there is nothing to undo");
    ServiceTimer t3; t3.go(0, true, 0); t3.tick(MIN);
    OK(!t3.prev(MIN) && t3.remainMs == 4 * MIN, "Previous on the first part does nothing");
    OK(!t3.jump(0, false, MIN) && t3.running && t3.remainMs == 4 * MIN, "Go to the part that is on does nothing");
    OK(!t3.jump(99, false, MIN) && !t3.jump(-1, false, MIN), "a part that is not there");
  }
  // ---- undo ----
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(33 * MIN); t2.next(33 * MIN);
    OK(t2.undo.on && t2.undo.kind == UndoKind::Jump && t2.undo.was.id == t2.sections[5].id && t2.undo.was.remainMs == 12 * MIN, "Next can be undone");
    OK(t2.undoShown(33 * MIN + 300000), "the offer stays while the part still had time on it");
    OK(t2.undoLast(33 * MIN + 20000) && t2.idx == 5 && t2.running && t2.remainMs == 12 * MIN - 20000, "undo: the sermon, less the time that passed");
    OK(!t2.undo.on && !t2.undoLast(34 * MIN), "one undo");
    OK(t2.next(34 * MIN) && t2.remainMs == 5 * MIN, "after an undo the next part has its full time");
    t2.undoLast(34 * MIN + 5 * MIN); OK(t2.idx == 5 && t2.remainMs == 11 * MIN, "undo after more than 2 minutes: the time it had when it was left");
  }
  {
    ServiceTimer t2; t2.go(2, true, 0); t2.tick(9 * MIN + 30000); t2.next(9 * MIN + 30000);
    OK(t2.undoShown(9 * MIN + 50000), "a part left near its end: the offer shows");
    OK(!t2.undoShown(9 * MIN + 61000), "and goes away after 30 s");
  }
  {
    ServiceTimer t2; t2.next(0); OK(t2.undoShown(0) && !t2.undoOffered(0), "the part that was left had not begun: nothing was lost, so no bar (Ctrl+Z still goes back)");
    t2.go(5, true, 0); t2.tick(20 * MIN); t2.next(20 * MIN); OK(t2.undoOffered(20 * MIN), "the sermon had 25 minutes: the bar shows");
    t2.prev(20 * MIN + 4000); OK(t2.idx == 5 && !t2.undoOffered(20 * MIN + 4000), "put right with Previous: the bar goes away");
    t2.newService(21 * MIN); OK(t2.undoOffered(21 * MIN), "New service always offers it");
  }
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(20 * MIN); t2.restart(20 * MIN);
    OK(t2.remainMs == 45 * MIN && !t2.running && t2.undo.kind == UndoKind::Restart, "Restart part refills it and waits");
    OK(t2.undoLast(20 * MIN + 5000) && t2.running && t2.remainMs == 25 * MIN - 5000, "and can be undone");
    t2.setHms(0, 12, 0, 21 * MIN); OK(t2.fullMs == 12 * MIN && t2.undo.kind == UndoKind::Time, "Set: the bar measures the new time");
    t2.undoLast(21 * MIN); OK(t2.remainMs == 24 * MIN && t2.fullMs == 45 * MIN, "a time set by mistake can be undone");
    t2.adjust(30 * MIN); OK(t2.fullMs == t2.remainMs && t2.fullMs == 54 * MIN, "adding time past the full length: the bar starts full");
    ServiceTimer t3; t3.restart(0); OK(!t3.undo.on, "Restart on an untouched part: nothing to undo");
    t3.setEndsAt(0, 0, 5, 0, 0); OK(t3.undo.on && t3.fullMs == 5000, "Ends at can be undone too");
  }
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(20 * MIN); t2.newService(20 * MIN);
    OK(t2.idx == 0 && !t2.running && t2.remainMs == 5 * MIN && t2.kept.empty(), "New service: the first part, full time, waiting");
    t2.jump(5, false, 20 * MIN + 1000); OK(t2.remainMs == 45 * MIN, "New service: every part has its full time, however soon");
    ServiceTimer t3; t3.go(5, true, 0); t3.tick(20 * MIN); t3.newService(20 * MIN); t3.undoLast(20 * MIN + 1000);
    OK(t3.idx == 5 && t3.running && t3.remainMs == 25 * MIN - 1000, "New service pressed by mistake: undone");
  }
  // ---- Revival Studio drives: it says exactly where it is ----
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(MIN); t2.next(MIN);
    t2.syncTo(5, 30 * MIN, true, MIN + 500);
    OK(t2.idx == 5 && t2.remainMs == 30 * MIN && t2.running && !t2.undo.on, "a sync sets the part and the time, and leaves nothing to undo");
    t2.syncTo(6, 5 * MIN, true, 2 * MIN); OK(t2.idx == 6 && t2.remainMs == 5 * MIN && !t2.undo.on, "a sync to another part");
    t2.syncTo(6, 9 * MIN, false, 2 * MIN); OK(t2.fullMs == 9 * MIN && !t2.running, "more time than the part has: the bar follows");
    t2.syncTo(6, -5000, true, 2 * MIN); OK(t2.state() == TimerState::Over && t2.autoFired, "a sync over time does not jump to the next part");
    t2.syncTo(40, 1000, true, 0); OK(t2.idx == 6, "a sync to a part that is not there is held to the last one");
  }
  {
    ServiceTimer t2; t2.go(5, true, 0); t2.tick(20 * MIN); t2.next(20 * MIN);
    auto secs = t2.sections; t2.applyOrder(secs, 20 * MIN + 100); OK(t2.undo.on, "the same order again: the undo stays");
    secs[5].mins = 50; t2.applyOrder(secs, 20 * MIN + 200); t2.prev(20 * MIN + 300); OK(t2.remainMs == 50 * MIN, "a new length wins over the time the part had");
    t2.next(20 * MIN + 400); secs.erase(secs.begin() + 5); t2.applyOrder(secs, 20 * MIN + 500); OK(!t2.undo.on, "the part to go back to was removed: no undo");
  }
  {
    ServiceTimer t2; t2.settings.autoNext = true; t2.go(4, true, 0); t2.tick(10 * MIN);
    OK(t2.idx == 5 && !t2.undo.on, "time up, next part by itself: no undo offer"); t2.tick(10 * MIN + 30000); t2.prev(10 * MIN + 30000);
    OK(t2.idx == 4 && t2.remainMs <= 0, "Previous after that: the part that had run out"); t2.tick(10 * MIN + 31000); OK(t2.idx == 4, "and it does not jump away again");
  }

  // ---- the plan: when each part is, and when the service ends ----
  const int64_t NINE = 9 * 60 * MIN;   // wall clock, any day
  auto run = [&](ServiceTimer& s, ServiceLog& l, int64_t wall) { s.tick(wall); l.follow(s, wall); };
  {
    ServiceTimer s; ServiceLog l;
    Plan p = makePlan(s, l, NINE, NINE - 20 * MIN, NINE - 20 * MIN);
    OK(!p.started && p.rows[0].start == NINE && p.rows[5].start == NINE + 50 * MIN && p.end == NINE + 100 * MIN && p.lateMin == 0, "before the service: the planned times");
    p = makePlan(s, l, NINE, NINE + 3 * MIN, NINE + 3 * MIN); OK(p.rows[0].start == NINE + 3 * MIN && p.lateMin == 3, "not started and already past the planned start: 3 min late");
    p = makePlan(s, l, 0, NINE, NINE); OK(!p.planned && p.end == NINE + 100 * MIN && p.lateMin == 0, "no planned start: as if it starts now");
  }
  {
    ServiceTimer s; ServiceLog l; int64_t w = NINE; s.lastMs = w;
    const int took[] = {6, 24, 9, 7, 10};
    s.play(w); l.follow(s, w);
    for (int m : took) { w += m * MIN; run(s, l, w); s.next(w); l.follow(s, w); }
    w += 20 * MIN + 48000; run(s, l, w);
    Plan p = makePlan(s, l, NINE, w, w);
    OK(p.started && p.start == NINE && s.idx == 5 && s.remainMs == 24 * MIN + 12000, "the service in the mockup: sermon, 24:12 left");
    OK(p.rows[1].start == NINE + 6 * MIN && p.rows[1].spentMs == 24 * MIN && p.rows[1].kind == PlanRow::Done, "worship began at 9:06 and took 24 minutes");
    OK(p.rows[5].start == NINE + 56 * MIN && p.rows[5].kind == PlanRow::Now && p.rows[5].end == NINE + 101 * MIN, "the sermon began at 9:56 and ends at 10:41");
    OK(p.rows[6].start == NINE + 101 * MIN && p.end == NINE + 106 * MIN && p.plannedEnd == NINE + 100 * MIN && p.lateMin == 6, "it ends about 10:46, 6 minutes later than planned");
    OK(p.segs.size() == 7 && p.segs[5].kind == PlanSeg::Now && p.segs[6].kind == PlanSeg::Ahead, "seven blocks on the strip");
    p = makePlan(s, l, NINE - 40000, w, w); OK(p.lateMin == 7, "planned end 10:39 on the clock, ends 10:46: 7 minutes");
    p = makePlan(s, l, NINE + 40000, w, w); OK(p.lateMin == 6, "planned end 10:40 on the clock, ends 10:46: 6 minutes");
    // Next by mistake, then back: the strip is as if it never happened
    s.next(w); l.follow(s, w); w += 15000; run(s, l, w); s.prev(w); l.follow(s, w); w += 15000; run(s, l, w); p = makePlan(s, l, NINE, w, w);
    OK(p.segs.size() == 7 && p.rows[5].start == NINE + 56 * MIN && p.end == NINE + 106 * MIN, "a stray Next leaves no trace on the strip");
    // over time
    w += 30 * MIN; run(s, l, w); p = makePlan(s, l, NINE, w, w); OK(p.rows[5].end == w && p.end == w + 5 * MIN, "over time: the end moves with the clock");
    // the second service: the first part starts again from its full time
    s.newService(w); w += 15 * MIN; s.tick(w); l.follow(s, w); s.play(w); l.follow(s, w);
    p = makePlan(s, l, 0, w, w); OK(p.start == w && p.segs.size() == 7 && p.rows[0].kind == PlanRow::Now, "a second service starts its own strip");
  }
  {
    ServiceTimer s; ServiceLog l; int64_t w = NINE; s.lastMs = w; s.play(w); l.follow(s, w); w += 5 * MIN; run(s, l, w); s.jump(5, true, w); l.follow(s, w);
    Plan p = makePlan(s, l, NINE, w, w); OK(p.rows[2].kind == PlanRow::Skipped && p.rows[0].kind == PlanRow::Done && p.lateMin == -45, "parts that were passed over are skipped, and the service ends earlier");
    // the sermon is interrupted for the offering, and goes on with the time it had
    w += 20 * MIN; run(s, l, w); s.jump(4, true, w); l.follow(s, w); w += 4 * MIN; run(s, l, w); p = makePlan(s, l, NINE, w, w);
    OK(p.rows[5].end - p.rows[5].start == 25 * MIN && p.end == w + 6 * MIN + 25 * MIN + 5 * MIN, "a part that was interrupted counts with the 25 minutes it still has, not with 45");
    s.sections.clear(); p = makePlan(s, l, NINE, w, w); OK(p.rows.empty() && p.end >= p.start, "no parts: no crash");
  }
  {
    // a service that runs past midnight: only lengths of time are used, never the date
    const int64_t DAY = 24 * 60 * MIN, TEN = 22 * 60 * MIN; ServiceTimer s; ServiceLog l; s.sections = {{"a", "Praise", 150}, {"b", "Crossover prayer", 60}}; s.idx = 0; s.remainMs = s.fullMs = 150 * MIN; s.lastMs = TEN;
    s.play(TEN); l.follow(s, TEN); run(s, l, DAY + 20 * MIN); Plan p = makePlan(s, l, TEN, DAY + 20 * MIN, DAY + 20 * MIN);
    OK(p.rows[0].kind == PlanRow::Now && p.rows[1].start == DAY + 30 * MIN && p.end == DAY + 90 * MIN && p.lateMin == 0, "a service that crosses midnight stays as planned");
    OK(plannedWall(22 * 60, 0, DAY + 20 * MIN, TEN) == TEN, "planned start 10:00 PM, asked at 12:20 AM: the evening before");
    OK(plannedWall(9 * 60, 5 * DAY, 5 * DAY + 20 * 60 * MIN, 0) == 6 * DAY + NINE, "not started, asked the evening before: tomorrow morning");
    OK(plannedWall(9 * 60, 5 * DAY, 5 * DAY + NINE + 10 * MIN, 0) == 5 * DAY + NINE, "not started, 10 minutes late: this morning");
    OK(plannedWall(-1, 0, NINE, 0) == 0, "no planned start");
  }
  {
    // the PC's clock was wrong, and the network puts it right in the middle of the service
    ServiceTimer s; ServiceLog l; int64_t w = NINE; s.lastMs = w; s.play(w); l.follow(s, w); w += 4 * MIN; run(s, l, w); s.next(w); l.follow(s, w); run(s, l, w + MIN);
    l.shift(180 * MIN); const Plan p = makePlan(s, l, 0, w + 181 * MIN, w + 181 * MIN);
    OK(p.start == NINE + 180 * MIN && p.segs[0].end - p.segs[0].start == 4 * MIN && p.rows[1].start == NINE + 184 * MIN && p.lateMin == -1, "the clock was set by 3 hours: the times of the service move along");
  }

  // ---- the stage screen after its cable was out. It must never land on the projector by itself ----
  {
    const ScreenId laptop{"\\\\.\\DISPLAY1", "LGD|0x05E5|"}, tv{"SAMSUNG", "Samsung|SAMSUNG|0123"}, projector{"EPSON PJ", "Seiko Epson|EPSON PJ|77"};
    OK(findScreen({laptop, projector, tv}, tv, {laptop, projector}) == 2, "it is there");
    OK(findScreen({laptop, projector}, tv, {laptop, projector}) == -1, "cable out: it is not there");
    OK(findScreen({laptop, projector, {"SAMSUNG (1)", tv.model}}, tv, {laptop, projector}) == 2, "back under another name: its make, model and number tell");
    OK(findScreen({laptop, {"SAMSUNG", "Samsung|SAMSUNG|9999"}}, tv, {laptop}) == -1, "another screen that has the same name: no");
    const ScreenId tv2{"\\\\.\\DISPLAY2", "Sam|TV|1"}; OK(findScreen({laptop, {tv2.name, ""}}, tv2, {laptop}) == 1, "same name, and it does not say what it is: yes");
    OK(findScreen({laptop, {tv2.name, projector.model}}, tv2, {laptop}) == -1, "the projector was plugged in where the stage screen was: no");
    // two TVs that are the same down to the number
    const ScreenId one{"SAMSUNG (1)", tv.model}, two{"SAMSUNG (2)", tv.model};
    OK(findScreen({laptop, one, two}, two, {laptop, one}) == 2 && findScreen({laptop, one, two}, one, {laptop, two}) == 1, "twins: each is found by its own name");
    OK(findScreen({laptop, one}, two, {laptop, one}) == -1, "twins: the stage cable is out. The other one was there all along: no");
    OK(findScreen({laptop, {"SAMSUNG", tv.model}}, two, {laptop, one}) == -1, "also when the PC gave that one a new name meanwhile");
    OK(findScreen({laptop, two, {"SAMSUNG (1)", tv.model}}, {"SAMSUNG", tv.model}, {laptop, two}) == 2, "twins: it comes back under a new name, and the other one is still known: yes");
    OK(findScreen({laptop, two, two}, one, {laptop, two}) == -1, "twins with the same name: not certain, so no");
    OK(findScreen({laptop, one}, one, {laptop, two}) == -1 && findScreen({laptop, one, two}, one, {laptop, two}) == 1, "both were out: it waits until both are back");
    // screens that never say what they are (some adapters)
    const ScreenId a{"DISPLAY2", ""}, b{"DISPLAY3", ""};
    OK(findScreen({laptop, a, b}, b, {laptop, a}) == 2 && findScreen({laptop, a}, b, {laptop, a}) == -1, "only names: found by its name, and not taken for the other one");
    OK(findScreen({laptop, {"DISPLAY3", projector.model}}, b, {laptop, a}) == -1, "only a name, and now a screen that says it is a projector: no");
    OK(findScreen({}, tv, {}) == -1 && findScreen({laptop}, {}, {}) == -1, "no screens, or none was chosen yet");
  }

  std::printf("%d passed, %d failed\n", passes, fails);
  return fails ? 1 : 0;
}
