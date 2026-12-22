// Finds the stage screen again after its cable was out. No window code in it, so every case can be tested without a second monitor.
#pragma once
#include <string>
#include <vector>

namespace trmwo {

struct ScreenId {
  std::string name;    // what the PC calls it. Windows: its make ("SAMSUNG", with two of them "SAMSUNG (2)"), or its place ("\\.\DISPLAY2") when it does not say
  std::string model;   // make, model and serial number. Empty when it does not say
  bool operator==(const ScreenId& o) const { return name == o.name && model == o.model; }
};

// all: the screens that are connected now. want: the stage screen. beside: the screens that were connected beside it while it was there.
// Gives its place in all. -1: it is not there, or that is not certain. The preacher's picture must never jump to the projector
// by itself, so in doubt it stays away and the operator chooses.
int findScreen(const std::vector<ScreenId>& all, const ScreenId& want, const std::vector<ScreenId>& beside);

}  // namespace trmwo
