#pragma once
#include <QImage>
#include <QPushButton>
#include <QStyledItemDelegate>
#include <QWidget>
#include <functional>
#include "Look.h"
#include "StageWindow.h"
#include "service_plan.hpp"

// The parts of the dashboard that draw themselves.

// The strip across the top: the whole service as one line. What is done, the part that is on, what is still to come, and the planned end.
class ServiceStrip : public QWidget {
  Q_OBJECT
 public:
  explicit ServiceStrip(QWidget* parent = nullptr);
  void setPlan(const trmwo::Plan& plan, int64_t wall, trmwo::TimerState st, bool running);
  std::function<QString(int64_t)> clock;   // writes a time of day the way the user chose
  QSize sizeHint() const override { return {600, 46}; }
  QSize minimumSizeHint() const override { return {200, 46}; }

 protected:
  void paintEvent(QPaintEvent*) override;
  bool event(QEvent*) override;   // the name and the times of a block, when the mouse rests on it

 private:
  double x(int64_t wall) const;
  trmwo::Plan plan_;
  int64_t wall_ = 0;
  trmwo::TimerState st_ = trmwo::TimerState::Idle;
  bool running_ = false;
};

// The preacher's screen, small: drawn by the same code as the stage screen itself, so it is always exactly what the preacher sees.
class StagePreview : public QWidget {
  Q_OBJECT
 public:
  enum State { Hidden, Live, Lost };
  StagePreview(const trmwo::ServiceTimer* t, const Look* look, const StageVideo* video, QWidget* parent = nullptr);
  void setState(State s) { if (s != state_) { state_ = s; update(); } }
  void setStageSize(QSize s);   // the size of the chosen screen
  QRect picture() const;   // where the picture is inside this widget
  QSize sizeHint() const override { return {640, 360}; }
  QSize minimumSizeHint() const override { return {320, 180}; }

 protected:
  void paintEvent(QPaintEvent*) override;
  void resizeEvent(QResizeEvent*) override { fit(); }

 private:
  void fit();   // never higher than the picture needs
  const trmwo::ServiceTimer* t_;
  const Look* look_;
  const StageVideo* video_;
  State state_ = Hidden;
  QSize stage_{1920, 1080};
};

// One line of the order of service. The list keeps the values, this draws them.
class OrderDelegate : public QStyledItemDelegate {
  Q_OBJECT
 public:
  enum Role { Time = Qt::UserRole + 1, Side, Kind, Sub, Done, Shade, Bar, Id };   // Kind: trmwo::PlanRow::Kind. Done: 0 to 1. Shade, Bar: the colours of the part that is on
  using QStyledItemDelegate::QStyledItemDelegate;
  void paint(QPainter*, const QStyleOptionViewItem&, const QModelIndex&) const override;
  QSize sizeHint(const QStyleOptionViewItem&, const QModelIndex&) const override;
};

// A button with a title, a second line under it if there is one, and its key ("Space") on it.
class KeyButton : public QPushButton {
  Q_OBJECT
 public:
  explicit KeyButton(const QString& key, QWidget* parent = nullptr);
  void setTexts(const QString& title, const QString& sub = QString());
  void setInk(const QColor& c) { if (c != ink_) { ink_ = c; update(); } }
  void setBig(int px) { px_ = px; }
  QString title() const { return title_; }
  QString sub() const { return sub_; }
  QSize sizeHint() const override;
  QSize minimumSizeHint() const override;

 protected:
  void paintEvent(QPaintEvent*) override;

 private:
  QString key_, title_, sub_;
  QColor ink_{"#e7ebf1"};
  int px_ = 14;
};
