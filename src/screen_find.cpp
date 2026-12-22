#include "screen_find.hpp"
#include <algorithm>

namespace trmwo {

int findScreen(const std::vector<ScreenId>& all, const ScreenId& want, const std::vector<ScreenId>& beside) {
  auto wasBeside = [&](const ScreenId& s) { return std::find(beside.begin(), beside.end(), s) != beside.end(); };
  if (!want.model.empty()) {
    auto alike = [&](const ScreenId& s) { return s.model == want.model; };
    std::vector<int> found, fresh;   // the screens like it, and those of them that did not stand beside it
    for (int i = 0; i < (int)all.size(); ++i) if (alike(all[i])) { found.push_back(i); if (!wasBeside(all[i])) fresh.push_back(i); }
    if (!found.empty()) {
      if ((long)found.size() <= std::count_if(beside.begin(), beside.end(), alike)) return -1;   // it has a twin, and one of them is missing: perhaps this one
      if (fresh.size() == 1) return fresh[0];
      int at = -1;   // several could be it: only its own name tells
      for (int i : found) if (all[i].name == want.name) { if (at >= 0) return -1; at = i; }
      return at;
    }
  }
  // no screen says that it is this one. A screen with its name that does not say what it is, is taken for it
  for (int i = 0; i < (int)all.size(); ++i) if (!want.name.empty() && all[i].name == want.name && all[i].model.empty() && !wasBeside(all[i])) return i;
  return -1;
}

}  // namespace trmwo
