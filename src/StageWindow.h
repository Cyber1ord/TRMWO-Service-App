#pragma once
#include <QImage>
#include <QSize>
#include <QWidget>
#include "Look.h"
#include "timer_core.hpp"

class QScreen;
class QPainter;

// Draws the whole stage picture (countdown, clock, section, message) at any size.
struct StageVideo { QImage img; int mode = 0; };   // mode: 0 off, 1 behind the timer (dimmed), 2 left half
void paintStage(QPainter& p, QSize size, const trmwo::ServiceTimer& tm, const Look& lk, const StageVideo* vid = nullptr);

// The screen for the preacher: the countdown, the time of day, the section name and a message. Full screen on the monitor you choose.
class StageWindow : public QWidget {
  Q_OBJECT
 public:
  explicit StageWindow(trmwo::ServiceTimer* timer, const Look* look, const StageVideo* video, QWidget* parent = nullptr);
  void showOnScreen(QScreen* screen, bool activate = true);   // activate: it also gets the keyboard

 signals:
  void togglePlay();
  void nextSection();
  void prevSection();
  void undoPressed();
  void closedByUser();

 protected:
  void paintEvent(QPaintEvent*) override;
  void keyPressEvent(QKeyEvent*) override;
  void closeEvent(QCloseEvent*) override;

 private:
  trmwo::ServiceTimer* t_;
  const Look* look_;
  const StageVideo* video_;
};
