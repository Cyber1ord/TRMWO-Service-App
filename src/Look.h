#pragma once
#include <QColor>
#include <QString>

// How the timer looks: set in the control window, used by the stage screen and the preview.
struct Look {
  QString font = "Segoe UI";
  int sizePct = 100;   // size of the big numbers, as a percent of the biggest that fits
  bool bold = true;
  QColor bg{"#05080f"};
  QColor normal{"#ffffff"};
  QColor warn{"#f2b030"};
  QColor over{"#ff5a5a"};
};
