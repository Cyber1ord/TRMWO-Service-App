// The service timer's logic, with no window code in it: the order of service, the countdown, the warning and over-time states,
// "start the next section by itself", typing a time left, and picking the timer up again after a restart.
// It never reads a clock itself: every call that depends on time is given "now" (milliseconds), so tests can drive time without waiting.
#pragma once
#include <cstdint>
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
  std::string message;           // shown to the preacher, e.g. "Please wrap up"
};

class ServiceTimer {
 public:
  ServiceTimer();                                   // starts with the usual seven parts of a service
  std::vector<Section> sections;
  Settings settings;
  int idx = 0;                  // current section
  int64_t remainMs = 0;         // time left in it (negative = over time)
  bool running = false;
  bool autoFired = false;
  int64_t lastMs = 0;

  const Section* current() const;
  const Section* next() const;                      // the section after the current one, or null
  void applyOrder(const std::vector<Section>& ns, int64_t now);   // replace the order of service (from RS); keeps the running part when its id survives
  void go(int i, bool run, int64_t now);            // jump to a section, with the full time, running or not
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
};

}  // namespace trmwo
