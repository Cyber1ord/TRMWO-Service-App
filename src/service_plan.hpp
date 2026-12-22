// When each part began, how long it took, and when the service ends. No window code in it, and it never reads a clock itself:
// every call is given the time of day as "wall" (milliseconds, any day), so tests can drive it.
// Only lengths of time are used, never the date, so a service that runs past midnight works like any other.
#pragma once
#include "timer_core.hpp"

namespace trmwo {

// One stretch of time in which a part was on.
struct PartRun {
  std::string id, name;
  int64_t start = 0;
  int64_t end = 0;          // 0 = it is still on
};

// What really happened so far. Call follow() after every change and on every tick; it works out the rest by itself.
class ServiceLog {
 public:
  std::vector<PartRun> runs;                        // in the order they happened
  void follow(const ServiceTimer& t, int64_t wall);
  int64_t startedAt() const { return runs.empty() ? 0 : runs.front().start; }   // 0 = not started
  void clear() { runs.clear(); }
  void shift(int64_t ms) { for (auto& r : runs) { r.start += ms; if (r.end) r.end += ms; } }   // the PC's clock was set: the times move along
};

struct PlanRow {            // one line of the order of service
  enum Kind { Done, Skipped, Now, Ahead } kind = Ahead;
  int64_t start = 0, end = 0;
  int64_t spentMs = 0;      // how long it took (Done)
};

struct PlanSeg {            // one block of the strip across the top
  enum Kind { Past, Now, Ahead } kind = Ahead;
  std::string name;
  int64_t start = 0, end = 0;
};

struct Plan {
  std::vector<PlanRow> rows;
  std::vector<PlanSeg> segs;
  bool started = false;
  bool planned = false;     // a planned start is set
  int64_t start = 0;        // when it began, or will begin
  int64_t end = 0;          // when it ends, as things are now
  int64_t plannedStart = 0, plannedEnd = 0;
  int lateMin = 0;          // minutes later than planned (negative = earlier)
};

// plannedStart: the planned start as a wall time (see plannedWall), 0 = none. now: the timer's own clock at this moment.
Plan makePlan(const ServiceTimer& t, const ServiceLog& log, int64_t plannedStart, int64_t wall, int64_t now);

// The planned start (minutes after midnight, -1 = none) as a wall time. midnight = the start of any day near now.
// Started: the day that fits the real start. Not started: today when it is at most 3 hours ago, else the next time it comes.
int64_t plannedWall(int planMin, int64_t midnight, int64_t wall, int64_t startedAt);

}  // namespace trmwo
