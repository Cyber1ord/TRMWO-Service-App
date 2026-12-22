// The service timer's logic, with no window code in it: the order of service, the countdown, the warning and over-time states,
// "start the next section by itself", typing a time left, and picking the timer up again after a restart.
// It never reads a clock itself: every call that depends on time is given "now" (milliseconds), so tests can drive time without waiting.
#pragma once
#include <cstdint>
#include <map>
#include <string>
#include <vector>

namespace trmwo {

struct Section { std::string id; std::string name; int mins = 5; };

enum class TimerState { Idle, Ready, Run, Warn, Over };
enum class StageMode { Countdown, Clock, Both };

struct Settings {
  int warnMin = 2;               // turn amber when this many minutes are left (0 = only at zero)
  bool autoNext = false;         // start the next section by itself when time is up
  StageMode stageMode = StageMode::Countdown;
  std::string clockFmt = "12";   // "12" 1:45 PM, "12s" 1:45:30 PM, "24" 13:45, "24s" 13:45:30
  bool stageName = true;         // show the section name (top line) on the stage screen, NDI and video
  bool stageClock = true;        // with the countdown, also show the time of day in the corner
  bool stageBar = true;          // a bar under the numbers that empties as the time passes
  std::string message;           // shown to the preacher, e.g. "Please wrap up"
};

// What a part still had when it was left, so that coming back to it does not lose the time.
struct Left {
  int64_t remainMs = 0;   // time left (negative = over time)
  int64_t fullMs = 0;     // what its time-left bar measured against
  bool ran = false;       // its clock was running
  int64_t at = 0;         // when it was left ("now" of that moment)
};
// Next and Previous within 2 minutes: one of the two was a slip. Which one shows a moment later: the part with the shorter stay
// was only passed through. Until then both answers are kept.
struct Kept : Left {
  int64_t stay = 0;       // above 0: how long it was on, between leaving another part and going back to that one
  bool had = false;       // what it had before that
  Left before;
};

// One step back. Next, Previous, Go to, Restart, a new time and New service can each be undone once.
enum class UndoKind { Jump, Restart, Time, NewService };
struct Undo {
  bool on = false;
  UndoKind kind = UndoKind::Jump;
  int64_t at = 0;                       // when it happened
  struct State {
    std::string id;                     // the part that was on
    int64_t remainMs = 0, fullMs = 0;
    bool running = false;
    std::map<std::string, Kept> kept;
  } was;                                // how it was before
};

class ServiceTimer {
 public:
  static constexpr int64_t kSlipMs = 2 * 60000;    // back within 2 minutes: it was a slip, and the clock of the part never really stopped
  static constexpr int64_t kPassMs = 10000;        // a part that ran for less than 10 seconds was only passed through: nothing to keep
  static constexpr int64_t kKeepMs = 10 * 60000;   // a part keeps its time for 10 minutes. Later it starts full again (a second service)

  ServiceTimer();                                   // starts with the usual seven parts of a service
  std::vector<Section> sections;
  Settings settings;
  int idx = 0;                  // current section
  int64_t remainMs = 0;         // time left in it (negative = over time)
  bool running = false;
  bool autoFired = false;
  int64_t lastMs = 0;
  int64_t fullMs = 0;           // what the time-left bar measures against: the part's length, or the time that was set
  std::map<std::string, Kept> kept;   // by part id. Ask left() what a part still has
  Undo undo;

  const Section* current() const;
  const Section* next() const;                      // the section after the current one, or null
  bool left(const std::string& id, int64_t now, Left& out) const;   // what a part still has from before. False: its full time
  void applyOrder(const std::vector<Section>& ns, int64_t now);   // replace the order of service (from RS); keeps the running part when its id survives
  void go(int i, bool run, int64_t now);            // to a section with its full time, running or not
  bool jump(int i, bool run, int64_t now);          // to a section as it was left (see Kept). False: nothing to do, nothing changed
  bool next(int64_t now);                           // false on the last part: its clock is not touched
  bool prev(int64_t now);                           // false on the first part
  void restart(int64_t now);                        // the part's full time again, waiting for Start
  void newService(int64_t now);                     // every part has its full time again; the first part waits for Start
  bool undoLast(int64_t now);
  bool undoShown(int64_t now) const;                // can it be undone? Not after 30 s when the part was nearly over anyway
  bool undoOffered(int64_t now) const;              // and is it worth a bar on the window? Not when the part that was left had hardly begun
  void syncTo(int i, int64_t remain, bool run, int64_t now);   // Revival Studio says exactly where it is: nothing to undo or to keep
  void play(int64_t now);                           // start / pause
  void tick(int64_t now);                           // call often (4 to 10 times a second)
  void adjust(int64_t deltaMs);                     // add or take away time
  bool setFrom(const std::string& text, int64_t now);   // "12" = 12 min, "12:30" = 12 min 30 s, "1:12:30" = 1 h 12 min 30 s
  bool setHms(int hours, int minutes, int seconds, int64_t now);   // time left from hours / minutes / seconds (hours may be 0)
  // "Ends at": count down to a time of day (24-hour clock). todayMs = milliseconds since midnight now. A time already past means tomorrow.
  bool setEndsAt(int hour24, int minute, int second, int64_t todayMs, int64_t now);
  TimerState state() const;

  // after a restart: the saved index and time left; a timer that was running keeps counting through the time the app was closed
  void restore(int savedIdx, int64_t savedRemainMs, bool wasRunning, int64_t savedAtWallMs, int64_t wallNowMs, int64_t now);

  static std::string addId();                       // a new unique-enough section id
  static std::string shown(int64_t ms);             // what the screens show: the countdown, or TIME UP once it is over (never counts up)
  static std::string fmt(int64_t ms);               // 05:00, 1:05:00, +00:12 when over time
  static std::string clockText(int hour, int minute, int second, const std::string& fmt);

 private:
  void advance(int64_t now);                        // bring the time left up to date
  void enter(int i, bool run, int64_t now, bool asLeft);
  void remember(UndoKind kind, int64_t now);
  int64_t enteredMs_ = 0;                           // when the part that is on was opened
  bool hadBefore_ = false;                          // and what it still had from before
  Left before_;
  bool changed_ = false;                            // its time was changed by hand since then: so it was not only passed through
};

}  // namespace trmwo
