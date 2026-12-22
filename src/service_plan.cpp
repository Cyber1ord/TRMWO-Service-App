#include "service_plan.hpp"
#include <algorithm>
#include <cstdlib>

namespace trmwo {

void ServiceLog::follow(const ServiceTimer& t, int64_t wall) {
  const Section* c = t.current();
  const bool open = !runs.empty() && runs.back().end == 0;
  if (open && (!c || runs.back().id != c->id)) runs.back().end = std::max(runs.back().start, wall);   // another part is on now
  else if (open) { runs.back().name = c->name; return; }                                             // the same part: paused or not, it goes on
  if (!c || !t.running) return;
  if (t.idx == 0 && !runs.empty() && t.remainMs >= t.fullMs - 3000) runs.clear();                     // the first part starts from its full time: a new service
  const size_t n = runs.size();
  if (n >= 2 && runs[n - 2].id == c->id && wall - runs[n - 2].end <= ServiceTimer::kSlipMs) runs.pop_back();   // a slip put right: as if it never happened
  if (!runs.empty() && runs.back().id == c->id && wall - runs.back().end <= ServiceTimer::kSlipMs) { runs.back().end = 0; return; }
  runs.push_back({c->id, c->name, wall, 0});
}

Plan makePlan(const ServiceTimer& t, const ServiceLog& log, int64_t plannedStart, int64_t wall, int64_t now) {
  Plan p;
  const int n = (int)t.sections.size();
  p.started = log.startedAt() > 0;
  p.planned = plannedStart > 0;
  p.plannedStart = plannedStart;
  p.start = p.started ? log.startedAt() : p.planned ? std::max(plannedStart, wall) : wall;
  int64_t total = 0;
  for (const auto& s : t.sections) total += (int64_t)s.mins * 60000;
  p.plannedEnd = (p.planned ? plannedStart : p.start) + total;

  // the past, as it really was
  int64_t nowStart = 0;
  for (const auto& r : log.runs) {
    if (r.end == 0) { nowStart = r.start; continue; }
    p.segs.push_back({PlanSeg::Past, r.name, r.start, r.end});
  }
  // the part that is on, and the parts to come
  int64_t at = p.started ? std::max(wall, p.start) : p.start;
  p.rows.resize(n);
  for (int i = 0; i < n; ++i) {
    PlanRow& row = p.rows[i];
    const auto& s = t.sections[i];
    int64_t first = 0, last = 0;
    for (const auto& r : log.runs) if (r.id == s.id) {
      if (!first) first = r.start;
      last = r.end ? r.end : wall;
      row.spentMs += last - r.start;
    }
    if (i < t.idx) {
      row.kind = first ? PlanRow::Done : PlanRow::Skipped;
      row.start = first; row.end = last;
    } else if (i == t.idx) {
      row.kind = PlanRow::Now;
      row.start = nowStart ? nowStart : at;
      row.end = at + std::max<int64_t>(0, t.remainMs);
      p.segs.push_back({PlanSeg::Now, s.name, row.start, row.end});
      at = row.end;
    } else {
      row.kind = PlanRow::Ahead;
      Left l;   // a part that was left a moment ago carries on with the time it had
      row.start = at; row.end = at + (t.left(s.id, now, l) ? std::max<int64_t>(0, l.remainMs) : (int64_t)s.mins * 60000);
      p.segs.push_back({PlanSeg::Ahead, s.name, row.start, row.end});
      at = row.end;
    }
  }
  p.end = at;
  p.lateMin = (int)(p.end / 60000 - p.plannedEnd / 60000);   // from the minutes as they are shown, so that "ends 10:46, planned 10:40" always says 6
  return p;
}

int64_t plannedWall(int planMin, int64_t midnight, int64_t wall, int64_t startedAt) {
  if (planMin < 0) return 0;
  const int64_t day = 24 * 60 * 60000LL, first = midnight + planMin * 60000LL;
  int64_t best = 0;
  for (int k = -2; k <= 2; ++k) {
    const int64_t c = first + k * day;
    if (startedAt > 0) { if (!best || std::llabs(c - startedAt) < std::llabs(best - startedAt)) best = c; }
    else if (c >= wall - 3 * 60 * 60000LL && !best) best = c;
  }
  return best;
}

}  // namespace trmwo
