#pragma once
#include <QColor>
#include <QDateTime>
#include <QString>

// The font of the big numbers. It comes inside the program (see Theme), so it looks the same on every PC.
inline const char* const kNumberFont = "Barlow Condensed";

// How the preacher's screen looks: set in the control window, used by the stage screen, the picture on the dashboard and NDI.
struct Look {
  QString font = kNumberFont;
  int sizePct = 100;   // size of the big numbers, as a percent of the biggest that fits
  bool bold = true;
  QColor bg{"#05080f"};
  QColor normal{"#ffffff"};
  QColor warn{"#f2b030"};
  QColor over{"#d40000"};   // background when the time is up
  bool flash = true;        // flash the over-time background
};

// True in the "red" half of the flash: half a second red, half a second normal, from the wall clock.
inline bool flashRed(const Look& lk, bool overTime) { return overTime && lk.flash && (QDateTime::currentMSecsSinceEpoch() / 500) % 2 == 0; }
