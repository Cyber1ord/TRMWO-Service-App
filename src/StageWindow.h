#pragma once
#include <QSize>
#include <QWidget>
#include "Look.h"
#include "timer_core.hpp"

class QScreen;
class QPainter;

// Draws the whole stage picture (countdown, clock, section, message) at any size.
void paintStage(QPainter& p, QSize size, const trmwo::ServiceTimer& tm, const Look& lk);

// The screen for the preacher: the countdown, the time of day, the section name and a message. Full screen on the monitor you choose.
class StageWindow : public QWidget {
  Q_OBJECT
 public:
  explicit StageWindow(trmwo::ServiceTimer* timer, const Look* look, QWidget* parent = nullptr);
  void showOnScreen(QScreen* screen);

 signals:
  void togglePlay();
  void nextSection();
  void prevSection();
  void closedByUser();

 protected:
  void paintEvent(QPaintEvent*) override;
  void keyPressEvent(QKeyEvent*) override;
  void closeEvent(QCloseEvent*) override;

 private:
  trmwo::ServiceTimer* t_;
  const Look* look_;
};
