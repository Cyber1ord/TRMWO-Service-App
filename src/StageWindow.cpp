#include "StageWindow.h"
#include <QCloseEvent>
#include <QDateTime>
#include <QFont>
#include <QFontMetrics>
#include <QGuiApplication>
#include <QKeyEvent>
#include <QPainter>
#include <QScreen>
#include <QWindow>

using namespace trmwo;

// Draws text as large as it can be and still fit in the rectangle.
static void drawFit(QPainter& p, const QRect& r, const QString& s, const QColor& c, bool bold, Qt::Alignment al, const QString& family, int pct = 100) {
  if (s.isEmpty() || r.width() < 4 || r.height() < 4) return;
  QFont f;
  f.setFamily(family);
  f.setBold(bold);
  int lo = 6, hi = qMax(7, r.height()), best = 6;
  while (lo <= hi) {
    const int mid = (lo + hi) / 2;
    f.setPixelSize(mid);
    const QFontMetrics fm(f);
    if (fm.horizontalAdvance(s) <= r.width() && fm.height() <= r.height()) { best = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  best = qMax(6, best * qBound(20, pct, 200) / 100);
  f.setPixelSize(best);
  p.setFont(f);
  p.setPen(c);
  QRect rr = r;   // above 100 % the text is bigger than its box: grow the box around its centre so it stays centred
  const QFontMetrics fm(f);
  const int ow = fm.horizontalAdvance(s) - r.width(), oh = fm.height() - r.height();
  if (ow > 0) rr.adjust(-ow / 2 - 2, 0, ow / 2 + 2, 0);
  if (oh > 0) rr.adjust(0, -oh / 2 - 2, 0, oh / 2 + 2);
  p.drawText(rr, int(al | Qt::AlignVCenter | Qt::TextSingleLine), s);
}

StageWindow::StageWindow(ServiceTimer* timer, const Look* look, const StageVideo* video, QWidget* parent) : QWidget(parent, Qt::Window | Qt::FramelessWindowHint), t_(timer), look_(look), video_(video) {
  setWindowTitle("Stage timer");
  setFocusPolicy(Qt::StrongFocus);
}

void StageWindow::showOnScreen(QScreen* screen) {
  if (!screen) screen = QGuiApplication::primaryScreen();
  winId();
  if (windowHandle()) windowHandle()->setScreen(screen);
  if (isFullScreen()) showNormal();
  setGeometry(screen->geometry());   // a plain frameless window the size of that screen: lands on the chosen monitor even with mixed DPI
  show();
  setGeometry(screen->geometry());
  raise();
  activateWindow();
}

void StageWindow::closeEvent(QCloseEvent* e) {
  emit closedByUser();
  QWidget::closeEvent(e);
}

void StageWindow::keyPressEvent(QKeyEvent* e) {
  switch (e->key()) {
    case Qt::Key_Escape: close(); break;
    case Qt::Key_Space: emit togglePlay(); break;
    case Qt::Key_N: case Qt::Key_Right: emit nextSection(); break;
    case Qt::Key_P: case Qt::Key_Left: emit prevSection(); break;
    default: QWidget::keyPressEvent(e);
  }
}

void StageWindow::paintEvent(QPaintEvent*) {
  QPainter p(this);
  paintStage(p, size(), *t_, *look_, video_);
}

// One painter for the stage window and for the picture sent out over NDI.
void paintStage(QPainter& p, QSize size, const ServiceTimer& tm, const Look& lk, const StageVideo* vid) {
  const ServiceTimer* t_ = &tm;
  const Look* look_ = &lk;
  p.setRenderHint(QPainter::TextAntialiasing, true);
  const int W0 = size.width(), H = size.height();
  int W = W0;
  const bool overNow = tm.state() == TimerState::Over;
  const bool red = flashRed(lk, overNow);
  p.fillRect(QRect(0, 0, W0, H), red ? look_->over : look_->bg);
  const bool hasVideo = vid && vid->mode > 0 && !vid->img.isNull();
  if (hasVideo) {   // a picture from NDI (for example the Revival Studio program)
    p.save();
    p.setRenderHint(QPainter::SmoothPixmapTransform, false);   // fast scaling: a big NDI picture must not slow the window
    const QRect area = vid->mode == 2 ? QRect(0, 0, W0 / 2, H) : QRect(0, 0, W0, H);
    p.setClipRect(area);
    if (vid->mode == 1) p.setOpacity(0.35);
    const QSize sz = vid->img.size().scaled(area.size(), vid->mode == 1 ? Qt::KeepAspectRatioByExpanding : Qt::KeepAspectRatio);
    p.drawImage(QRect(area.x() + (area.width() - sz.width()) / 2, area.y() + (area.height() - sz.height()) / 2, sz.width(), sz.height()), vid->img);
    p.restore();
    if (vid->mode == 2) { p.translate(W0 / 2, 0); W = W0 / 2; }
  }

  const auto st = t_->state();
  QColor col = look_->normal;
  if (st == TimerState::Over) col = look_->flash ? QColor("#ffffff") : look_->over;   // white on the red flash
  else if (st == TimerState::Warn) col = look_->warn;
  const QString fam = look_->font;
  const bool bd = look_->bold;
  const int pct = look_->sizePct;
  const QColor dim = red ? QColor("#ffe6e6") : QColor("#9fb0c8"), amber("#f2b030");   // light text on the red flash

  const QTime now = QTime::currentTime();
  const QString clock = QString::fromStdString(ServiceTimer::clockText(now.hour(), now.minute(), now.second(), t_->settings.clockFmt));
  const QString count = t_->current() ? QString::fromStdString(ServiceTimer::fmt(t_->remainMs)) : QStringLiteral("--:--");
  const int mx = int(W * 0.04);
  const auto mode = t_->settings.stageMode;

  // top line: the section name (and the corner clock beside the countdown)
  const bool corner = mode == StageMode::Countdown && t_->settings.stageClock;
  QString name = QStringLiteral("No sections");
  if (const Section* c = t_->current()) name = QString::number(t_->idx + 1) + ". " + QString::fromStdString(c->name);
  drawFit(p, QRect(mx, int(H * 0.04), int(W * (corner ? 0.62 : 0.92)), int(H * 0.11)), name, dim, true, Qt::AlignLeft, fam);
  if (corner) drawFit(p, QRect(int(W * 0.68), int(H * 0.04), int(W * 0.28), int(H * 0.09)), clock, dim, true, Qt::AlignRight, fam);

  // the big numbers
  if (mode == StageMode::Clock) {
    drawFit(p, QRect(mx, int(H * 0.2), W - 2 * mx, int(H * 0.56)), clock, look_->normal, bd, Qt::AlignHCenter, fam, pct);
  } else if (mode == StageMode::Both) {
    drawFit(p, QRect(mx, int(H * 0.16), W - 2 * mx, int(H * 0.30)), clock, look_->normal, bd, Qt::AlignHCenter, fam, pct);
    drawFit(p, QRect(mx, int(H * 0.47), W - 2 * mx, int(H * 0.30)), count, col, bd, Qt::AlignHCenter, fam, pct);
  } else {
    drawFit(p, QRect(mx, int(H * 0.17), W - 2 * mx, int(H * 0.56)), count, col, bd, Qt::AlignHCenter, fam, pct);
  }

  // what is next
  QString nx;
  if (!t_->current()) nx = QString();
  else if (const Section* n = t_->next()) nx = "Next: " + QString::fromStdString(n->name) + " (" + QString::number(n->mins) + " min)";
  else nx = QStringLiteral("Last section");
  drawFit(p, QRect(mx, int(H * 0.77), W - 2 * mx, int(H * 0.07)), nx, dim, false, Qt::AlignHCenter, fam);

  // the message for the preacher
  const QString msg = QString::fromStdString(t_->settings.message).trimmed();
  if (!msg.isEmpty()) {
    const QRect bar(mx, int(H * 0.86), W - 2 * mx, int(H * 0.11));
    p.setPen(Qt::NoPen);
    p.setBrush(amber);
    p.drawRoundedRect(bar, H * 0.02, H * 0.02);
    drawFit(p, bar.adjusted(int(H * 0.02), int(H * 0.012), -int(H * 0.02), -int(H * 0.012)), msg, QColor("#1a1200"), true, Qt::AlignHCenter, fam);
  }
}
