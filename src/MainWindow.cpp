// What the control window does. How it is built is in MainWindowUi.cpp.
#include "MainWindow.h"
#include "ControlServer.h"
#include "Dash.h"
#include "KeepAwake.h"
#include "NdiIn.h"
#include "NdiOut.h"
#include "ScreenCard.h"
#include "StageWindow.h"
#include "Theme.h"
#include <QAbstractSpinBox>
#include <QApplication>
#include <QCheckBox>
#include <QCloseEvent>
#include <QColorDialog>
#include <QComboBox>
#include <QCoreApplication>
#include <QDateTime>
#include <QDialog>
#include <QDir>
#include <QFile>
#include <QFontComboBox>
#include <QFrame>
#include <QHBoxLayout>
#include <QHostAddress>
#include <QImage>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeyEvent>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMessageBox>
#include <QNetworkInterface>
#include <QPainter>
#include <QPlainTextEdit>
#include <QPushButton>
#include <QSaveFile>
#include <QScreen>
#include <QSpinBox>
#include <QStackedWidget>
#include <QStandardPaths>
#include <QStyle>
#include <QTabWidget>
#include <QTextEdit>
#include <QTime>
#include <QTimeEdit>
#include <QTimer>
#include <algorithm>
#include <cstdlib>
#include <utility>

using namespace trmwo;

static constexpr qint64 kFreshAfter = 6 * 3600 * 1000LL;   // not used for 6 hours: the next service starts fresh

MainWindow::MainWindow() {
  setWindowTitle("Revival Studio Timer");
  setStyleSheet(theme::sheet());
  clock_.start();
  clockBase_ = wall() - now();
  buildUi();
  {   // the first time: as large as is comfortable. Afterwards it opens as it was left (loadState)
    const QScreen* s = QGuiApplication::primaryScreen();
    const QRect a = s ? s->availableGeometry() : QRect(0, 0, 1280, 720);
    resize(std::min(1440, a.width() - 40), std::min(860, a.height() - 60));
    move(a.x() + (a.width() - width()) / 2, a.y() + std::max(0, (a.height() - height()) / 2 - 14));
    if (a.width() < 1500) setWindowState(Qt::WindowMaximized);
  }
  loadState();
  building_ = false;
  rebuildScreenButtons();
  server_ = new ControlServer([this](const QString& m, const QString& p, const QJsonObject& b, int& st) { return handleApi(m, p, b, st); }, this);
  applyLink();
  ndi_ = new NdiOut;
  ndiIn_ = new NdiIn;
  vidTick_ = new QTimer(this);
  vidTick_->setInterval(1000);
  connect(vidTick_, &QTimer::timeout, this, &MainWindow::refreshSources);
  applyVideo();
  ndiTick_ = new QTimer(this);
  ndiTick_->setInterval(250);   // a new picture 4 times a second; the sender thread repeats it at 15 a second
  connect(ndiTick_, &QTimer::timeout, this, [this] {
    if (!ndi_ || !ndi_->on()) return;
    QImage img(1280, 720, QImage::Format_ARGB32);
    QPainter p(&img);
    paintStage(p, img.size(), timer_, look_, nullptr);   // the timer only: no video, so RS never gets its own program back
    p.end();
    ndi_->send(img);
  });
  applyNdi();
  // a screen can come back in steps (first the screen, then its real size), so look again a moment later
  auto screens = [this] { onScreensChanged(); QTimer::singleShot(700, this, &MainWindow::onScreensChanged); };
  connect(qApp, &QGuiApplication::screenAdded, this, screens);
  connect(qApp, &QGuiApplication::screenRemoved, this, screens);
  connect(qApp, &QGuiApplication::primaryScreenChanged, this, screens);
  qApp->installEventFilter(this);   // the keys: see eventFilter
  connect(qApp, &QCoreApplication::aboutToQuit, this, [this] { saveState(); closing_ = true; });   // Windows is shutting down: it says so here first, and then it closes the windows
  tick_ = new QTimer(this);
  tick_->setInterval(100);
  connect(tick_, &QTimer::timeout, this, &MainWindow::onTick);
  tick_->start();
  setFocusPolicy(Qt::StrongFocus);
  setFocus();   // no button is chosen when the program opens
  refresh();
}

MainWindow::~MainWindow() {
  qApp->removeEventFilter(this);
  keepawake::set(false);
  if (stage_) { stage_->disconnect(this); delete stage_; }
  delete ndi_;
  delete ndiIn_;
}

int64_t MainWindow::now() const { return clock_.elapsed(); }
int64_t MainWindow::wall() { return QDateTime::currentMSecsSinceEpoch(); }
void MainWindow::touched() { activeAt_ = wall(); }

QString MainWindow::tod(int64_t w) const {
  const QTime t = QDateTime::fromMSecsSinceEpoch(w).time();
  const bool h24 = timer_.settings.clockFmt.rfind("24", 0) == 0;
  return QString::fromStdString(ServiceTimer::clockText(t.hour(), t.minute(), t.second(), h24 ? "24" : "12"));
}

int64_t MainWindow::plannedStart() const {
  if (planMin_ < 0) return 0;
  const int64_t at = plannedWall(planMin_, QDate::currentDate().startOfDay().toMSecsSinceEpoch(), wall(), log_.startedAt());
  // a plan that is hours away from the real start belongs to another service (the morning's plan in the evening)
  if (log_.startedAt() > 0 && std::llabs(at - log_.startedAt()) > 3 * 3600000LL) return 0;
  return at;
}

// ---- actions ----
void MainWindow::onStartPause() { timer_.play(now()); touched(); log_.follow(timer_, wall()); saveState(); refresh(); }

static void selectAfter(QListWidget* list, const ServiceTimer& t) {   // after a jump the part to come is chosen, ready for "Go to"
  const int n = (int)t.sections.size();
  if (n) list->setCurrentRow(std::min(t.idx + 1, n - 1));
}

void MainWindow::onNext() { if (timer_.next(now())) { touched(); log_.follow(timer_, wall()); saveState(); refresh(); selectAfter(list_, timer_); } }
void MainWindow::onPrev() { if (timer_.prev(now())) { touched(); log_.follow(timer_, wall()); saveState(); refresh(); selectAfter(list_, timer_); } }
void MainWindow::onRestart() { timer_.restart(now()); touched(); log_.follow(timer_, wall()); saveState(); refresh(); }

void MainWindow::onGo() {
  if (timer_.jump(list_->currentRow(), false, now())) { touched(); log_.follow(timer_, wall()); saveState(); refresh(); selectAfter(list_, timer_); }
}

void MainWindow::onNewService() {
  if (timer_.sections.empty()) return;
  undoLog_ = log_;
  undoMessage_ = timer_.settings.message;
  timer_.newService(now());
  log_.clear();
  timer_.settings.message.clear();
  touched(); saveState(); refresh(); selectAfter(list_, timer_);
}

void MainWindow::onUndo() {
  if (!timer_.undoShown(now())) return;
  const UndoKind kind = timer_.undo.kind;
  if (!timer_.undoLast(now())) { refresh(); return; }
  if (kind == UndoKind::NewService) { log_ = undoLog_; timer_.settings.message = undoMessage_; }
  touched(); log_.follow(timer_, wall()); saveState(); refresh(); selectAfter(list_, timer_);
}

void MainWindow::onAdjust(int64_t ms) {
  if (ms == 0) return;
  timer_.adjust(ms);
  touched(); saveState(); refresh();
}

void MainWindow::onSetHms() {
  if (!timer_.setHms(hrSet_->value(), mnSet_->value(), scSet_->value(), now())) {
    for (auto* b : {hrSet_, mnSet_, scSet_}) b->setStyleSheet("border:1px solid #e5484d;");
    QTimer::singleShot(1500, this, [this] { for (auto* b : {hrSet_, mnSet_, scSet_}) b->setStyleSheet(""); });
    return;
  }
  touched(); saveState(); refresh();
}

void MainWindow::onSetEndsAt() {
  int h = eHr_->value();
  if (eAp_->currentIndex() == 0) h = h % 12;             // 12 AM is 0
  else if (eAp_->currentIndex() == 1) h = h % 12 + 12;   // 12 PM is 12
  const QTime t = QTime::currentTime();
  const int64_t todayMs = ((int64_t)t.hour() * 3600 + t.minute() * 60 + t.second()) * 1000 + t.msec();
  if (!timer_.setEndsAt(h, eMn_->value(), eSc_->value(), todayMs, now())) return;
  touched(); saveState(); refresh();
}

void MainWindow::sendMessage(const QString& text) {   // only here does a message reach the stage
  timer_.settings.message = text.toStdString();
  if (!text.isEmpty()) draft_->clear();
  setFocus();   // out of the text box, so that Space starts and pauses again
  touched(); saveState(); refresh();
}

// ---- the order of service ----
void MainWindow::setEditing(bool on) {
  if (!on) { onRenamePart(); editMins_->interpretText(); }
  editBtn_->setText(on ? "Done" : "Edit");
  editBox_->setVisible(on);
  goBtn_->setVisible(!on);
  if (on) fillEdit();
}

void MainWindow::fillEdit() {
  const int r = list_->currentRow(), n = (int)timer_.sections.size();
  const bool ok = r >= 0 && r < n;
  const QString id = ok ? QString::fromStdString(timer_.sections[r].id) : QString();
  if (ok && id == editId_ && (editName_->hasFocus() || editMins_->hasFocus())) return;   // someone is typing in these boxes
  editId_ = id;
  QSignalBlocker a(editName_), b(editMins_);
  const QString name = ok ? QString::fromStdString(timer_.sections[r].name) : QString();
  if (editName_->text() != name) editName_->setText(name);
  editMins_->setValue(ok ? timer_.sections[r].mins : 1);
  for (QWidget* w : std::initializer_list<QWidget*>{editName_, editMins_, removeBtn_}) w->setEnabled(ok);
  upBtn_->setEnabled(ok && r > 0);
  downBtn_->setEnabled(ok && r < n - 1);
}

void MainWindow::onSelectPart() {
  if (building_) return;
  fillEdit();
  refreshChoices();
}

static int partAt(const ServiceTimer& t, const QString& id) {
  for (int i = 0; i < (int)t.sections.size(); ++i) if (QString::fromStdString(t.sections[i].id) == id) return i;
  return -1;
}

void MainWindow::onRenamePart() {   // when Enter is pressed or the box is left, never letter by letter: the name is on the stage screen
  const int i = partAt(timer_, editId_);
  const QString name = editName_->text().trimmed();
  if (building_ || i < 0 || name.isEmpty() || name.toStdString() == timer_.sections[i].name) return;
  timer_.sections[i].name = name.toStdString();
  touched(); log_.follow(timer_, wall()); saveState(); refresh();
}

void MainWindow::onPartMinutes(int m) {
  const int i = partAt(timer_, editId_);
  if (building_ || i < 0) return;
  auto& s = timer_.sections[i];
  const int64_t old = (int64_t)s.mins * 60000, full = (int64_t)m * 60000;
  s.mins = m;
  timer_.kept.erase(s.id);   // the new length wins over the time the part had
  if (i == timer_.idx && !timer_.running && timer_.remainMs == old) timer_.remainMs = timer_.fullMs = full;   // not started yet: use the new length
  touched(); saveState(); refresh();
}

void MainWindow::onAddPart() {
  const QString n = newName_->text().trimmed();
  if (n.isEmpty()) { newName_->setFocus(); return; }
  timer_.sections.push_back({ServiceTimer::addId(), n.toStdString(), newMins_->value()});
  newName_->clear();
  if (timer_.sections.size() == 1) timer_.go(0, false, now());
  touched(); saveState(); refresh();
  list_->setCurrentRow((int)timer_.sections.size() - 1);
}

void MainWindow::onRemovePart() {
  const int r = list_->currentRow();
  if (r < 0 || r >= (int)timer_.sections.size()) return;
  const std::string id = timer_.sections[r].id;
  timer_.sections.erase(timer_.sections.begin() + r);
  timer_.kept.erase(id);
  if (timer_.undo.was.id == id) timer_.undo.on = false;
  if (timer_.sections.empty()) { timer_.idx = 0; timer_.remainMs = timer_.fullMs = 0; timer_.running = false; timer_.undo.on = false; }
  else if (r < timer_.idx) timer_.idx--;
  else if (r == timer_.idx) {   // the part that was on: the one that takes its place waits for Start
    timer_.idx = -1;            // so that go() keeps nothing for the part that is gone
    timer_.go(std::min(r, (int)timer_.sections.size() - 1), false, now());
    timer_.undo.on = false;
  }
  touched(); log_.follow(timer_, wall()); saveState(); refresh();
  list_->setCurrentRow(std::min(r, (int)timer_.sections.size() - 1));
}

void MainWindow::onMovePart(int dir) {
  onRenamePart();
  const int r = list_->currentRow(), to = r + dir;
  if (r < 0 || to < 0 || to >= (int)timer_.sections.size()) return;
  std::swap(timer_.sections[r], timer_.sections[to]);
  if (timer_.idx == r) timer_.idx = to;
  else if (timer_.idx == to) timer_.idx = r;
  touched(); saveState(); refresh();
  list_->setCurrentRow(to);
}

void MainWindow::onPlanEdited() {
  planTime_->setEnabled(planOn_->isChecked());
  if (building_) return;
  planMin_ = planOn_->isChecked() ? planTime_->time().hour() * 60 + planTime_->time().minute() : -1;
  saveState(); refresh();
}

void MainWindow::onQuickEdited() {
  for (int i = 0; i < 4; ++i) { const QString t = quickEdit_[i]->text().trimmed(); if (!t.isEmpty()) quick_[i] = t; }
  saveState(); refreshChoices();
}

// ---- settings ----
void MainWindow::showSettings(int tab) {
  tabs_->setCurrentIndex(tab);
  dlg_->show();
  dlg_->raise();
  dlg_->activateWindow();
}

void MainWindow::onSettingsChanged() {
  if (building_) return;
  auto& s = timer_.settings;
  s.warnMin = warn_->value();
  s.autoNext = auto_->isChecked();
  s.stageClock = corner_->isChecked();
  s.stageBar = bar_->isChecked();
  s.stageMode = mode_->currentIndex() == 1 ? StageMode::Clock : mode_->currentIndex() == 2 ? StageMode::Both : StageMode::Countdown;
  s.clockFmt = fmt_->currentData().toString().toStdString();
  planTime_->setDisplayFormat(s.clockFmt.rfind("24", 0) == 0 ? "HH:mm" : "h:mm AP");
  saveState(); refresh();
}

void MainWindow::onLookChanged() {
  if (building_) return;
  look_.sizePct = size_->value();
  look_.bold = bold_->isChecked();
  look_.flash = flash_->isChecked();
  saveState(); refresh();
}

void MainWindow::paintSwatch(QPushButton* b, const QColor& c) {
  b->setText(c.name().toUpper());
  b->setStyleSheet(QString("background:%1;color:%2;border:1px solid #8c96a6;").arg(c.name(), c.lightness() > 140 ? "#000" : "#fff"));
}

void MainWindow::pickColour(QPushButton* b, QColor Look::*field) {
  const QColor c = QColorDialog::getColor(look_.*field, dlg_, "Choose a colour");
  if (!c.isValid()) return;
  look_.*field = c;
  paintSwatch(b, c);
  onLookChanged();
}

// ---- the stage screen ----
static QString nameOf(const QScreen* s) { return s->name().isEmpty() ? QStringLiteral("?") : s->name(); }
static QString modelOf(const QScreen* s) {   // empty when the screen does not say what it is
  const QString m = s->manufacturer() + "|" + s->model() + "|" + s->serialNumber();
  return m.size() > 2 ? m : QString();
}
static ScreenId idOf(const QScreen* s) { return {nameOf(s).toStdString(), modelOf(s).toStdString()}; }

MainWindow::StageState MainWindow::stageState() const { return !stageOn_ ? StageHidden : wantedScreen() >= 0 ? StageLive : StageLost; }

int MainWindow::wantedScreen() const {
  const auto all = QGuiApplication::screens();
  if (want_ && all.contains(want_)) return int(all.indexOf(want_));
  std::vector<ScreenId> ids;
  for (const QScreen* s : all) ids.push_back(idOf(s));
  return findScreen(ids, {wantName_.toStdString(), wantModel_.toStdString()}, beside_);
}

int MainWindow::offeredScreen() const {
  const int w = wantedScreen();
  if (w >= 0) return w;
  const auto all = QGuiApplication::screens();
  int like = -1, second = -1;
  for (int i = 0; i < all.size(); ++i) {   // only a proposal: nothing goes to that screen before Show is pressed
    if (nameOf(all[i]) == wantName_) return i;
    if (like < 0 && !wantModel_.isEmpty() && modelOf(all[i]) == wantModel_) like = i;
    if (second < 0 && all[i] != QGuiApplication::primaryScreen()) second = i;   // the second screen is usually the stage monitor
  }
  return like >= 0 ? like : second >= 0 ? second : all.isEmpty() ? -1 : 0;
}

int MainWindow::screenNo(const QScreen* s) {
  const QString key = nameOf(s) + "|" + modelOf(s);
  int at = numbers_.indexOf(key);
  if (at < 0) {   // seen for the first time, or back under another name: then its make and number decide
    const auto all = QGuiApplication::screens();
    auto connected = [&](const QString& k) { return std::any_of(all.begin(), all.end(), [&](const QScreen* o) { return nameOf(o) + "|" + modelOf(o) == k; }); };
    const QString model = modelOf(s);
    if (!model.isEmpty()) for (int i = 0; i < numbers_.size() && at < 0; ++i) if (numbers_[i].endsWith("|" + model) && !connected(numbers_[i])) at = i;
    if (at < 0) { numbers_ << key; at = numbers_.size() - 1; } else numbers_[at] = key;
  }
  return at + 1;
}

void MainWindow::chooseScreen(int i) {
  const auto all = QGuiApplication::screens();
  if (i < 0 || i >= all.size()) return;
  const QString model = modelOf(all[i]);
  if (!model.isEmpty() || nameOf(all[i]) != wantName_) wantModel_ = model;   // the same screen that does not say what it is this time: what it said before stays
  want_ = all[i];
  wantName_ = nameOf(all[i]);
  wantNo_ = screenNo(all[i]);
  beside_.clear();
  for (const QScreen* s : all) if (s != all[i]) beside_.push_back(idOf(s));
}

void MainWindow::rebuildScreenButtons() {
  for (auto* b : scrBtns_ + otherBtns_) b->deleteLater();
  scrBtns_.clear();
  otherBtns_.clear();
  const auto all = QGuiApplication::screens();
  const int size = all.size() > 4 ? 30 : 36;
  auto pick = [this](int i) { chooseScreen(i); saveState(); if (stageOn_) placeStage(true); rebuildScreenButtons(); refresh(); };
  QList<int> order;   // the buttons stand in the order of their numbers
  for (int i = 0; i < all.size(); ++i) { screenNo(all[i]); order << i; }
  std::sort(order.begin(), order.end(), [&](int a, int b) { return screenNo(all[a]) < screenNo(all[b]); });
  for (int i : order) {
    const int no = screenNo(all[i]);
    QString what = (all[i]->manufacturer() + " " + all[i]->model()).trimmed();
    if (what.isEmpty()) what = nameOf(all[i]);
    const QString tip = QString("Screen %1: %2, %3 x %4%5").arg(no).arg(what).arg(all[i]->geometry().width()).arg(all[i]->geometry().height()).arg(all[i] == QGuiApplication::primaryScreen() ? " (the main screen of this computer)" : "");
    for (auto* row : {scrRow_, otherRow_}) {
      auto* b = new QPushButton(QString::number(no));
      b->setObjectName("tight");
      b->setFixedWidth(size);
      b->setAutoDefault(false);
      b->setToolTip(tip);
      b->setAccessibleName(tip);
      if (row == scrRow_) { b->setCheckable(true); b->setChecked(i == offeredScreen()); scrBtns_ << b; } else otherBtns_ << b;
      row->addWidget(b);
      connect(b, &QPushButton::clicked, this, [pick, i] { pick(i); }, Qt::QueuedConnection);   // queued: the button itself is replaced
    }
  }
}

void MainWindow::placeStage(bool byHand) {   // puts the stage window where it should be, or takes it away while its screen is unplugged
  const int i = wantedScreen();
  if (!stageOn_ || i < 0) { if (stage_) stage_->hide(); return; }
  QScreen* target = QGuiApplication::screens().at(i);
  if (!stage_) {
    stage_ = new StageWindow(&timer_, &look_, &video_);
    connect(stage_, &StageWindow::togglePlay, this, &MainWindow::onStartPause);
    connect(stage_, &StageWindow::nextSection, this, &MainWindow::onNext);
    connect(stage_, &StageWindow::prevSection, this, &MainWindow::onPrev);
    connect(stage_, &StageWindow::undoPressed, this, &MainWindow::onUndo);
    connect(stage_, &StageWindow::closedByUser, this, [this] { stageOn_ = false; refresh(); });
  }
  const bool keys = byHand || QGuiApplication::applicationState() == Qt::ApplicationActive;   // when it comes back by itself while another program is in use, the keyboard stays there
  if (!stage_->isVisible() || stage_->geometry() != target->geometry()) stage_->showOnScreen(target, keys);
  if (keys && target != screen()) activateWindow();   // the keyboard stays with the control window
}

void MainWindow::onScreensChanged() {
  if (closing_) return;
  const int i = wantedScreen();
  if (i >= 0) chooseScreen(i);   // it is there: remember it as it is now, and what stands beside it
  rebuildScreenButtons();
  placeStage();
  refresh();
}

void MainWindow::onToggleStage() {
  if (stageOn_) stageOn_ = false;
  else { chooseScreen(offeredScreen()); stageOn_ = true; }
  placeStage(true);
  saveState(); rebuildScreenButtons(); refresh();
}

void MainWindow::onIdentify() {
  const auto screens = QGuiApplication::screens();
  for (int i = 0; i < screens.size(); ++i) {
    auto* l = new QLabel(QString::number(screenNo(screens[i])), nullptr, Qt::Window | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint | Qt::Tool);
    l->setAttribute(Qt::WA_DeleteOnClose);
    l->setAttribute(Qt::WA_ShowWithoutActivating);
    l->setAlignment(Qt::AlignCenter);
    l->setFont(theme::num(240, QFont::Bold));
    l->setStyleSheet("background:#0a1428;color:#f2b134;border:6px solid #f2b134;");
    const QRect g = screens[i]->geometry();
    l->setGeometry(g.x() + g.width() / 2 - 160, g.y() + g.height() / 2 - 160, 320, 320);
    l->show();
    QTimer::singleShot(3000, l, &QLabel::close);
  }
}

// ---- showing it ----
void MainWindow::onTick() {
  const int64_t set = wall() - now() - clockBase_;   // the PC's clock was set, for example by the network: what is written down moves along
  if (std::llabs(set) > 2000) { clockBase_ += set; log_.shift(set); undoLog_.shift(set); activeAt_ += set; lastSave_ += set; heardAt_ += set; }
  const int before = timer_.idx;
  timer_.tick(now());
  if (timer_.idx != before) { log_.follow(timer_, wall()); refresh(); selectAfter(list_, timer_); }   // the next part started by itself
  if (timer_.running) { log_.follow(timer_, wall()); touched(); }
  if (video_.mode > 0 && ndiIn_) { video_.img = ndiIn_->frame(); preview_->update(); if (stage_) stage_->update(); }
  refresh(false);
  const bool awake = stageState() == StageLive || timer_.running;
  if (awake != awake_) { awake_ = awake; keepawake::set(awake); }
  if (timer_.running && wall() - lastSave_ > 5000) saveState();   // so a restart can pick a running timer up again
}

static QString span(int min) {   // 6 min, 1 h 12 min
  const int m = std::abs(min);
  return m < 60 ? QString("%1 min").arg(m) : m % 60 ? QString("%1 h %2 min").arg(m / 60).arg(m % 60) : QString("%1 h").arg(m / 60);
}
static void put(QLabel* l, const QString& t) { if (l->text() != t) l->setText(t); }

void MainWindow::refresh(bool force) {
  const auto st = timer_.state();
  const bool over = st == TimerState::Over;
  // nothing is redrawn while nothing shows differently: a second, a part, a flash, a message
  const QString sig = QString("%1|%2|%3|%4|%5|%6").arg(timer_.remainMs / 1000).arg(timer_.idx).arg((int)st + 10 * timer_.running).arg(QTime::currentTime().second())
                          .arg(flashRed(look_, over)).arg(timer_.undoOffered(now()));
  if (!force && sig == sig_) return;
  sig_ = sig;

  const int64_t w = wall();
  const Plan p = makePlan(timer_, log_, plannedStart(), w, now());
  strip_->setPlan(p, w, st, timer_.running);
  put(endBig_, p.rows.empty() ? QString() : "Ends about " + tod(p.end));
  QString small;
  if (p.rows.empty()) small = QString();
  else if (!p.started && !p.planned) small = "If it starts now";
  else if (p.lateMin == 0) small = "As planned";
  else small = span(p.lateMin) + (p.lateMin > 0 ? " later than planned" : " earlier than planned");
  put(endSmall_, small);
  refreshList(p);

  const Section* c = timer_.current();
  const Section* n = timer_.next();
  const QString part = QString("art %1 of %2").arg(timer_.idx + 1).arg(timer_.sections.size()), name = c ? QString::fromStdString(c->name) : QString();
  const bool fits = QFontMetrics(theme::ui(13, QFont::Bold)).horizontalAdvance(name + ", p" + part) <= infoLeft_->width();   // a long name leaves only "Part 7 of 7": it stands in the picture and in the list
  put(infoLeft_, !c ? QString("No parts yet") : fits ? QString("<b>%1</b>, p%2").arg(name.toHtmlEscaped(), part) : "P" + part);
  const QString left = QString::fromStdString(ServiceTimer::fmt(timer_.remainMs));
  put(infoMid_, !c ? QString() : over ? "Over by " + left.mid(1) : left + " of " + QString::fromStdString(ServiceTimer::fmt(timer_.fullMs)) + " left");
  const QString midCss = QString("color:%1;").arg(over ? "#ff8f92" : st == TimerState::Warn ? "#f2b134" : "#ffffff");
  if (infoMid_->styleSheet() != midCss) infoMid_->setStyleSheet(midCss);
  put(infoRight_, !c ? QString() : over ? "Should have ended " + tod(w + timer_.remainMs) : "Ends " + tod(p.rows[timer_.idx].end));

  const bool untouched = c && timer_.remainMs == (int64_t)c->mins * 60000;
  startBtn_->setTexts(timer_.running ? "Pause" : untouched || !c ? "Start" : "Resume");
  const QString kind = timer_.running ? "pause" : "go";
  if (startBtn_->objectName() != kind) {
    startBtn_->setObjectName(kind);
    startBtn_->setInk(timer_.running ? theme::dark : QColor("#04160b"));
    startBtn_->style()->unpolish(startBtn_);
    startBtn_->style()->polish(startBtn_);
  }
  for (QWidget* b : needPart_) b->setEnabled(c);
  prevBtn_->setEnabled(c && timer_.idx > 0);
  nextBtn_->setEnabled(n);
  nextBtn_->setTexts(n || !c ? "Next" : "Last part", n ? QString::fromStdString(n->name) : c ? QString("Nothing after this one") : QString());

  // one step back
  const bool undo = timer_.undoOffered(now());
  if (undo) {
    const auto& u = timer_.undo;
    const int at = partAt(timer_, QString::fromStdString(u.was.id));
    const QString whose = at >= 0 ? QString::fromStdString(timer_.sections[at].name) : QString(), had = QString::fromStdString(ServiceTimer::fmt(u.was.remainMs));
    const bool ranOut = u.was.remainMs < 0;
    QString t;
    if (u.kind == UndoKind::Jump) t = ranOut ? whose + " had run out of time." : whose + " still had " + had + " to go.";
    else if (u.kind == UndoKind::Restart) t = whose + " is back at its full time. " + (ranOut ? QString("It had run out of time.") : "It had " + had + " to go.");
    else if (u.kind == UndoKind::Time) t = ranOut ? QString("A new time was set. The time was up.") : "A new time was set. It was " + had + ".";
    else t = "New service: every part has its full time again.";
    put(undoText_, t);
    const QString b = u.kind == UndoKind::Jump ? "Go back" : "Undo";
    if (undoBtn_->text() != b) undoBtn_->setText(b);
  }
  undoBar_->setVisible(undo);

  refreshChoices();
  refreshStatus();
  preview_->update();
  if (stage_ && stage_->isVisible()) stage_->update();
}

void MainWindow::refreshList(const Plan& p) {
  const int n = (int)timer_.sections.size();
  QString ids;
  for (const auto& s : timer_.sections) ids += QString::fromStdString(s.id) + "|";
  const auto st = timer_.state();
  const QColor shade = st == TimerState::Over ? QColor("#6d171b") : st == TimerState::Warn ? QColor("#5a410a") : timer_.running ? QColor("#175c38") : QColor("#2a3440");
  const QColor bar = st == TimerState::Over ? theme::red : st == TimerState::Warn ? theme::amber : timer_.running ? theme::green : QColor("#aab4c3");
  const bool h24 = timer_.settings.clockFmt.rfind("24", 0) == 0;
  const QString sig = ids + QString::number(timer_.idx);
  const bool other = sig != listSig_;
  if (other) {   // parts were added, moved or removed, or another part is on
    listSig_ = sig;
    QSignalBlocker b(list_);
    const int keep = list_->currentRow();
    while (list_->count() < n) list_->addItem(new QListWidgetItem);
    while (list_->count() > n) delete list_->takeItem(list_->count() - 1);
    if (n) list_->setCurrentRow(std::clamp(keep < 0 ? std::min(timer_.idx + 1, n - 1) : keep, 0, n - 1));
  }
  int total = 0;
  for (int i = 0; i < n; ++i) {
    const auto& s = timer_.sections[i];
    const auto& r = p.rows[i];
    total += s.mins;
    QString side = QString("%1 min").arg(s.mins), sub;
    if (r.kind == PlanRow::Skipped) side = "skipped";
    else if (r.kind == PlanRow::Done) {
      const int64_t d = r.spentMs - (int64_t)s.mins * 60000;
      const int m = (int)((d >= 0 ? d + 30000 : d - 30000) / 60000);
      side = m == 0 ? QString("on time") : span(m) + (m > 0 ? " over" : " under");
    } else if (r.kind == PlanRow::Now) {
      const QString left = QString::fromStdString(ServiceTimer::fmt(timer_.remainMs));
      sub = st == TimerState::Over ? "Over by " + left.mid(1) : left + (timer_.running ? " left" : timer_.remainMs == (int64_t)s.mins * 60000 ? ", not started" : " left, paused");
    } else {
      Left l;   // a part that was left a moment ago carries on with the time it had
      if (timer_.left(s.id, now(), l)) side = QString::fromStdString(ServiceTimer::shown(l.remainMs)) + (l.remainMs < 0 ? "" : " left");
    }
    QString time = r.kind == PlanRow::Skipped ? QString() : tod(r.start);
    if (!h24) time = time.section(' ', 0, 0);   // 9:06, without AM or PM: the clock at the top has it
    QListWidgetItem* it = list_->item(i);
    it->setText(QString::fromStdString(s.name));
    it->setData(OrderDelegate::Id, QString::fromStdString(s.id));
    it->setData(OrderDelegate::Time, time);
    it->setData(OrderDelegate::Side, side);
    it->setData(OrderDelegate::Kind, (int)r.kind);
    it->setData(OrderDelegate::Sub, sub);
    it->setData(OrderDelegate::Done, r.kind == PlanRow::Now && timer_.fullMs > 0 ? 1.0 - double(timer_.remainMs) / double(timer_.fullMs) : 0.0);
    it->setData(OrderDelegate::Shade, shade);
    it->setData(OrderDelegate::Bar, bar);
    it->setData(Qt::AccessibleDescriptionRole, QString("%1, %2 %3").arg(time, side, sub).trimmed());
  }
  if (other) {
    list_->doItemsLayout();   // the line of the part that is on is taller
    if (n && timer_.idx < n) list_->scrollToItem(list_->item(timer_.idx));
    fillEdit();
  }
  put(total_, n ? QString("%1 part%2, %3 in all").arg(n).arg(n == 1 ? "" : "s", span(total)) : QString("Press Edit to add the first part"));
}

void MainWindow::refreshChoices() {   // the buttons show what is chosen, also when it was changed in Settings or by Revival Studio
  const int m = mode_ ? mode_->currentIndex() : 0;
  for (int i = 0; i < 3; ++i) if (modeBtn_[i]) modeBtn_[i]->setChecked(i == m);
  for (int i = 0; i < 2; ++i) if (nameBtn_[i]) nameBtn_[i]->setChecked((i == 0) == timer_.settings.stageName);
  if (fmtDash_ && fmt_) { QSignalBlocker b(fmtDash_); fmtDash_->setCurrentIndex(fmt_->currentIndex()); }
  put(szVal_, QString::number(look_.sizePct) + " %");
  const QString live = QString::fromStdString(timer_.settings.message).trimmed();
  for (int i = 0; i < 4; ++i) {
    const QString t = QFontMetrics(quickBtn_[i]->font()).elidedText(quick_[i], Qt::ElideRight, std::max(60, quickBtn_[i]->width() - 12)).replace("&", "&&");
    if (quickBtn_[i]->text() != t) { quickBtn_[i]->setText(t); quickBtn_[i]->setAccessibleName(quick_[i]); quickBtn_[i]->setToolTip(quick_[i]); }
    quickBtn_[i]->setChecked(!live.isEmpty() && live == quick_[i]);
  }
  const bool drafting = !draft_->text().trimmed().isEmpty();
  sendBtn_->setEnabled(drafting);
  put(liveText_, !live.isEmpty() ? "On stage: " + live : drafting ? QString("Not sent yet, only you can see it") : QString("No message on the stage"));
  liveText_->setToolTip(live);
  clearBtn_->setVisible(!live.isEmpty());
  const int r = list_->currentRow(), n = (int)timer_.sections.size();
  const bool can = r >= 0 && r < n && r != timer_.idx;
  goBtn_->setEnabled(can);
  const QString go = can ? "Go to " + QString::fromStdString(timer_.sections[r].name) : QString("Pick a part to go to it");
  const QString t = QFontMetrics(goBtn_->font()).elidedText(go, Qt::ElideRight, std::max(80, goBtn_->width() - 28)).replace("&", "&&");
  if (goBtn_->text() != t) goBtn_->setText(t);
}

void MainWindow::refreshStatus() {
  auto light = [](const QColor& c) { return QString("<span style='color:%1'>&#9679;</span>&nbsp; ").arg(c.name()); };
  const QColor off("#6f7b8c");
  const StageState s = stageState();
  put(stStage_, s == StageLive ? light(theme::green) + "Stage screen live" : s == StageLost ? light(theme::red) + "Stage screen unplugged" : light(off) + "Stage screen hidden");
  const bool up = linkOn_ && server_ && server_->listening();
  put(stLink_, !linkOn_ ? light(off) + "Revival Studio link off" : !up ? light(theme::red) + "Link: port busy" : light(theme::green) + (wall() - heardAt_ < 15000 ? "Linked to Revival Studio" : "Revival Studio link on"));
  const bool nd = ndiOn_ && ndi_ && ndi_->on();
  put(stNdi_, !ndiOn_ ? light(off) + "NDI off" : nd ? light(theme::green) + "NDI sending" : light(theme::red) + "NDI failed");
  put(stClock_, tod(wall()));

  preview_->setState(s == StageLive ? StagePreview::Live : s == StageLost ? StagePreview::Lost : StagePreview::Hidden);
  const int at = offeredScreen();
  if (at >= 0) preview_->setStageSize(QGuiApplication::screens().at(at)->geometry().size());
  viewHead_->setCurrentIndex(s == StageLost ? 1 : 0);
  QString head;   // the longest that fits
  static const char* const heads[2][3] = {{"Hidden from the preacher", "Not on stage", "Hidden"}, {"Preacher's view on screen", "Preacher's view", "On stage"}};
  for (const char* t : heads[s == StageLive ? 1 : 0]) {
    head = t;
    if (QFontMetrics(theme::ui(15, QFont::DemiBold)).horizontalAdvance(head) + 24 <= viewTitle_->width()) break;
  }
  put(viewTitle_, light(s == StageLive ? theme::green : off) + head);
  if (s == StageLost) put(lostText_, QString("Screen %1 is unplugged. Plug it in, or use another:").arg(wantNo_));
  const QString b = s == StageLive ? "Hide" : "Show", kind = s == StageLive ? "tight" : "go";
  if (stageBtn_->text() != b) stageBtn_->setText(b);
  if (stageBtn_->objectName() != kind) { stageBtn_->setObjectName(kind); stageBtn_->style()->unpolish(stageBtn_); stageBtn_->style()->polish(stageBtn_); }
}

// ---- the keys ----
bool MainWindow::typing(bool letters) {
  QWidget* f = QApplication::focusWidget();
  if (!f) return false;
  if (qobject_cast<QLineEdit*>(f) || qobject_cast<QAbstractSpinBox*>(f) || qobject_cast<QTextEdit*>(f) || qobject_cast<QPlainTextEdit*>(f)) return true;
  if (auto* c = qobject_cast<QComboBox*>(f)) return c->isEditable() || letters;   // a letter picks a line of the list: P is PM, not Previous
  return false;
}

bool MainWindow::eventFilter(QObject* o, QEvent* e) {
  if (e->type() == QEvent::Wheel) {   // turning the wheel over a box that was not clicked never changes it
    auto* w = qobject_cast<QWidget*>(o);
    if (w && !w->hasFocus() && (qobject_cast<QAbstractSpinBox*>(w) || qobject_cast<QComboBox*>(w))) { e->ignore(); return true; }
  }
  if (e->type() == QEvent::KeyPress && QApplication::activeWindow() == this && !QApplication::activePopupWidget()) {
    auto* k = static_cast<QKeyEvent*>(e);
    if (k->matches(QKeySequence::Undo) && !typing(false)) { if (!k->isAutoRepeat()) onUndo(); return true; }
    if (k->modifiers() == Qt::NoModifier) {   // a key held down counts once
      if (k->key() == Qt::Key_Space && !typing(false)) { if (!k->isAutoRepeat()) onStartPause(); return true; }
      if (k->key() == Qt::Key_N && !typing(true)) { if (!k->isAutoRepeat()) onNext(); return true; }
      if (k->key() == Qt::Key_P && !typing(true)) { if (!k->isAutoRepeat()) onPrev(); return true; }
    }
  }
  return QMainWindow::eventFilter(o, e);
}

// ---- keeping it ----
QString MainWindow::dataFile() const {
  const QString dir = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
  QDir().mkpath(dir);
  return dir + "/timer.json";
}

void MainWindow::saveState() {
  lastSave_ = wall();
  QJsonObject o;
  QJsonArray arr;
  for (const auto& s : timer_.sections) arr.append(QJsonObject{{"id", QString::fromStdString(s.id)}, {"name", QString::fromStdString(s.name)}, {"mins", s.mins}});
  o["sections"] = arr;
  const auto& st = timer_.settings;
  o["warnMin"] = st.warnMin;
  o["autoNext"] = st.autoNext;
  o["stageMode"] = st.stageMode == StageMode::Clock ? "clock" : st.stageMode == StageMode::Both ? "both" : "countdown";
  o["clockFmt"] = QString::fromStdString(st.clockFmt);
  o["stageClock"] = st.stageClock;
  o["stageName"] = st.stageName;
  o["stageBar"] = st.stageBar;
  o["message"] = QString::fromStdString(st.message);
  QJsonObject lk;
  lk["font"] = look_.font; lk["size"] = look_.sizePct; lk["bold"] = look_.bold; lk["flash"] = look_.flash;
  lk["bg"] = look_.bg.name(); lk["normal"] = look_.normal.name(); lk["warn"] = look_.warn.name(); lk["over"] = look_.over.name();
  o["look"] = lk;
  o["screen"] = wantName_;
  o["screenModel"] = wantModel_;
  o["cfgVer"] = 4;
  o["linkOn"] = linkOn_;
  o["ndiOn"] = ndiOn_;
  o["vidMode"] = video_.mode;
  o["vidSrc"] = ndiInName_;
  o["ndiName"] = ndiName_;
  o["linkPort"] = linkPort_;
  o["idx"] = timer_.idx;
  o["remainMs"] = (double)timer_.remainMs;
  o["fullMs"] = (double)timer_.fullMs;
  o["running"] = timer_.running;
  o["savedAt"] = (double)lastSave_;
  o["activeAt"] = (double)activeAt_;
  o["planMin"] = planMin_;
  QJsonArray q, runs, kept;
  for (const auto& t : quick_) q.append(t);
  o["quick"] = q;
  for (const auto& r : log_.runs) runs.append(QJsonObject{{"id", QString::fromStdString(r.id)}, {"name", QString::fromStdString(r.name)}, {"start", (double)r.start}, {"end", (double)r.end}});
  o["runs"] = runs;
  Left l;
  for (const auto& s : timer_.sections) if (timer_.left(s.id, now(), l)) kept.append(QJsonObject{{"id", QString::fromStdString(s.id)}, {"remainMs", (double)l.remainMs}, {"fullMs", (double)l.fullMs}, {"ran", l.ran}, {"at", (double)(lastSave_ - (now() - l.at))}});
  o["kept"] = kept;
  o["window"] = QString::fromLatin1(saveGeometry().toBase64());
  // written beside the old file and swapped in at the end: a power cut in the middle leaves the old one whole
  QSaveFile f(dataFile());
  if (f.open(QIODevice::WriteOnly)) { f.write(QJsonDocument(o).toJson(QJsonDocument::Compact)); f.commit(); }
}

void MainWindow::loadState() {
  QFile f(dataFile());
  const QJsonObject o = f.open(QIODevice::ReadOnly) ? QJsonDocument::fromJson(f.readAll()).object() : QJsonObject();
  if (!o.isEmpty()) {
    wantName_ = o["screen"].toString();
    wantModel_ = o["screenModel"].toString();
    cfgVer_ = o["cfgVer"].toInt(0);
    linkOn_ = o["linkOn"].toBool(false);
    ndiOn_ = o["ndiOn"].toBool(false);
    if (cfgVer_ < 2) { linkOn_ = false; ndiOn_ = false; }   // one-time: link and NDI start off for everyone
    video_.mode = std::clamp(o["vidMode"].toInt(0), 0, 2);
    ndiInName_ = o["vidSrc"].toString();
    ndiName_ = o["ndiName"].toString("Revival Studio Timer");
    linkPort_ = std::clamp(o["linkPort"].toInt(8765), 1024, 65535);
    const QJsonObject lk = o["look"].toObject();
    if (!lk.isEmpty()) {
      look_.font = lk["font"].toString(look_.font);
      look_.sizePct = std::clamp(lk["size"].toInt(100), 20, 200);
      look_.bold = lk["bold"].toBool(true);
      look_.flash = lk["flash"].toBool(true);
      for (auto [key, field] : {std::pair<const char*, QColor Look::*>{"bg", &Look::bg}, {"normal", &Look::normal}, {"warn", &Look::warn}, {"over", &Look::over}}) {
        const QColor c(lk[key].toString());
        if (c.isValid()) look_.*field = c;
      }
    }
    if (cfgVer_ < 3 && look_.over == QColor("#ff5a5a")) look_.over = QColor("#d40000");   // one-time: a proper red for the flashing background
    if (cfgVer_ < 4) {   // one-time: the new numbers. A font that was picked by hand stays. The numbers fill their place by themselves now, so "bigger" goes back to 100 %
      if (look_.font == "Segoe UI") look_.font = kNumberFont;
      look_.sizePct = std::min(look_.sizePct, 100);
    }
    if (o["sections"].isArray()) {
      timer_.sections.clear();
      for (const auto& v : o["sections"].toArray()) {
        const QJsonObject s = v.toObject();
        const QString id = s["id"].toString(), name = s["name"].toString().remove(QString::fromUtf8("\xe2\x96\xb6")).trimmed();   // an old version could put an arrow into a name
        timer_.sections.push_back({id.isEmpty() ? ServiceTimer::addId() : id.toStdString(), name.toStdString(), std::clamp(s["mins"].toInt(5), 1, 600)});
      }
      if (timer_.sections.empty()) { timer_.idx = 0; timer_.remainMs = timer_.fullMs = 0; }
    }
    auto& st = timer_.settings;
    st.warnMin = std::clamp(o["warnMin"].toInt(2), 0, 60);
    st.autoNext = o["autoNext"].toBool(false);
    const QString sm = o["stageMode"].toString();
    st.stageMode = sm == "clock" ? StageMode::Clock : sm == "both" ? StageMode::Both : StageMode::Countdown;
    const QString cf = o["clockFmt"].toString("12");
    st.clockFmt = (cf == "12s" || cf == "24" || cf == "24s" ? cf : QString("12")).toStdString();
    st.stageClock = o["stageClock"].toBool(true);
    st.stageName = o["stageName"].toBool(true);
    st.stageBar = o["stageBar"].toBool(true);
    st.message = o["message"].toString().toStdString();
    planMin_ = std::clamp(o["planMin"].toInt(-1), -1, 24 * 60 - 1);
    const QJsonArray q = o["quick"].toArray();
    for (int i = 0; i < 4 && i < q.size(); ++i) if (!q[i].toString().trimmed().isEmpty()) quick_[i] = q[i].toString().trimmed();

    const int64_t w = wall(), saved = (int64_t)o["savedAt"].toDouble(0);
    activeAt_ = (qint64)o["activeAt"].toDouble((double)saved);
    if (w - activeAt_ > kFreshAfter) {   // last used hours ago: a new service. The first part waits for Start, and an old message is gone
      timer_.newService(now());
      timer_.undo.on = false;
      st.message.clear();
    } else {
      timer_.restore(o["idx"].toInt(0), (int64_t)o["remainMs"].toDouble(0), o["running"].toBool(false), saved, w, now());
      timer_.fullMs = std::max(timer_.remainMs, (int64_t)o["fullMs"].toDouble((double)timer_.fullMs));
      for (const auto& v : o["runs"].toArray()) {
        const QJsonObject r = v.toObject();
        const int64_t a = (int64_t)r["start"].toDouble(0), b = (int64_t)r["end"].toDouble(0);
        if (a > 0 && a <= w && (b == 0 || b >= a)) log_.runs.push_back({r["id"].toString().toStdString(), r["name"].toString().toStdString(), a, b});
      }
      for (size_t i = 0; i + 1 < log_.runs.size(); ++i) if (log_.runs[i].end == 0) log_.runs[i].end = log_.runs[i + 1].start;   // only the last one can still be on
      for (const auto& v : o["kept"].toArray()) {
        const QJsonObject k = v.toObject();
        timer_.kept[k["id"].toString().toStdString()] = {{(int64_t)k["remainMs"].toDouble(0), (int64_t)k["fullMs"].toDouble(0), k["ran"].toBool(false), now() - (w - (int64_t)k["at"].toDouble(0))}, 0, false, {}};
      }
    }
    const QByteArray g = QByteArray::fromBase64(o["window"].toString().toLatin1());
    if (!g.isEmpty()) { setWindowState(windowState() & ~Qt::WindowMaximized); restoreGeometry(g); }
  }
  vidMode_->setCurrentIndex(video_.mode);
  ndiChk_->setChecked(ndiOn_);
  ndiNameBox_->setText(ndiName_);
  linkChk_->setChecked(linkOn_);
  linkPortBox_->setValue(linkPort_);
  font_->setCurrentFont(QFont(look_.font));
  size_->setValue(look_.sizePct);
  bold_->setChecked(look_.bold);
  flash_->setChecked(look_.flash);
  paintSwatch(bgBtn_, look_.bg); paintSwatch(normBtn_, look_.normal); paintSwatch(warnBtn_, look_.warn); paintSwatch(overBtn_, look_.over);
  const auto& st = timer_.settings;
  warn_->setValue(st.warnMin);
  auto_->setChecked(st.autoNext);
  corner_->setChecked(st.stageClock);
  bar_->setChecked(st.stageBar);
  mode_->setCurrentIndex(st.stageMode == StageMode::Clock ? 1 : st.stageMode == StageMode::Both ? 2 : 0);
  const int fi = fmt_->findData(QString::fromStdString(st.clockFmt));
  fmt_->setCurrentIndex(fi < 0 ? 0 : fi);
  planTime_->setDisplayFormat(st.clockFmt.rfind("24", 0) == 0 ? "HH:mm" : "h:mm AP");
  if (planMin_ >= 0) planTime_->setTime(QTime(planMin_ / 60, planMin_ % 60));
  planOn_->setChecked(planMin_ >= 0);
  planTime_->setEnabled(planMin_ >= 0);
  if (!activeAt_) activeAt_ = wall();
}

void MainWindow::closeEvent(QCloseEvent* e) {
  if (!closing_ && stageState() == StageLive) {   // the preacher would lose the timer: ask
    QMessageBox m(QMessageBox::NoIcon, "Revival Studio Timer", "The preacher can still see the timer.\nClose it?", QMessageBox::NoButton, this);
    m.setObjectName("closeQuestion");
    auto* stay = m.addButton("Keep it open", QMessageBox::RejectRole);
    auto* go = m.addButton("Close the timer", QMessageBox::AcceptRole);
    m.setDefaultButton(stay);
    m.setEscapeButton(stay);
    m.exec();
    if (!closing_ && m.clickedButton() != go) { e->ignore(); return; }
  }
  saveState();
  if (closing_) { QMainWindow::closeEvent(e); return; }
  // the closing screen, then the app ends
  closing_ = true;
  stageOn_ = false;
  if (stage_) stage_->hide();
  if (dlg_) dlg_->hide();
  keepawake::set(false);
  e->ignore();
  hide();
  auto* card = new ScreenCard(ScreenCard::Closing);
  card->show();
  QTimer::singleShot(3200, qApp, &QCoreApplication::quit);
}

// ---- the link with Revival Studio ----
void MainWindow::applyLink() {
  if (!server_) return;
  if (!linkOn_) { server_->stop(); linkInfo_->setText("The link is off."); refreshStatus(); return; }
  if (!server_->listen((quint16)linkPort_)) { linkInfo_->setText("The port is busy. Pick another port, or close the other program using it."); refreshStatus(); return; }
  QStringList ips;
  for (const QHostAddress& a : QNetworkInterface::allAddresses())
    if (a.protocol() == QAbstractSocket::IPv4Protocol && !a.isLoopback()) ips << QString("http://%1:%2").arg(a.toString()).arg(linkPort_);
  linkInfo_->setText(QString("Type this address in Revival Studio (on this PC: http://127.0.0.1:%1). On another PC use one of: %2. Revival Studio sends, this Timer follows: while its timer runs, it puts this one back in step every 2 seconds. Windows may ask once to allow the network.")
                         .arg(linkPort_).arg(ips.join("   ")));
  refreshStatus();
}

QJsonObject MainWindow::stateJson() const {
  QJsonObject o;
  QJsonArray arr;
  for (const auto& s : timer_.sections) arr.append(QJsonObject{{"id", QString::fromStdString(s.id)}, {"name", QString::fromStdString(s.name)}, {"mins", s.mins}});
  o["ok"] = true;
  o["app"] = "Revival Studio Timer";
  o["version"] = TIMER_VERSION;
  o["sections"] = arr;
  o["idx"] = timer_.idx;
  o["remainMs"] = (double)timer_.remainMs;
  o["running"] = timer_.running;
  const auto st = timer_.state();
  o["state"] = st == TimerState::Over ? "over" : st == TimerState::Warn ? "warn" : st == TimerState::Run ? "run" : st == TimerState::Ready ? "ready" : "idle";
  o["message"] = QString::fromStdString(timer_.settings.message);
  o["text"] = QString::fromStdString(ServiceTimer::fmt(timer_.remainMs));
  o["display"] = QString::fromStdString(ServiceTimer::shown(timer_.remainMs));   // what the screens show (TIME UP when over)
  o["undo"] = timer_.undoShown(now());
  const StageState s = stageState();
  o["stage"] = s == StageLive ? "live" : s == StageLost ? "unplugged" : "hidden";
  o["awake"] = awake_;
  o["ndi"] = ndiOn_ ? (ndi_ && ndi_->on() ? "sending" : "failed") : "off";
  o["ndiInfo"] = ndiInfo_ ? ndiInfo_->text() : QString();
  {
    QJsonArray src;
    if (ndiIn_) for (const QString& n : ndiIn_->sources()) src.append(n);
    o["video"] = QJsonObject{{"mode", video_.mode}, {"source", ndiInName_}, {"state", ndiIn_ ? ndiIn_->state() : QString()}, {"sources", src}, {"gotPicture", !video_.img.isNull()}};
  }
  return o;
}

QJsonObject MainWindow::handleApi(const QString& method, const QString& path, const QJsonObject& body, int& status) {
  auto fail = [&](int code, const QString& why) { status = code; return QJsonObject{{"ok", false}, {"error", why}}; };
  timer_.tick(now());   // the answer is right to the moment
  if (method == "GET" && path == "/api/state") return stateJson();
  if (method != "POST") return fail(404, "not found");
  auto done = [this] { touched(); log_.follow(timer_, wall()); saveState(); refresh(); return stateJson(); };
  if (path == "/api/order") {
    const QJsonValue v = body["sections"];
    if (!v.isArray()) return fail(400, "sections must be a list");
    std::vector<Section> ns;
    for (const auto& x : v.toArray()) {
      const QJsonObject s = x.toObject();
      const QString nm = s["name"].toString().trimmed();
      if (nm.isEmpty()) continue;
      const QString id = s["id"].toString();
      ns.push_back({id.isEmpty() ? ServiceTimer::addId() : id.toStdString(), nm.toStdString(), std::max(1, std::min(600, s["mins"].toInt(5)))});
    }
    heardAt_ = wall();
    timer_.applyOrder(ns, now());
    return done();
  }
  if (path == "/api/video") {
    ndiInName_ = body["source"].toString(ndiInName_);
    vidMode_->setCurrentIndex(std::max(0, std::min(2, body["mode"].toInt(video_.mode))));   // goes through the box
    applyVideo();
    saveState();
    return stateJson();
  }
  if (path == "/api/stagemode") {
    mode_->setCurrentIndex(std::max(0, std::min(2, body["mode"].toInt(0))));
    return stateJson();
  }
  if (path == "/api/stage") {   // shows or hides the stage screen
    if (body["on"].toBool(true) != stageOn_) onToggleStage();
    return stateJson();
  }
  if (path == "/api/ui") {   // opens (or closes) the Settings window on a tab, for checking how it looks
    const int tab = body["tab"].toInt(-1);
    if (tab >= 0) showSettings(std::min(tab, 2)); else dlg_->hide();
    return stateJson();
  }
  if (path == "/api/snapshot") {   // draws the stage picture to a file (for checking how it looks)
    QImage img(1920, 1080, QImage::Format_RGB32);
    QPainter p(&img);
    paintStage(p, img.size(), timer_, look_, &video_);
    p.end();
    const QString f = QDir::tempPath() + "/revival-studio-timer-stage.png";
    img.save(f);
    QJsonObject o = stateJson();
    o["file"] = f;
    return o;
  }
  if (path == "/api/ndi") {
    ndiChk_->setChecked(body["on"].toBool(false));   // goes through the switch
    return stateJson();
  }
  if (path == "/api/message") {
    // Revival Studio sends its message box again with every sync, also when it is empty. Only a text that is new counts,
    // so a message sent from this program is not wiped two seconds later. What is being typed here is never touched.
    heardAt_ = wall();
    const QString text = body["text"].toString();
    if (text == lastRsMessage_) return stateJson();
    lastRsMessage_ = text;
    timer_.settings.message = text.toStdString();
    return done();
  }
  if (path == "/api/cmd") {
    const QString c = body["cmd"].toString();
    if (c == "start") { if (!timer_.running) onStartPause(); }
    else if (c == "pause") { if (timer_.running) onStartPause(); }
    else if (c == "toggle") onStartPause();
    else if (c == "next") onNext();
    else if (c == "prev") onPrev();
    else if (c == "restart") onRestart();
    else if (c == "newservice") onNewService();
    else if (c == "undo") onUndo();
    else if (c == "go") {
      const int i = body["index"].toInt(timer_.idx);
      const bool run = body["run"].toBool(false);
      if (!timer_.jump(i, run, now()) && timer_.running != run) timer_.play(now());   // already there: only start or pause
      return done();
    }
    else if (c == "sync") {   // RS sends exactly where it is: part, time left, running
      heardAt_ = wall();
      timer_.syncTo(body["index"].toInt(timer_.idx), (int64_t)body["remainMs"].toDouble((double)timer_.remainMs), body["running"].toBool(false), now());
      return done();
    }
    else if (c == "adjust") onAdjust((int64_t)body["ms"].toDouble(0));
    else if (c == "set") { if (!timer_.setFrom(body["text"].toString().toStdString(), now())) return fail(400, "bad time"); return done(); }
    else return fail(400, "unknown command");
    return stateJson();
  }
  return fail(404, "not found");
}

void MainWindow::applyNdi() {
  if (!ndi_) return;
  if (!ndiOn_) { ndi_->stop(); ndiTick_->stop(); ndiInfo_->setText("NDI output is off."); refreshStatus(); return; }
  if (!ndi_->start(ndiName_)) { ndiTick_->stop(); ndiInfo_->setText(ndi_->why()); refreshStatus(); return; }
  ndiTick_->start();
  ndiInfo_->setText(QString("Sending \"%1\" (1280x720). In Revival Studio: Add input, then NDI, then pick it. NDI(R) is a registered trademark of Vizrt Group.").arg(ndiName_));
  refreshStatus();
}

void MainWindow::applyVideo() {
  if (!ndiIn_) return;
  if (video_.mode == 0) {
    ndiIn_->stop(); vidTick_->stop(); video_.img = QImage();
    vidInfo_->setText("Off. Pick a layout to show an NDI video, for example the Revival Studio program, on the stage screen.");
    refresh();
    return;
  }
  if (!ndiIn_->start()) { vidInfo_->setText(ndiIn_->why()); return; }
  ndiIn_->choose(ndiInName_);
  vidTick_->start();
  refreshSources();
}

void MainWindow::refreshSources() {
  if (!ndiIn_ || video_.mode == 0) return;
  const QStringList names = ndiIn_->sources();
  QStringList have;
  for (int i = 0; i < vidSrc_->count(); ++i) have << vidSrc_->itemData(i).toString();
  if (have != names) {
    QSignalBlocker b(vidSrc_);
    vidSrc_->clear();
    for (const QString& n : names) vidSrc_->addItem(n, n);
    vidSrc_->setCurrentIndex(vidSrc_->findData(ndiInName_));   // -1 shows nothing until one is picked
  }
  vidInfo_->setText(QString("%1 source(s) found. %2").arg(names.size()).arg(ndiInName_.isEmpty() ? "Pick one above." : "Status: " + ndiIn_->state()));
}
