#include "StageWindow.h"
#include "Theme.h"
#include <QCloseEvent>
#include <QDateTime>
#include <QFont>
#include <QFontMetrics>
#include <QGuiApplication>
#include <QHash>
#include <QKeyEvent>
#include <QPainter>
#include <QScreen>
#include <QWindow>

using namespace trmwo;

// The biggest pixel size at which the text fits inside w x h.
static int fitSize(QFont f, const QString& s, int w, int h) {
  int lo = 6, hi = qMax(7, h), best = 6;
  while (lo <= hi) {
    const int mid = (lo + hi) / 2;
    f.setPixelSize(mid);
    const QFontMetrics fm(f);
    if (fm.horizontalAdvance(s) <= w && fm.height() <= h) { best = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  return best;
}

// Draws text as large as it fits in the rectangle: the size is worked out again for every picture, so it never leaves its box.
// A line that would sit on the enlarged numbers (avoid) is left out.
static void drawFit(QPainter& p, const QRect& r, const QString& s, const QColor& c, const QFont& face, Qt::Alignment al, const QRect& avoid = QRect()) {
  if (s.isEmpty() || r.width() < 4 || r.height() < 4) return;
  QFont f = face;
  f.setPixelSize(fitSize(f, s, r.width(), r.height()));
  const QFontMetrics fm(f);   // where the text really is
  QRect tr(0, 0, qMin(r.width(), fm.horizontalAdvance(s)), qMin(r.height(), fm.height()));
  tr.moveCenter(r.center());
  if (al & Qt::AlignLeft) tr.moveLeft(r.left()); else if (al & Qt::AlignRight) tr.moveRight(r.right());
  if (avoid.isValid() && tr.intersects(avoid)) return;
  p.setFont(f);
  p.setPen(c);
  p.drawText(r, int(al | Qt::AlignVCenter | Qt::TextSingleLine), s);
}

// ---- the big numbers ----
// Every digit sits in a cell as wide as the widest digit of the font, so the numbers never shift or change size when a second passes.
// They are fitted by the height of the digits themselves, not by the font's line height, so they really fill the room they have.
namespace {
struct NumFace {
  QFont f;                       // at 1000 pixels: everything else is worked out from it
  double digit = 0;              // the width of a cell
  double up = 0, down = 0;       // how far the digits reach above and below the base line
  QHash<QChar, double> adv;
  double glyph(QChar c) {
    auto it = adv.constFind(c);
    if (it != adv.constEnd()) return *it;
    return adv[c] = QFontMetricsF(f).horizontalAdvance(c);
  }
  double cell(QChar c) { return c.isDigit() ? digit : glyph(c); }
  double width(const QString& s) { double w = 0; for (QChar c : s) w += cell(c); return w; }
};
}  // namespace

static NumFace& numFace(const QString& family, bool bold) {
  static QHash<QString, NumFace> all;
  NumFace& n = all[family + (bold ? "|b" : "|n")];
  if (n.digit > 0) return n;
  n.f = family == QLatin1String(kNumberFont) ? theme::num(1000, bold ? QFont::Bold : QFont::DemiBold) : QFont(family);
  if (family != QLatin1String(kNumberFont)) n.f.setBold(bold);
  n.f.setPixelSize(1000);
  n.f.setHintingPreference(QFont::PreferNoHinting);
  n.f.setKerning(false);
  const QFontMetricsF m(n.f);
  for (char c = '0'; c <= '9'; ++c) n.digit = qMax(n.digit, m.horizontalAdvance(QLatin1Char(c)));
  const QRectF b = m.tightBoundingRect("0123456789");
  n.up = -b.top(); n.down = b.bottom();
  if (n.digit <= 0) n.digit = 600;
  if (n.up + n.down <= 0) { n.up = 700; n.down = 0; }
  return n;
}

// steady: digits in cells (anything that changes every second). A clock without seconds changes once a minute: there "11:28" is written closely, as usual.
// pct above 100 makes the numbers bigger than their box, up to cap (the edge of the screen). Below 100 they are smaller, in the middle of it.
static QRect drawNumber(QPainter& p, const QRect& r, const QString& s, const QColor& c, const QString& family, bool bold, int pct, const QRect& cap, bool steady = true) {
  if (s.isEmpty() || r.width() < 4 || r.height() < 4) return QRect();
  NumFace& n = numFace(family, bold);
  const double w = n.width(s) / 1000, h = (n.up + n.down) / 1000;
  if (w <= 0) return QRect();
  auto fit = [&](const QRect& box) { return qMin(box.width() / w, box.height() / h); };
  double px = fit(r) * qBound(20, pct, 300) / 100.0;
  if (pct > 100) px = qMax(fit(r), qMin(px, fit(cap)));
  QRectF box(0, 0, w * px, h * px);
  box.moveCenter(QRectF(r).center());
  if (pct > 100) {
    if (box.left() < cap.left()) box.moveLeft(cap.left());
    if (box.right() > cap.right()) box.moveRight(cap.right());
    if (box.top() < cap.top()) box.moveTop(cap.top());
    if (box.bottom() > cap.bottom()) box.moveBottom(cap.bottom());
  }
  QFont f = n.f;
  f.setPixelSize(qMax(6, int(px)));
  p.setFont(f);
  p.setPen(c);
  const double k = f.pixelSize() / 1000.0, base = box.top() + n.up * px / 1000;
  double wide = 0;
  for (QChar ch : s) wide += (steady ? n.cell(ch) : n.glyph(ch)) * k;
  double x = box.left() + (box.width() - wide) / 2;
  for (QChar ch : s) {
    const double cw = (steady ? n.cell(ch) : n.glyph(ch)) * k;
    p.drawText(QPointF(x + (cw - n.glyph(ch) * k) / 2, base), QString(ch));
    x += cw;
  }
  return box.toAlignedRect();
}

StageWindow::StageWindow(ServiceTimer* timer, const Look* look, const StageVideo* video, QWidget* parent) : QWidget(parent, Qt::Window | Qt::FramelessWindowHint), t_(timer), look_(look), video_(video) {
  setWindowTitle("Stage timer");
  setFocusPolicy(Qt::StrongFocus);
  setCursor(Qt::BlankCursor);   // no mouse arrow in front of the preacher
}

void StageWindow::showOnScreen(QScreen* screen, bool activate) {
  if (!screen) screen = QGuiApplication::primaryScreen();
  winId();
  if (windowHandle()) {
    windowHandle()->setScreen(screen);
    windowHandle()->setProperty("_q_showWithoutActivating", !activate);   // what Qt::WA_ShowWithoutActivating sets, but for this time only
  }
  if (isFullScreen()) showNormal();
  setGeometry(screen->geometry());   // a plain frameless window the size of that screen: lands on the chosen monitor even with mixed DPI
  show();
  setGeometry(screen->geometry());
  raise();
  if (activate) activateWindow();
}

void StageWindow::closeEvent(QCloseEvent* e) {
  emit closedByUser();
  QWidget::closeEvent(e);
}

void StageWindow::keyPressEvent(QKeyEvent* e) {
  if (e->isAutoRepeat()) return;   // a key held down counts once
  if (e->matches(QKeySequence::Undo)) { emit undoPressed(); return; }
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
  const bool light = (red ? look_->over : look_->bg).lightness() > 150;   // a light background was chosen: the small text and the message turn dark
  const QColor dim = light ? QColor("#3a4657") : red ? QColor("#ffe6e6") : QColor("#a9b9d0");
  // the smaller lines: in the program's own font with the program's own numbers, else in the font that was chosen
  const bool own = fam == QLatin1String(kNumberFont);
  auto face = [&](bool strong) { QFont f = own ? theme::ui(20, strong ? QFont::DemiBold : QFont::Normal) : QFont(fam); if (!own) f.setBold(strong); return f; };

  const QTime now = QTime::currentTime();
  const QString clock = QString::fromStdString(ServiceTimer::clockText(now.hour(), now.minute(), now.second(), t_->settings.clockFmt));
  const QString count = t_->current() ? QString::fromStdString(ServiceTimer::shown(t_->remainMs)) : QStringLiteral("--:--");
  const bool ticking = t_->settings.clockFmt.back() == 's';   // the clock shows seconds
  const int mx = int(W * 0.04);
  const auto mode = t_->settings.stageMode;

  // the big numbers (A+ may grow them into the room around them, never past the edge of the screen)
  const QRect cap(int(W * 0.01), int(H * 0.01), int(W * 0.98), int(H * 0.98));
  QRect bigR;
  if (mode == StageMode::Clock) {
    bigR = drawNumber(p, QRect(mx, int(H * 0.175), W - 2 * mx, int(H * 0.545)), clock, look_->normal, fam, bd, pct, cap, ticking);
  } else if (mode == StageMode::Both) {   // two lines: each grows only in its own half
    bigR = drawNumber(p, QRect(mx, int(H * 0.185), W - 2 * mx, int(H * 0.235)), clock, look_->normal, fam, bd, pct, QRect(cap.x(), cap.y(), cap.width(), int(H * 0.44)), ticking);
    bigR = bigR.united(drawNumber(p, QRect(mx, int(H * 0.485), W - 2 * mx, int(H * 0.235)), count, col, fam, bd, pct, QRect(cap.x(), int(H * 0.46), cap.width(), int(H * 0.53))));
  } else {
    bigR = drawNumber(p, QRect(mx, int(H * 0.175), W - 2 * mx, int(H * 0.545)), count, col, fam, bd, pct, cap);
  }
  const QRect avoid = bigR.isValid() ? bigR.adjusted(-6, -6, 6, 6) : QRect();   // the smaller lines give way to enlarged numbers

  // top line: the part's name (and the corner clock beside the countdown)
  const bool corner = mode == StageMode::Countdown && t_->settings.stageClock;
  QString name = QStringLiteral("No parts");
  if (const Section* c = t_->current()) name = QString::number(t_->idx + 1) + ". " + QString::fromStdString(c->name);
  if (t_->settings.stageName) drawFit(p, QRect(mx, int(H * 0.035), int(W * (corner ? 0.62 : 0.92)), int(H * 0.105)), name, dim, face(true), Qt::AlignLeft, avoid);
  if (corner) drawFit(p, QRect(int(W * 0.68), int(H * 0.035), int(W * 0.28), int(H * 0.105)), clock, dim, own ? theme::num(20) : face(true), Qt::AlignRight, avoid);

  // how much of the part is left, as a bar that empties
  if (t_->settings.stageBar && mode != StageMode::Clock && t_->current()) {
    const QRect bar(mx, int(H * 0.753), W - 2 * mx, qMax(2, int(H * 0.021)));
    if (!avoid.isValid() || !avoid.intersects(bar)) {
      const double part = t_->fullMs > 0 ? qBound(0.0, double(t_->remainMs) / double(t_->fullMs), 1.0) : 0.0;
      QColor track = look_->normal, fill = st == TimerState::Warn ? look_->warn : dim;
      track.setAlphaF(0.14f);
      p.fillRect(bar, red ? QColor(0, 0, 0, 85) : track);
      p.fillRect(QRect(bar.x(), bar.y(), int(bar.width() * part), bar.height()), fill);
    }
  }

  // what is next
  QString nx;
  if (!t_->current()) nx = QString();
  else if (const Section* n = t_->next()) nx = "Next: " + QString::fromStdString(n->name) + " (" + QString::number(n->mins) + " min)";
  else nx = QStringLiteral("Last part");
  drawFit(p, QRect(mx, int(H * 0.784), W - 2 * mx, int(H * 0.07)), nx, dim, face(false), Qt::AlignHCenter, avoid);

  // the message for the preacher: white, so that it never looks like the amber of "time is short"
  const QString msg = QString::fromStdString(t_->settings.message).trimmed();
  if (!msg.isEmpty()) {
    const QRect bar(mx, int(H * 0.866), W - 2 * mx, int(H * 0.106));
    p.fillRect(bar, light ? QColor("#0c1015") : QColor("#ffffff"));
    QFont f = own ? theme::ui(20, QFont::Bold) : face(true);
    drawFit(p, bar.adjusted(int(H * 0.02), int(H * 0.010), -int(H * 0.02), -int(H * 0.010)), msg, light ? QColor("#ffffff") : QColor("#0c1015"), f, Qt::AlignHCenter);
  }
}
