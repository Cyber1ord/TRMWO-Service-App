#include "ScreenCard.h"
#include <QApplication>
#include <QGuiApplication>
#include <QLinearGradient>
#include <QPainter>
#include <QRadialGradient>
#include <QScreen>
#include <QTimer>
#include <algorithm>

ScreenCard::ScreenCard(Kind kind) : QWidget(nullptr, Qt::Window | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint), kind_(kind), logo_(":/logo.png") {
  setWindowTitle("Revival Studio Timer");
  setWindowIcon(QIcon(":/icon.png"));
  const QRect a = QGuiApplication::primaryScreen()->availableGeometry();
  const int w = std::min(960, a.width() - 40), h = std::min(600, a.height() - 40);
  setGeometry(a.x() + (a.width() - w) / 2, a.y() + (a.height() - h) / 2, w, h);
  t_.start();
  anim_ = new QTimer(this);
  connect(anim_, &QTimer::timeout, this, [this] { update(); });
  anim_->start(33);
}

static void centred(QPainter& p, const QRect& r, const QString& s, const QFont& f, const QColor& c) {
  p.setFont(f);
  p.setPen(c);
  p.drawText(r, Qt::AlignHCenter | Qt::AlignVCenter | Qt::TextSingleLine, s);
}

void ScreenCard::paintEvent(QPaintEvent*) {
  QPainter p(this);
  p.setRenderHints(QPainter::Antialiasing | QPainter::TextAntialiasing | QPainter::SmoothPixmapTransform);
  const int W = width(), H = height();
  const double k = H / 600.0;
  // the Revival Studio background
  QRadialGradient g(W * 0.5, H * (kind_ == Loading ? 0.35 : 0.4), std::max(W, H) * 0.75);
  if (kind_ == Loading) { g.setColorAt(0, "#16305e"); g.setColorAt(0.55, "#0a1428"); g.setColorAt(1, "#05080f"); }
  else { g.setColorAt(0, "#16305f"); g.setColorAt(0.55, "#0b1630"); g.setColorAt(1, "#060b16"); }
  p.fillRect(rect(), g);
  p.setPen(QPen(QColor("#2a3a5c"), 1));
  p.setBrush(Qt::NoBrush);
  p.drawRect(rect().adjusted(0, 0, -1, -1));

  const double sec = t_.elapsed() / 1000.0;
  auto rise = [&](double delay) { const double v = std::clamp((sec - delay) / 0.7, 0.0, 1.0); return 1 - std::pow(1 - v, 3); };

  const QColor gold("#f2c45a"), white("#ffffff"), dim("#8b97a8");
  if (kind_ == Loading) {
    const double a0 = rise(0);
    p.setOpacity(a0);
    const int lh = int(190 * k * (0.7 + 0.3 * a0)), lw = lh * logo_.width() / logo_.height();
    p.drawPixmap(QRect((W - lw) / 2, int(H * 0.12), lw, lh), logo_);
    QFont nf("Segoe UI", 1); nf.setPixelSize(int(34 * k)); nf.setBold(true); nf.setLetterSpacing(QFont::AbsoluteSpacing, 4.5 * k);
    p.setOpacity(rise(0.2)); centred(p, QRect(0, int(H * 0.56), W, int(48 * k)), "REVIVAL STUDIO TIMER", nf, white);
    QFont sf("Georgia", 1); sf.setPixelSize(int(22 * k)); sf.setItalic(true);
    p.setOpacity(rise(0.45)); centred(p, QRect(0, int(H * 0.56) + int(48 * k), W, int(34 * k)), "Showcasing Jesus to the World", sf, gold);
    // the progress bar fills as the time passes
    p.setOpacity(rise(0.6));
    const int bw = int(360 * k), bx = (W - bw) / 2, by = int(H * 0.79);
    p.setPen(Qt::NoPen); p.setBrush(QColor(255, 255, 255, 31)); p.drawRoundedRect(bx, by, bw, int(4 * k) + 1, 2, 2);
    const double frac = std::clamp(0.08 + sec / 2.2 * 0.92, 0.0, 1.0);
    QLinearGradient bg(bx, 0, bx + bw, 0); bg.setColorAt(0, "#f2b134"); bg.setColorAt(1, "#ffe08a");
    p.setBrush(bg); p.drawRoundedRect(bx, by, int(bw * frac), int(4 * k) + 1, 2, 2);
    QFont tf("Segoe UI", 1); tf.setPixelSize(int(13 * k));
    centred(p, QRect(0, by + int(12 * k), W, int(20 * k)), step_.isEmpty() ? "Loading the order of service…" : step_, tf, QColor(255, 255, 255, 153));
    QFont vf("Segoe UI", 1); vf.setPixelSize(int(12 * k)); vf.setLetterSpacing(QFont::AbsoluteSpacing, 1.4 * k);
    centred(p, QRect(0, H - int(44 * k), W, int(20 * k)), "THE REVIVALIST MINISTRIES WORLD OUTREACH", vf, QColor(255, 255, 255, 102));
  } else {
    p.setOpacity(rise(0));
    const int lh = int(118 * k), lw = lh * logo_.width() / logo_.height();
    p.drawPixmap(QRect((W - lw) / 2, int(H * 0.08), lw, lh), logo_);
    int y = int(H * 0.08) + lh + int(6 * k);
    auto line = [&](double delay, const QString& s, int px, bool bold, bool italic, const QString& fam, const QColor& c, double spacing, int gap) {
      QFont f(fam, 1); f.setPixelSize(int(px * k)); f.setBold(bold); f.setItalic(italic); f.setLetterSpacing(QFont::AbsoluteSpacing, spacing * k);
      p.setOpacity(rise(delay));
      centred(p, QRect(0, y, W, int((px + 8) * k)), s, f, c);
      y += int((px + 8 + gap) * k);
    };
    line(0.05, "REVIVAL STUDIO TIMER", 28, true, false, "Segoe UI", QColor("#e8edf5"), 4, 0);
    line(0.15, "Thank you for serving. God bless you.", 20, false, true, "Georgia", QColor("#f2c14e"), 0, -2);
    line(0.25, "is closing…", 13, false, false, "Segoe UI", dim, 1, 4);
    p.setOpacity(rise(0.35)); p.setPen(QPen(QColor("#f2c14e"), 1)); p.drawLine(W / 2 - int(110 * k), y, W / 2 + int(110 * k), y); y += int(14 * k);
    line(0.45, "SOFTWARE DEVELOPED BY", 12, false, false, "Segoe UI", dim, 2.6, 0);
    line(0.55, "Adeyemo Raphael", 24, true, false, "Segoe UI", QColor("#e8edf5"), 0, 0);
    line(0.65, "rooda43@gmail.com", 15, false, false, "Consolas", QColor("#9fc3ff"), 0, 8);
    line(0.8, "CONTRIBUTOR", 12, false, false, "Segoe UI", dim, 2.6, 0);
    line(0.9, "Bawo Raphael Omagbemi", 24, true, false, "Segoe UI", QColor("#e8edf5"), 0, 0);
    line(1.0, "brainwalksconcept@gmail.com", 15, false, false, "Consolas", QColor("#9fc3ff"), 0, 4);
    line(1.1, "for The Revivalists Media", 15, true, false, "Segoe UI", QColor("#f2c14e"), 0.9, 0);
  }
}
