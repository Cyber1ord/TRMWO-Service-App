// Builds the control window: what is where. What the buttons do is in MainWindow.cpp.
#include "MainWindow.h"
#include "Dash.h"
#include "Theme.h"
#include <QAction>
#include <QButtonGroup>
#include <QCheckBox>
#include <QComboBox>
#include <QDialog>
#include <QFontComboBox>
#include <QFontMetrics>
#include <QFormLayout>
#include <QFrame>
#include <QGridLayout>
#include <QGroupBox>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMenu>
#include <QMenuBar>
#include <QMessageBox>
#include <QPushButton>
#include <QScrollArea>
#include <QSpinBox>
#include <QStackedWidget>
#include <QTabBar>
#include <QTabWidget>
#include <QTime>
#include <QTimeEdit>
#include <QVBoxLayout>

using namespace trmwo;

// ---- small helpers ----
static QLabel* label(const QString& text, const char* kind = nullptr) {
  auto* l = new QLabel(text);
  if (kind) l->setObjectName(kind);
  return l;
}
static QPushButton* button(const QString& text, const char* kind = nullptr) {
  auto* b = new QPushButton(text);
  if (kind) b->setObjectName(kind);
  b->setAutoDefault(false);
  return b;
}
static QPushButton* choice(const QString& text) { auto* b = button(text); b->setCheckable(true); return b; }
static QSpinBox* number(int lo, int hi, const QString& suffix = QString()) {
  auto* b = new QSpinBox;
  b->setRange(lo, hi);
  b->setSuffix(suffix);
  b->setAlignment(Qt::AlignRight);
  b->setButtonSymbols(QAbstractSpinBox::NoButtons);   // type it, or use the Up and Down keys
  b->setMinimumWidth(48);
  return b;
}
static QHBoxLayout* row(int gap = 8) { auto* l = new QHBoxLayout; l->setContentsMargins(0, 0, 0, 0); l->setSpacing(gap); return l; }
static QVBoxLayout* column(int gap = 8) { auto* l = new QVBoxLayout; l->setContentsMargins(0, 0, 0, 0); l->setSpacing(gap); return l; }
static void grow(QWidget* w) { QSizePolicy p(QSizePolicy::Expanding, QSizePolicy::Fixed); w->setSizePolicy(p); }

void MainWindow::buildUi() {
  auto* page = new QWidget;
  page->setObjectName("page");
  auto* all = column(0);
  page->setLayout(all);
  all->addWidget(buildTop());
  auto* cols = row(0);
  cols->addWidget(left_ = buildOrder());
  cols->addWidget(buildCentre(), 1);
  cols->addWidget(right_ = buildRight());
  all->addLayout(cols, 1);
  page->setMinimumSize(1010, 520);
  auto* scroll = new QScrollArea;   // only on a very small window: then it scrolls, and nothing is cut off
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  scroll->setFocusPolicy(Qt::NoFocus);
  scroll->setWidget(page);
  setCentralWidget(scroll);
  buildSettings();
  buildMenus();
}

// The side columns grow a little with the window, and the preacher's picture in the middle gets the rest.
void MainWindow::resizeEvent(QResizeEvent* e) {
  QMainWindow::resizeEvent(e);
  const int w = std::max(width(), 1010);
  left_->setFixedWidth(w < 1280 ? std::max(286, w * 266 / 1000) : std::min(430, 340 + (w - 1280) * 8 / 100));
  right_->setFixedWidth(w < 1280 ? std::max(336, w * 284 / 1000) : std::min(460, 364 + (w - 1280) * 9 / 100));
}

// ---- the strip: the whole service as one line, and when it ends ----
QWidget* MainWindow::buildTop() {
  auto* top = new QFrame;
  top->setObjectName("top");
  auto* l = row(22);
  l->setContentsMargins(16, 6, 16, 6);
  top->setLayout(l);
  strip_ = new ServiceStrip;
  strip_->setObjectName("strip");
  strip_->clock = [this](int64_t w) { return tod(w); };
  l->addWidget(strip_, 1);
  auto* end = column(0);
  endBig_ = label("", "endBig");
  endBig_->setStyleSheet(QString("font-family:\"%1\";font-weight:600;font-size:22px;").arg(theme::num(22).family()));
  endSmall_ = label("", "small");
  for (auto* w : {endBig_, endSmall_}) w->setMinimumWidth(176);
  end->addWidget(endBig_);
  end->addWidget(endSmall_);
  l->addLayout(end);
  return top;
}

// ---- left: the order of service ----
QWidget* MainWindow::buildOrder() {
  auto* box = new QFrame;
  box->setObjectName("left");
  auto* l = column(8);
  l->setContentsMargins(12, 10, 12, 12);
  box->setLayout(l);

  auto* head = row(0);
  auto* title = label("Order of service", "head");
  title->setContentsMargins(4, 0, 0, 0);
  auto* fresh = button("New service", "link");
  fresh->setToolTip("Every part gets its full time again and the first part waits for Start. It can be undone.");
  editBtn_ = button("Edit", "link");
  editBtn_->setCheckable(true);
  head->addWidget(title);
  head->addStretch(1);
  head->addWidget(fresh);
  head->addWidget(editBtn_);
  l->addLayout(head);
  connect(fresh, &QPushButton::clicked, this, &MainWindow::onNewService);
  connect(editBtn_, &QPushButton::toggled, this, &MainWindow::setEditing);

  list_ = new QListWidget;
  list_->setObjectName("order");
  list_->setAccessibleName("Order of service");
  list_->setItemDelegate(new OrderDelegate(list_));
  list_->setSelectionMode(QAbstractItemView::SingleSelection);
  list_->setEditTriggers(QAbstractItemView::NoEditTriggers);
  list_->setVerticalScrollMode(QAbstractItemView::ScrollPerPixel);
  list_->setHorizontalScrollBarPolicy(Qt::ScrollBarAlwaysOff);
  list_->setMouseTracking(true);
  list_->setMinimumHeight(120);
  l->addWidget(list_, 1);
  connect(list_, &QListWidget::currentRowChanged, this, &MainWindow::onSelectPart);
  connect(list_, &QListWidget::itemDoubleClicked, this, [this] { editBtn_->setChecked(true); editName_->setFocus(); editName_->selectAll(); });

  // the boxes for changing the order (Edit)
  editBox_ = new QWidget;
  auto* e = column(8);
  editBox_->setLayout(e);
  auto* r1 = row();
  editName_ = new QLineEdit;
  editName_->setAccessibleName("Name of the chosen part");
  editName_->setMinimumWidth(60);
  editMins_ = number(1, 600, " min");
  editMins_->setAccessibleName("Minutes of the chosen part");
  editMins_->setKeyboardTracking(false);
  editMins_->setFixedWidth(78);
  r1->addWidget(editName_, 1);
  r1->addWidget(editMins_);
  e->addLayout(r1);
  connect(editName_, &QLineEdit::editingFinished, this, &MainWindow::onRenamePart);
  connect(editMins_, qOverload<int>(&QSpinBox::valueChanged), this, &MainWindow::onPartMinutes);
  auto* r2 = row();
  upBtn_ = button("Up");
  downBtn_ = button("Down");
  removeBtn_ = button("Remove");
  for (auto* b : {upBtn_, downBtn_, removeBtn_}) { grow(b); r2->addWidget(b, 1); }
  e->addLayout(r2);
  connect(upBtn_, &QPushButton::clicked, this, [this] { onMovePart(-1); });
  connect(downBtn_, &QPushButton::clicked, this, [this] { onMovePart(1); });
  connect(removeBtn_, &QPushButton::clicked, this, &MainWindow::onRemovePart);
  auto* r3 = row();
  newName_ = new QLineEdit;
  newName_->setObjectName("newName");
  newName_->setPlaceholderText("New part");
  newName_->setAccessibleName("Name of the new part");
  newName_->setMinimumWidth(60);
  newMins_ = number(1, 600, " min");
  newMins_->setValue(5);
  newMins_->setFixedWidth(78);
  auto* add = button("Add");
  r3->addWidget(newName_, 1);
  r3->addWidget(newMins_);
  r3->addWidget(add);
  e->addLayout(r3);
  connect(add, &QPushButton::clicked, this, &MainWindow::onAddPart);
  connect(newName_, &QLineEdit::returnPressed, this, &MainWindow::onAddPart);
  auto* r4 = row();
  planOn_ = new QCheckBox("Planned start of the service");
  planOn_->setToolTip("With a planned start, the strip at the top shows how much later or earlier than planned the service ends.");
  planTime_ = new QTimeEdit(QTime(9, 0));
  planTime_->setButtonSymbols(QAbstractSpinBox::NoButtons);
  planTime_->setAlignment(Qt::AlignRight);
  planTime_->setAccessibleName("Planned start");
  planTime_->setFixedWidth(92);
  r4->addWidget(planOn_, 1);
  r4->addWidget(planTime_);
  e->addLayout(r4);
  connect(planOn_, &QCheckBox::toggled, this, &MainWindow::onPlanEdited);
  connect(planTime_, &QTimeEdit::timeChanged, this, &MainWindow::onPlanEdited);
  editBox_->hide();
  l->addWidget(editBox_);

  goBtn_ = button("");
  goBtn_->setObjectName("goTo");
  goBtn_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Fixed);   // a long name never makes the column wider
  l->addWidget(goBtn_);
  connect(goBtn_, &QPushButton::clicked, this, &MainWindow::onGo);
  total_ = label("", "dim");
  total_->setContentsMargins(4, 0, 0, 0);
  l->addWidget(total_);
  return box;
}

// ---- the middle: what the preacher sees, and the buttons used during the service ----
QWidget* MainWindow::buildCentre() {
  auto* box = new QWidget;
  box->setObjectName("centre");
  box->setMinimumWidth(388);
  auto* l = column(9);
  l->setContentsMargins(18, 10, 18, 10);
  box->setLayout(l);

  // the line above the picture: where it shows. When its screen is unplugged, a red line takes its place
  viewHead_ = new QStackedWidget;
  viewHead_->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  auto* normal = new QWidget;
  auto* h = row(8);
  normal->setLayout(h);
  viewTitle_ = label("", "head");
  viewTitle_->setTextFormat(Qt::RichText);
  viewTitle_->setMinimumWidth(20);
  viewTitle_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
  scrRow_ = row(8);
  auto* ident = button("Identify", "tight");
  ident->setFixedWidth(74);
  ident->setToolTip("Shows a big number on every screen for 3 seconds");
  stageBtn_ = button("Show", "go");
  stageBtn_->setFixedWidth(68);
  h->addWidget(viewTitle_, 1);
  h->addLayout(scrRow_);
  h->addWidget(ident);
  h->addWidget(stageBtn_);
  auto* lost = new QWidget;
  auto* h2 = row(8);
  lost->setLayout(h2);
  auto* lostBox = new QFrame;
  lostBox->setObjectName("lost");
  auto* h3 = row(0);
  h3->setContentsMargins(12, 0, 12, 0);
  lostBox->setLayout(h3);
  lostText_ = label("");
  lostText_->setMinimumWidth(20);
  h3->addWidget(lostText_);
  otherRow_ = row(8);
  auto* off = button("Hide", "tight");
  off->setFixedWidth(56);
  h2->addWidget(lostBox, 1);
  h2->addLayout(otherRow_);
  h2->addWidget(off);
  viewHead_->addWidget(normal);
  viewHead_->addWidget(lost);
  l->addWidget(viewHead_);
  connect(ident, &QPushButton::clicked, this, &MainWindow::onIdentify);
  connect(stageBtn_, &QPushButton::clicked, this, &MainWindow::onToggleStage);
  connect(off, &QPushButton::clicked, this, &MainWindow::onToggleStage);

  preview_ = new StagePreview(&timer_, &look_, &video_);
  l->addWidget(preview_, 1);

  auto* info = row(10);
  infoLeft_ = label("", "small");
  infoLeft_->setTextFormat(Qt::RichText);
  infoLeft_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
  infoMid_ = label("", "small");
  infoMid_->setObjectName("mid");
  infoRight_ = label("", "small");
  infoRight_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
  infoRight_->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
  info->addWidget(infoLeft_, 1);
  info->addWidget(infoMid_);
  info->addWidget(infoRight_, 1);
  l->addLayout(info);

  auto* t = row(8);
  prevBtn_ = new KeyButton("P");
  prevBtn_->setTexts("Previous");
  prevBtn_->setObjectName("prev");
  startBtn_ = new KeyButton("Space");
  startBtn_->setBig(19);
  startBtn_->setTexts("Start");
  startBtn_->setObjectName("go");
  startBtn_->setInk(QColor("#04160b"));
  needPart_ << startBtn_;
  nextBtn_ = new KeyButton("N");
  nextBtn_->setTexts("Next");
  nextBtn_->setObjectName("next");
  for (auto* b : {prevBtn_, startBtn_, nextBtn_}) { b->setAutoDefault(false); b->setFixedHeight(52); b->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed); }
  t->addWidget(prevBtn_, 17);
  t->addWidget(startBtn_, 37);
  t->addWidget(nextBtn_, 43);
  l->addLayout(t);
  connect(prevBtn_, &QPushButton::clicked, this, &MainWindow::onPrev);
  connect(startBtn_, &QPushButton::clicked, this, &MainWindow::onStartPause);
  connect(nextBtn_, &QPushButton::clicked, this, &MainWindow::onNext);

  auto* a = row(8);
  const struct { const char* text; int min; } steps[] = {{"\xe2\x88\x92" "5 min", -5}, {"\xe2\x88\x92" "1 min", -1}, {"+1 min", 1}, {"+5 min", 5}};
  for (const auto& s : steps) {
    auto* b = button(QString::fromUtf8(s.text), "tight");
    grow(b);
    const int64_t ms = (int64_t)s.min * 60000;
    connect(b, &QPushButton::clicked, this, [this, ms] { onAdjust(ms); });
    a->addWidget(b, 1);
    needPart_ << b;
  }
  auto* again = button("Restart part", "tight");
  again->setToolTip("The part gets its full time again and waits for Start");
  grow(again);
  a->addWidget(again, 1);
  l->addLayout(a);
  connect(again, &QPushButton::clicked, this, &MainWindow::onRestart);
  needPart_ << again;

  // one step back. Its place is kept free, so nothing moves when it comes and goes
  undoBar_ = new QFrame;
  undoBar_->setObjectName("undo");
  undoBar_->setFixedHeight(34);
  auto* u = row(10);
  u->setContentsMargins(12, 0, 4, 0);
  undoBar_->setLayout(u);
  undoText_ = label("");
  undoText_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
  undoBtn_ = button("Go back");
  u->addWidget(undoText_, 1);
  u->addWidget(undoBtn_);
  QSizePolicy keep = undoBar_->sizePolicy();
  keep.setRetainSizeWhenHidden(true);
  undoBar_->setSizePolicy(keep);
  undoBar_->hide();
  l->addWidget(undoBar_);
  l->addStretch(0);   // room that is left over goes under the buttons, so the picture stays with them
  connect(undoBtn_, &QPushButton::clicked, this, &MainWindow::onUndo);
  return box;
}

// ---- right: the message, and two tabs for what is used less ----
QWidget* MainWindow::buildRight() {
  auto* box = new QFrame;
  box->setObjectName("right");
  auto* l = column(8);
  l->setContentsMargins(16, 10, 16, 10);
  box->setLayout(l);

  auto* head = row(0);
  head->addWidget(label("Message to the preacher", "head"));
  head->addStretch(1);
  quickEditBtn_ = button("Edit", "link");
  quickEditBtn_->setCheckable(true);
  quickEditBtn_->setToolTip("Change the words of the four ready messages");
  head->addWidget(quickEditBtn_);
  l->addLayout(head);

  quickPages_ = new QStackedWidget;
  quickPages_->setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Fixed);
  auto* show = new QWidget;
  auto* edit = new QWidget;
  auto* g1 = new QGridLayout(show);
  auto* g2 = new QGridLayout(edit);
  for (auto* g : {g1, g2}) { g->setContentsMargins(0, 0, 0, 0); g->setSpacing(8); g->setColumnStretch(0, 1); g->setColumnStretch(1, 1); }
  for (int i = 0; i < 4; ++i) {
    quickBtn_[i] = button("", "tight");
    quickBtn_[i]->setCheckable(true);
    quickBtn_[i]->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Fixed);
    g1->addWidget(quickBtn_[i], i / 2, i % 2);
    connect(quickBtn_[i], &QPushButton::clicked, this, [this, i] { sendMessage(quick_[i]); });
    quickEdit_[i] = new QLineEdit;
    quickEdit_[i]->setMaxLength(60);
    quickEdit_[i]->setAccessibleName(QString("Ready message %1").arg(i + 1));
    quickEdit_[i]->setMinimumWidth(60);
    g2->addWidget(quickEdit_[i], i / 2, i % 2);
    connect(quickEdit_[i], &QLineEdit::editingFinished, this, &MainWindow::onQuickEdited);
  }
  quickPages_->addWidget(show);
  quickPages_->addWidget(edit);
  l->addWidget(quickPages_);
  connect(quickEditBtn_, &QPushButton::toggled, this, [this](bool on) {
    if (on) for (int i = 0; i < 4; ++i) quickEdit_[i]->setText(quick_[i]); else onQuickEdited();
    quickEditBtn_->setText(on ? "Done" : "Edit");
    quickPages_->setCurrentIndex(on ? 1 : 0);
  });

  auto* own = row();
  draft_ = new QLineEdit;
  draft_->setObjectName("draft");
  draft_->setPlaceholderText("Type your own, then Send");
  draft_->setAccessibleName("Your own message");
  draft_->setMinimumWidth(80);
  sendBtn_ = button("Send");
  sendBtn_->setFixedWidth(74);
  sendBtn_->setEnabled(false);
  own->addWidget(draft_, 1);
  own->addWidget(sendBtn_);
  l->addLayout(own);
  auto send = [this] { if (!draft_->text().trimmed().isEmpty()) sendMessage(draft_->text().trimmed()); };
  connect(sendBtn_, &QPushButton::clicked, this, send);
  connect(draft_, &QLineEdit::returnPressed, this, send);
  connect(draft_, &QLineEdit::textChanged, this, [this] { refreshChoices(); });

  auto* on = row();
  liveText_ = label("", "soft");
  liveText_->setSizePolicy(QSizePolicy::Ignored, QSizePolicy::Preferred);
  clearBtn_ = button("Clear", "tight");
  clearBtn_->setFixedWidth(74);
  QSizePolicy keep = clearBtn_->sizePolicy();
  keep.setRetainSizeWhenHidden(true);
  clearBtn_->setSizePolicy(keep);
  on->addWidget(liveText_, 1);
  on->addWidget(clearBtn_);
  l->addLayout(on);
  connect(clearBtn_, &QPushButton::clicked, this, [this] { sendMessage(QString()); });

  auto* tabs = new QTabWidget;
  tabs->setObjectName("dashTabs");
  tabs->setDocumentMode(true);
  tabs->tabBar()->setDrawBase(false);
  tabs->tabBar()->setExpanding(true);   // two tabs, half the width each
  l->addSpacing(2);
  l->addWidget(tabs);
  l->addStretch(1);

  // ---- tab: change the time ----
  auto* tp = new QWidget;
  auto* t = column(5);
  t->setContentsMargins(0, 12, 0, 0);
  tp->setLayout(t);
  auto line = [&](const QString& name) { t->addWidget(label(name, "small")); auto* r = row(); t->addLayout(r); t->addSpacing(5); return r; };
  auto* r1 = line("Time left");
  hrSet_ = number(0, 99, " hr");
  mnSet_ = number(0, 999, " min");
  scSet_ = number(0, 999, " sec");
  mnSet_->setValue(10);
  hrSet_->setToolTip("Leave at 0 when it is under an hour");
  auto* setBtn = button("Set", "setLeft");
  setBtn->setFixedWidth(56);
  for (auto* b : {hrSet_, mnSet_, scSet_}) r1->addWidget(b, 1);
  r1->addWidget(setBtn);
  connect(setBtn, &QPushButton::clicked, this, &MainWindow::onSetHms);
  auto* r2 = line("Ends at");
  eHr_ = number(1, 12);
  eMn_ = number(0, 59);
  eSc_ = number(0, 59);
  eHr_->setAccessibleName("Ends at, hour");
  eMn_->setAccessibleName("Ends at, minute");
  eSc_->setAccessibleName("Ends at, second");
  eAp_ = new QComboBox;
  eAp_->addItems({"AM", "PM", "24-hour"});
  eAp_->setFixedWidth(82);
  {
    const QTime q = QTime::currentTime().addSecs(1800);
    eHr_->setValue(q.hour() % 12 == 0 ? 12 : q.hour() % 12);
    eMn_->setValue(q.minute() / 5 * 5);
    eAp_->setCurrentIndex(q.hour() >= 12 ? 1 : 0);
  }
  eAp_->setProperty("prev", eAp_->currentIndex());
  connect(eAp_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int i) {   // the same time of day is kept when the mode changes
    const int pv = eAp_->property("prev").toInt(), v = eHr_->value();
    const int h24 = pv == 2 ? v : pv == 0 ? v % 12 : v % 12 + 12;   // what was typed, as 0-23
    QSignalBlocker blk(eAp_);
    if (i == 2) { eHr_->setRange(0, 23); eHr_->setValue(h24); }
    else {
      eHr_->setRange(1, 12);
      eAp_->setCurrentIndex(pv == 2 ? (h24 >= 12 ? 1 : 0) : i);   // from 24-hour: AM or PM follows the hour
      eHr_->setValue(h24 % 12 == 0 ? 12 : h24 % 12);
    }
    eAp_->setProperty("prev", eAp_->currentIndex());
  });
  auto* endBtn = button("Set", "setEnds");
  endBtn->setFixedWidth(56);
  endBtn->setToolTip("The timer counts down to this time of day, for example 1:45 PM. A time that has passed means tomorrow.");
  for (auto* b : {eHr_, eMn_, eSc_}) { b->setMinimumWidth(42); r2->addWidget(b, 1); }
  r2->addWidget(eAp_);
  r2->addWidget(endBtn);
  connect(endBtn, &QPushButton::clicked, this, &MainWindow::onSetEndsAt);
  auto* r3 = line("Any amount");
  adjMin_ = number(0, 600, " min");
  adjSec_ = number(0, 59, " sec");
  auto* sub = button("Subtract");
  auto* addT = button("Add", "tight");
  addT->setFixedWidth(56);
  r3->addWidget(adjMin_, 1);
  r3->addWidget(adjSec_, 1);
  r3->addWidget(sub);
  r3->addWidget(addT);
  auto amount = [this] { return ((int64_t)adjMin_->value() * 60 + adjSec_->value()) * 1000; };
  connect(sub, &QPushButton::clicked, this, [this, amount] { onAdjust(-amount()); });
  connect(addT, &QPushButton::clicked, this, [this, amount] { onAdjust(amount()); });
  needPart_ << setBtn << endBtn << sub << addT;
  t->addStretch(1);
  tabs->addTab(tp, "Change the time");

  // ---- tab: the stage screen ----
  auto* sp = new QWidget;
  auto* s = column(10);
  s->setContentsMargins(0, 14, 0, 0);
  sp->setLayout(s);
  auto item = [&](const QString& name) { auto* r = row(6); r->addWidget(label(name, "soft"), 1); s->addLayout(r); return r; };
  auto* m1 = item("Shows");
  const char* modes[3] = {"Timer", "Current time", "Both"};
  for (int i = 0; i < 3; ++i) {
    modeBtn_[i] = choice(modes[i]);
    m1->addWidget(modeBtn_[i]);
    connect(modeBtn_[i], &QPushButton::clicked, this, [this, i] { mode_->setCurrentIndex(i); refreshChoices(); });
  }
  auto* m2 = item("Part name");
  const char* shown[2] = {"Shown", "Hidden"};
  for (int i = 0; i < 2; ++i) {
    nameBtn_[i] = choice(shown[i]);
    nameBtn_[i]->setMinimumWidth(88);
    m2->addWidget(nameBtn_[i]);
    connect(nameBtn_[i], &QPushButton::clicked, this, [this, i] { timer_.settings.stageName = i == 0; touched(); saveState(); refresh(); });
  }
  auto* m3 = item("Clock style");
  fmtDash_ = new QComboBox;
  fmtDash_->addItem("1:45 PM", "12");
  fmtDash_->addItem("1:45:30 PM", "12s");
  fmtDash_->addItem("13:45", "24");
  fmtDash_->addItem("13:45:30", "24s");
  fmtDash_->setMinimumWidth(182);
  m3->addWidget(fmtDash_);
  connect(fmtDash_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int i) { fmt_->setCurrentIndex(i); });
  auto* m4 = item("Text size");
  auto* smaller = button(QString::fromUtf8("A \xe2\x88\x92"), "tight");
  auto* bigger = button("A +", "tight");
  smaller->setAccessibleName("Smaller");
  bigger->setAccessibleName("Bigger");
  smaller->setToolTip("Smaller numbers on the stage screen");
  bigger->setToolTip("Bigger numbers on the stage screen. At 100 % they already fill their place. Above that they grow to the edge of the screen, and the smaller lines give way.");
  szVal_ = label("");
  szVal_->setAlignment(Qt::AlignCenter);
  szVal_->setMinimumWidth(58);
  for (auto* b : {smaller, bigger}) b->setFixedWidth(56);
  m4->addWidget(smaller);
  m4->addWidget(szVal_);
  m4->addWidget(bigger);
  connect(smaller, &QPushButton::clicked, this, [this] { size_->setValue(size_->value() - 10); });
  connect(bigger, &QPushButton::clicked, this, [this] { size_->setValue(size_->value() + 10); });
  s->addStretch(1);
  tabs->addTab(sp, "Stage screen");
  return box;
}

// ---- the Settings window (built once, shown from the menus) ----
void MainWindow::buildSettings() {
  auto form = [](const QString& title) { auto* g = new QGroupBox(title); auto* f = new QFormLayout(g); f->setSpacing(10); f->setLabelAlignment(Qt::AlignLeft | Qt::AlignVCenter); return g; };
  auto info = [] { auto* l = new QLabel; l->setObjectName("dim"); l->setWordWrap(true); return l; };
  auto fl = [](QGroupBox* g) { return static_cast<QFormLayout*>(g->layout()); };
  auto line = [&](QGroupBox* g, const QString& name, QWidget* w) {   // the name stands level with its box
    auto* l = new QLabel(name);
    l->setMinimumHeight(36);
    l->setBuddy(w);
    if (auto* n = qobject_cast<QSpinBox*>(w)) n->setAlignment(Qt::AlignLeft);
    fl(g)->addRow(l, w);
  };

  auto* rules = form("Timer rules");
  warn_ = number(0, 60, " min left (the colour changes)");
  auto_ = new QCheckBox("Start the next part by itself when the time is up");
  line(rules, "Warn at", warn_);
  fl(rules)->addRow(auto_);

  auto* stage = form("What the stage screen shows");
  mode_ = new QComboBox;
  mode_->addItems({"Countdown", "Current time only", "Current time and countdown"});
  fmt_ = new QComboBox;
  fmt_->addItem("1:45 PM (hours and minutes)", "12");
  fmt_->addItem("1:45:30 PM (with seconds)", "12s");
  fmt_->addItem("13:45 (24-hour)", "24");
  fmt_->addItem("13:45:30 (24-hour, with seconds)", "24s");
  corner_ = new QCheckBox("With the countdown, also show the time of day in the corner");
  bar_ = new QCheckBox("Show a bar that empties as the time passes");
  line(stage, "Stage screen shows", mode_);
  line(stage, "Time format", fmt_);
  fl(stage)->addRow(corner_);
  fl(stage)->addRow(bar_);

  auto* look = form("Look of the stage screen");
  font_ = new QFontComboBox;
  auto* ownFont = button("Use the timer's own font");
  bold_ = new QCheckBox("Bold numbers");
  size_ = number(20, 200, " % (100 = fills its place by itself)");
  flash_ = new QCheckBox("Flash red with white text when the time is up");
  bgBtn_ = button("");
  normBtn_ = button("");
  warnBtn_ = button("");
  overBtn_ = button("");
  line(look, "Font", font_);
  line(look, "", ownFont);
  line(look, "Text size", size_);
  fl(look)->addRow(bold_);
  fl(look)->addRow(flash_);
  line(look, "Background colour", bgBtn_);
  line(look, "Normal text colour", normBtn_);
  line(look, "Warning colour (from the warn time)", warnBtn_);
  line(look, "Time up (flashing) background", overBtn_);

  auto* link = form("Link with Revival Studio");
  linkChk_ = new QCheckBox("Let Revival Studio send the order of service, controls and message");
  linkPortBox_ = number(1024, 65535);
  linkInfo_ = info();
  fl(link)->addRow(linkChk_);
  line(link, "Port", linkPortBox_);
  fl(link)->addRow(linkInfo_);

  auto* ndi = form("NDI output (the stage picture as an NDI source)");
  ndiChk_ = new QCheckBox("Send the stage picture out over NDI");
  ndiNameBox_ = new QLineEdit("Revival Studio Timer");
  ndiInfo_ = info();
  fl(ndi)->addRow(ndiChk_);
  line(ndi, "NDI name", ndiNameBox_);
  fl(ndi)->addRow(ndiInfo_);

  auto* vid = form("Video from NDI on the stage screen");
  vidMode_ = new QComboBox;
  vidMode_->addItems({"Off", "Behind the timer (dimmed)", "Left half, timer on the right"});
  vidSrc_ = new QComboBox;
  vidInfo_ = info();
  line(vid, "Show video", vidMode_);
  line(vid, "NDI source", vidSrc_);
  fl(vid)->addRow(vidInfo_);

  connect(warn_, qOverload<int>(&QSpinBox::valueChanged), this, &MainWindow::onSettingsChanged);
  for (auto* c : {auto_, corner_, bar_}) connect(c, &QCheckBox::toggled, this, &MainWindow::onSettingsChanged);
  for (auto* c : {mode_, fmt_}) connect(c, qOverload<int>(&QComboBox::currentIndexChanged), this, &MainWindow::onSettingsChanged);
  connect(font_, &QFontComboBox::currentFontChanged, this, [this](const QFont& f) { if (!building_) { look_.font = f.family(); onLookChanged(); } });
  connect(ownFont, &QPushButton::clicked, this, [this] { { QSignalBlocker b(font_); font_->setCurrentFont(QFont(kNumberFont)); } look_.font = kNumberFont; onLookChanged(); });
  connect(size_, qOverload<int>(&QSpinBox::valueChanged), this, &MainWindow::onLookChanged);
  for (auto* c : {bold_, flash_}) connect(c, &QCheckBox::toggled, this, &MainWindow::onLookChanged);
  connect(bgBtn_, &QPushButton::clicked, this, [this] { pickColour(bgBtn_, &Look::bg); });
  connect(normBtn_, &QPushButton::clicked, this, [this] { pickColour(normBtn_, &Look::normal); });
  connect(warnBtn_, &QPushButton::clicked, this, [this] { pickColour(warnBtn_, &Look::warn); });
  connect(overBtn_, &QPushButton::clicked, this, [this] { pickColour(overBtn_, &Look::over); });
  connect(linkChk_, &QCheckBox::toggled, this, [this] { if (!building_) { linkOn_ = linkChk_->isChecked(); applyLink(); saveState(); } });
  connect(linkPortBox_, &QSpinBox::editingFinished, this, [this] { if (!building_ && linkPort_ != linkPortBox_->value()) { linkPort_ = linkPortBox_->value(); applyLink(); saveState(); } });
  connect(ndiChk_, &QCheckBox::toggled, this, [this] { if (!building_) { ndiOn_ = ndiChk_->isChecked(); applyNdi(); saveState(); } });
  connect(ndiNameBox_, &QLineEdit::editingFinished, this, [this] {
    const QString n = ndiNameBox_->text().trimmed().isEmpty() ? QString("Revival Studio Timer") : ndiNameBox_->text().trimmed();
    if (!building_ && n != ndiName_) { ndiName_ = n; applyNdi(); saveState(); }
  });
  connect(vidMode_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this] { if (!building_) { video_.mode = vidMode_->currentIndex(); applyVideo(); saveState(); } });
  connect(vidSrc_, qOverload<int>(&QComboBox::activated), this, [this] { ndiInName_ = vidSrc_->currentData().toString(); applyVideo(); saveState(); });

  dlg_ = new QDialog(this);
  dlg_->setWindowTitle("Settings - Revival Studio Timer");
  dlg_->resize(660, 600);
  auto* dl = new QVBoxLayout(dlg_);
  dl->setContentsMargins(16, 12, 16, 14);
  tabs_ = new QTabWidget;
  tabs_->setDocumentMode(true);
  tabs_->tabBar()->setDrawBase(false);
  auto page = [this](std::initializer_list<QWidget*> ws, const QString& title) {
    auto* w = new QWidget;
    w->setObjectName("page");
    auto* v = new QVBoxLayout(w);
    v->setContentsMargins(0, 8, 0, 8);
    v->setSpacing(12);
    for (auto* x : ws) v->addWidget(x);
    v->addStretch(1);
    auto* sc = new QScrollArea;
    sc->setWidgetResizable(true);
    sc->setFrameShape(QFrame::NoFrame);
    sc->setWidget(w);
    tabs_->addTab(sc, title);
  };
  page({rules, stage}, "Timer and stage");
  page({look}, "Look");
  page({link, ndi, vid}, "Connections");
  dl->addWidget(tabs_);
  auto* close = button("Close");
  connect(close, &QPushButton::clicked, dlg_, &QDialog::hide);
  dl->addWidget(close, 0, Qt::AlignRight);
}

void MainWindow::buildMenus() {
  auto* svc = menuBar()->addMenu("Service");
  svc->addAction("New service", this, &MainWindow::onNewService);
  svc->addAction("Edit the order of service", this, [this] { editBtn_->setChecked(true); });
  svc->addAction("Restart this part", this, &MainWindow::onRestart);
  svc->addSeparator();
  svc->addAction("Quit", this, &QWidget::close);
  auto* sm = menuBar()->addMenu("Stage screen");
  sm->addAction("Show or hide the stage screen", this, &MainWindow::onToggleStage);
  sm->addAction("Identify screens", this, &MainWindow::onIdentify);
  sm->addAction("What the stage screen shows...", this, [this] { showSettings(0); });
  auto* cm = menuBar()->addMenu("Connections");
  cm->addAction("Link with Revival Studio, NDI...", this, [this] { showSettings(2); });
  auto* lm = menuBar()->addMenu("Look");
  lm->addAction("Font, size and colours...", this, [this] { showSettings(1); });
  auto* hm = menuBar()->addMenu("Help");
  hm->addAction("Keys and about", this, [this] {
    QMessageBox::information(this, "Revival Studio Timer",
      "Space: start or pause.\nN: next part.\nP: previous part.\nCtrl+Z: one step back.\nEsc, on the stage screen: hide it.\n\n"
      "The keys also work on the stage screen. While you type in a box, they only type.\n\n"
      "Revival Studio Timer " TIMER_VERSION "\nfor The Revivalists Media\nAdeyemo Raphael and Bawo Raphael Omagbemi\n\n"
      "NDI(R) is a registered trademark of Vizrt Group.\nBarlow font: SIL Open Font License 1.1.");
  });

  // the lights and the clock, at the right of the menus
  auto* corner = new QWidget;
  auto* c = row(12);
  c->setContentsMargins(0, 3, 14, 0);
  corner->setLayout(c);
  stStage_ = label("", "small");
  stLink_ = label("", "small");
  stNdi_ = label("", "small");
  const std::pair<QLabel*, const char*> lights[] = {{stStage_, "Stage screen unplugged"}, {stLink_, "Linked to Revival Studio"}, {stNdi_, "NDI sending"}};
  for (const auto& [l, longest] : lights) {   // room for the longest text, so that no text is ever cut
    l->setTextFormat(Qt::RichText);
    l->setMinimumWidth(QFontMetrics(theme::ui(13, QFont::Normal)).horizontalAdvance(longest) + 24);
    l->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
    c->addWidget(l);
  }
  stClock_ = label("", "clock");
  stClock_->setAlignment(Qt::AlignRight | Qt::AlignVCenter);
  stClock_->setStyleSheet(QString("font-family:\"%1\";font-weight:600;font-size:23px;color:#ffffff;").arg(theme::num(23).family()));
  stClock_->setMinimumWidth(82);
  c->addWidget(stClock_);
  menuBar()->setCornerWidget(corner, Qt::TopRightCorner);
}
