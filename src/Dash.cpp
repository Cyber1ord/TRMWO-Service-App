#include "Dash.h"
#include "Theme.h"
#include <QHelpEvent>
#include <QPainter>
#include <QPainterPath>
#include <QStyleOptionButton>
#include <QStylePainter>
#include <QToolTip>
#include <algorithm>

using namespace trmwo;

static QColor stateColour(TimerState st, bool running) {
  if (st == TimerState::Over) return theme::red;
  if (st == TimerState::Warn) return theme::amber;
  return running ? theme::green : QColor("#aab4c3");
}

// ---- the strip ----
static const int kBarTop = 4, kBarH = 26;

ServiceStrip::ServiceStrip(QWidget* parent) : QWidget(parent) {
  setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  setAccessibleName("The service so far");
}

void ServiceStrip::setPlan(const Plan& plan, int64_t wall, TimerState st, bool running) {
  plan_ = plan; wall_ = wall; st_ = st; running_ = running;
  update();
}

double ServiceStrip::x(int64_t v) const {
  const int64_t first = plan_.planned && plan_.plannedStart > 0 ? std::min(plan_.start, plan_.plannedStart) : plan_.start;
  const int64_t span = std::max<int64_t>(60000, std::max(plan_.end, plan_.plannedEnd) - first);
  return double(v - first) / double(span) * width();
}

void ServiceStrip::paintEvent(QPaintEvent*) {
  QPainter p(this);
  p.setRenderHint(QPainter::Antialiasing);
  const QFont small = theme::ui(12, QFont::Normal);
  if (plan_.rows.empty()) {
    p.setPen(theme::dim); p.setFont(theme::ui(14, QFont::Normal));
    p.drawText(rect(), Qt::AlignLeft | Qt::AlignVCenter, "No parts yet. Press Edit to add the order of service.");
    return;
  }
  const QColor on = stateColour(st_, running_);
  for (const auto& s : plan_.segs) {
    const double a = x(s.start), b = x(s.end);
    const QRectF r(a + 0.5, kBarTop + 0.5, std::max(2.0, b - a - 2), kBarH - 1);
    QPainterPath box; box.addRoundedRect(r, 2, 2);
    const bool now = s.kind == PlanSeg::Now, past = s.kind == PlanSeg::Past;
    if (past) p.fillPath(box, QColor("#2a3440"));
    if (now) {
      p.save(); p.setClipPath(box);
      const QColor fill = st_ == TimerState::Over ? QColor("#7d1c20") : st_ == TimerState::Warn ? QColor("#6b4d0c") : running_ ? QColor("#1a6b41") : QColor("#3a4552");
      p.fillRect(QRectF(r.left(), r.top(), std::max(0.0, x(wall_) - r.left()), r.height()), fill);
      p.restore();
    }
    if (!past) { p.setPen(QPen(now ? on : QColor("#4a5668"), 1)); p.setBrush(Qt::NoBrush); p.drawPath(box); }
  }
  // what runs past the planned end
  const double pe = x(plan_.plannedEnd), e = x(plan_.end);
  if (e - pe > 2) {
    p.save(); p.setClipRect(QRectF(pe, kBarTop, e - pe - 1.5, kBarH));
    p.setPen(QPen(QColor(231, 235, 241, 140), 1.5));
    for (double q = pe - kBarH; q < e; q += 6) p.drawLine(QPointF(q, kBarTop + kBarH), QPointF(q + kBarH, kBarTop));
    p.restore();
  }
  for (const auto& s : plan_.segs) {
    const double a = x(s.start), b = x(s.end);
    const QRectF r(a + 0.5, kBarTop + 0.5, std::max(2.0, b - a - 2), kBarH - 1);
    const bool now = s.kind == PlanSeg::Now, past = s.kind == PlanSeg::Past;
    // the name: whole, or its first word, or shortened. A narrow block stays empty (its name shows when the mouse rests on it)
    const QFont f = theme::ui(13, now ? QFont::DemiBold : QFont::Normal);
    const QFontMetrics fm(f);
    const QString name = QString::fromStdString(s.name), first = name.section(' ', 0, 0);
    const int room = int(r.width()) - 9;
    const QString txt = fm.horizontalAdvance(name) <= room ? name : fm.horizontalAdvance(first) <= room ? first : room >= 52 ? fm.elidedText(name, Qt::ElideRight, room) : QString();
    if (!txt.isEmpty() && r.left() + 6 + fm.horizontalAdvance(txt) > pe && e - pe > 2) p.fillRect(QRectF(r.left() + 3, r.top() + 4, fm.horizontalAdvance(txt) + 7, r.height() - 8), theme::bg);   // readable on the hatching
    if (!txt.isEmpty()) { p.setFont(f); p.setPen(past ? QColor("#b7c0cd") : theme::white); p.drawText(QRectF(r.left() + 6, r.top(), room + 2, r.height()), Qt::AlignLeft | Qt::AlignVCenter, txt); }
  }
  if (plan_.started) p.fillRect(QRectF(std::clamp(x(wall_) - 1, 0.0, width() - 2.0), 0, 2, kBarTop * 2 + kBarH), theme::white);
  // under the line: when it began and when it was to end
  p.setFont(small); p.setPen(theme::dim);
  const QFontMetrics fm(small);
  const int ty = kBarTop + kBarH + 3, th = height() - ty;
  const QString t = clock ? clock(plan_.start) : QString();
  const QString left = plan_.started ? "Started " + t : plan_.planned && plan_.plannedStart >= wall_ ? "Planned start " + t : QString("Not started yet");
  p.drawText(QRect(0, ty, width(), th), Qt::AlignLeft | Qt::AlignVCenter, left);
  const QString right = (plan_.started || plan_.planned) && clock ? "Planned end " + clock(plan_.plannedEnd) : QString();
  const double edge = std::min<double>(width() - 1, pe);
  if (!right.isEmpty() && edge - 8 - fm.horizontalAdvance(right) > fm.horizontalAdvance(left) + 16) {
    p.drawText(QRectF(0, ty, edge - 7, th), Qt::AlignRight | Qt::AlignVCenter, right);
    p.fillRect(QRectF(edge - 1, ty + 1, 1, th - 2), theme::dim);
  }
}

bool ServiceStrip::event(QEvent* e) {
  if (e->type() == QEvent::ToolTip) {
    auto* h = static_cast<QHelpEvent*>(e);
    for (const auto& s : plan_.segs) if (h->pos().x() >= x(s.start) && h->pos().x() < x(s.end) && clock) {
      QToolTip::showText(h->globalPos(), QString("%1, %2 to %3").arg(QString::fromStdString(s.name).toHtmlEscaped(), clock(s.start), clock(s.end)), this);
      return true;
    }
    QToolTip::hideText(); e->ignore();
    return true;
  }
  return QWidget::event(e);
}

// ---- the preacher's screen, small ----
StagePreview::StagePreview(const ServiceTimer* t, const Look* look, const StageVideo* video, QWidget* parent) : QWidget(parent), t_(t), look_(look), video_(video) {
  setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Expanding);
  setAccessibleName("What the preacher sees");
}

void StagePreview::setStageSize(QSize s) {
  if (!s.isValid() || s == stage_) return;
  stage_ = s;
  fit();
  update();
}

void StagePreview::fit() {
  const int h = std::max(180, (width() - 4) * stage_.height() / std::max(1, stage_.width()) + 4);
  if (maximumHeight() != h) setMaximumHeight(h);
}

QRect StagePreview::picture() const {
  const QSize s = stage_.scaled(size() - QSize(4, 4), Qt::KeepAspectRatio);
  return QRect(QPoint((width() - s.width()) / 2, (height() - s.height()) / 2), s);
}

void StagePreview::paintEvent(QPaintEvent*) {
  QPainter p(this);
  const QRect r = picture();
  p.fillRect(r, look_->bg);
  p.save();
  p.setClipRect(r);
  p.translate(r.topLeft());
  p.scale(r.width() / double(stage_.width()), r.height() / double(stage_.height()));   // the real picture at its real size, made small
  p.setOpacity(state_ == Live ? 1.0 : state_ == Hidden ? 0.62 : 0.28);
  paintStage(p, stage_, *t_, *look_, video_);
  p.restore();
  p.setPen(Qt::NoPen);
  const QColor edge = state_ == Live ? theme::green : state_ == Lost ? theme::red : theme::line2;
  p.fillRect(QRect(r.left() - 2, r.top() - 2, r.width() + 4, 2), edge);
  p.fillRect(QRect(r.left() - 2, r.bottom() + 1, r.width() + 4, 2), edge);
  p.fillRect(QRect(r.left() - 2, r.top(), 2, r.height()), edge);
  p.fillRect(QRect(r.right() + 1, r.top(), 2, r.height()), edge);
  if (state_ == Lost) {
    const QString s = "Comes back by itself with the cable";
    const QFont f = theme::ui(16, QFont::DemiBold);
    QRect b = QFontMetrics(f).boundingRect(s).adjusted(-16, -8, 16, 8);
    b.moveCenter(r.center());
    p.setRenderHint(QPainter::Antialiasing);
    p.setBrush(theme::fg); p.drawRoundedRect(b, 5, 5);
    p.setFont(f); p.setPen(theme::dark); p.drawText(b, Qt::AlignCenter, s);
  }
}

// ---- the order of service ----
QSize OrderDelegate::sizeHint(const QStyleOptionViewItem&, const QModelIndex& i) const {
  return {100, i.data(Kind).toInt() == PlanRow::Now ? 62 : 38};
}

void OrderDelegate::paint(QPainter* p, const QStyleOptionViewItem& o, const QModelIndex& i) const {
  p->save();
  p->setRenderHint(QPainter::Antialiasing);
  const int kind = i.data(Kind).toInt();
  const bool now = kind == PlanRow::Now, gone = kind == PlanRow::Done || kind == PlanRow::Skipped;
  const bool sel = o.state & QStyle::State_Selected;
  const QRectF r = QRectF(o.rect).adjusted(0.5, 1.5, -0.5, -1.5);
  QPainterPath box; box.addRoundedRect(r, 5, 5);
  if (now) {
    p->fillPath(box, i.data(Shade).value<QColor>());
    const double part = std::clamp(i.data(Done).toDouble(), 0.0, 1.0);
    p->save(); p->setClipPath(box);
    p->fillRect(QRectF(r.left(), r.bottom() - 3, r.width() * part, 3), i.data(Bar).value<QColor>());
    p->restore();
  } else if (o.state & QStyle::State_MouseOver) p->fillPath(box, QColor("#18202a"));
  if (sel) { p->setPen(QPen(theme::focus, now ? 2 : 1)); p->setBrush(Qt::NoBrush); p->drawPath(box); }

  const QColor side = now ? theme::white : gone ? theme::dim : theme::soft;
  const int x = int(r.left()) + 11, w = int(r.width()) - 22;
  const QRect line(x, now ? int(r.top()) + 8 : int(r.top()), w, now ? 22 : int(r.height()));
  const QFont tf = theme::num(16, QFont::DemiBold);
  const int timeW = std::max(44, QFontMetrics(tf).horizontalAdvance(i.data(Time).toString()) + 8);
  p->setPen(side); p->setFont(tf);
  p->drawText(line, Qt::AlignLeft | Qt::AlignVCenter, i.data(Time).toString());
  const QFont sf = theme::ui(13, QFont::Normal);
  const QString s = i.data(Side).toString();
  const int sw = QFontMetrics(sf).horizontalAdvance(s) + 2;
  p->setFont(sf); p->drawText(line, Qt::AlignRight | Qt::AlignVCenter, s);
  const QFont nf = theme::ui(now ? 15 : 14, now ? QFont::Bold : QFont::Medium);
  const QRect nr = line.adjusted(timeW + 6, 0, -sw - 8, 0);
  p->setFont(nf); p->setPen(gone ? theme::dim : theme::white);
  p->drawText(nr, Qt::AlignLeft | Qt::AlignVCenter, QFontMetrics(nf).elidedText(i.data(Qt::DisplayRole).toString(), Qt::ElideRight, nr.width()));
  if (now) {
    p->setFont(sf); p->setPen(theme::white);
    p->drawText(QRect(x + timeW + 6, line.bottom() + 1, w - timeW - 6, 20), Qt::AlignLeft | Qt::AlignVCenter, i.data(Sub).toString());
  }
  p->restore();
}

// ---- a button with its key on it ----
KeyButton::KeyButton(const QString& key, QWidget* parent) : QPushButton(parent), key_(key) {}

void KeyButton::setTexts(const QString& title, const QString& sub) {
  if (title == title_ && sub == sub_) return;
  title_ = title; sub_ = sub;
  setText(QString(sub.isEmpty() ? title : title + ": " + sub).replace("&", "&&"));   // for screen readers; the button draws its own text
  update();
}

QSize KeyButton::sizeHint() const {
  const int k = key_.isEmpty() ? 0 : QFontMetrics(theme::ui(12, QFont::Normal)).horizontalAdvance(key_) + 8;
  const int a = QFontMetrics(theme::ui(px_, QFont::Bold)).horizontalAdvance(title_), b = QFontMetrics(theme::ui(13, QFont::Normal)).horizontalAdvance(sub_);
  return {std::max(a, std::min(b, 190)) + k + 28, 52};
}
QSize KeyButton::minimumSizeHint() const { return {QFontMetrics(theme::ui(px_, QFont::Bold)).horizontalAdvance(title_) + 24, 52}; }

void KeyButton::paintEvent(QPaintEvent*) {
  QStylePainter p(this);
  QStyleOptionButton o;
  initStyleOption(&o);
  o.text.clear();
  p.drawControl(QStyle::CE_PushButton, o);
  const QColor ink = isEnabled() ? ink_ : QColor("#7d899a");
  QColor soft = ink; soft.setAlphaF(0.82f);
  const QFont tf = theme::ui(px_, px_ > 16 ? QFont::Bold : QFont::DemiBold), sf = theme::ui(13, QFont::Normal), kf = theme::ui(12, QFont::Medium);
  const int kw = key_.isEmpty() ? 0 : QFontMetrics(kf).horizontalAdvance(key_);
  const QRect r = rect().adjusted(12, 0, -12, 0);
  if (sub_.isEmpty()) {   // the title and its key, in the middle
    const int tw = QFontMetrics(tf).horizontalAdvance(title_), gap = kw ? 8 : 0;
    const bool keyFits = tw + gap + kw <= r.width() + 8;
    int x = r.center().x() - (tw + (keyFits ? gap + kw : 0)) / 2;
    p.setFont(tf); p.setPen(ink); p.drawText(QRect(x, 0, tw + 2, height()), Qt::AlignLeft | Qt::AlignVCenter, title_);
    if (kw && keyFits) { p.setFont(kf); p.setPen(soft); p.drawText(QRect(x + tw + gap, 1, kw + 2, height()), Qt::AlignLeft | Qt::AlignVCenter, key_); }
    return;
  }
  const int room = r.width() - (kw ? kw + 8 : 0);
  p.setFont(tf); p.setPen(ink); p.drawText(QRect(r.x(), height() / 2 - 19, room, 20), Qt::AlignLeft | Qt::AlignVCenter, title_);
  p.setFont(sf); p.setPen(soft); p.drawText(QRect(r.x(), height() / 2 + 1, room, 18), Qt::AlignLeft | Qt::AlignVCenter, QFontMetrics(sf).elidedText(sub_, Qt::ElideRight, room));
  if (kw) { p.setFont(kf); p.drawText(r, Qt::AlignRight | Qt::AlignVCenter, key_); }
}
