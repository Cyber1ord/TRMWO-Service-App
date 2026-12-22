#include "KeepAwake.h"
#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#endif

namespace keepawake {
static bool now = false;

void set(bool want) {
  if (want == now) return;
  now = want;
#ifdef _WIN32
  SetThreadExecutionState(want ? (ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED) : ES_CONTINUOUS);   // holds until it is changed or the program ends
#endif
}
bool on() { return now; }
}  // namespace keepawake
