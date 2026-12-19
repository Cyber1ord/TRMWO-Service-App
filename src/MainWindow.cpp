#include "MainWindow.h"
#include "StageWindow.h"
#include "ScreenCard.h"
#include "ControlServer.h"
#include "NdiOut.h"
#include "NdiIn.h"
#include <QDir>
#include <QDialog>
#include <QMessageBox>
#include <QAction>
#include <QMenuBar>
#include <QMenu>
#include <QStatusBar>
#include <QTabWidget>
#include <QButtonGroup>
#include <QImage>
#include <QPainter>
#include <QHostAddress>
#include <QNetworkInterface>

#include <algorithm>
#include <utility>
#include <QCoreApplication>
#include <QCheckBox>
#include <QCloseEvent>
#include <QComboBox>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QColorDialog>
#include <QFontComboBox>
#include <QFormLayout>
#include <QGridLayout>
#include <QGroupBox>
#include <QGuiApplication>
#include <QHBoxLayout>
#include <QHeaderView>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QKeySequence>
#include <QLabel>
#include <QApplication>
#include <QKeyEvent>
#include <QAbstractSpinBox>
#include <QPlainTextEdit>
#include <QTextEdit>
#include <QLineEdit>
#include <QPushButton>
#include <QScreen>
#include <QScrollArea>
#include <QShortcut>
#include <QSpinBox>
#include <QStyle>
#include <QStandardPaths>
#include <QTableWidget>
#include <QTimer>
#include <QTime>
#include <QVBoxLayout>
#include <QWidget>

using namespace trmwo;

static const char* kDark =
    "QWidget{background:#0e1319;color:#e7ebf1;font-size:14px;}"
    "QPushButton{background:#1b2431;border:1px solid #3c4c66;border-radius:7px;padding:7px 12px;}"
    "QPushButton:hover{background:#243146;}"
    "QPushButton#go{background:#2fa35d;border-color:#2fa35d;color:#06210f;font-weight:700;}"
    "QPushButton#stop{background:#f2b134;border-color:#f2b134;color:#1a1200;font-weight:700;}"
    "QLineEdit,QSpinBox,QComboBox,QTableWidget{background:#0a0d12;border:1px solid #3c4c66;border-radius:6px;padding:4px;selection-background-color:#2a5bd7;}"
    "QHeaderView::section{background:#141a22;color:#9fb0c8;border:0;padding:4px;}"
    "QGroupBox{border:1px solid #2a3547;border-radius:8px;margin-top:10px;padding-top:12px;}"
    "QGroupBox::title{subcontrol-origin:margin;left:10px;color:#9fb0c8;}";

MainWindow::MainWindow() {
  setWindowTitle("Revival Studio Timer");
  {
    const QRect a = QGuiApplication::primaryScreen()->availableGeometry();
    resize(std::min(1100, a.width() - 40), std::min(720, a.height() - 80));
    move(a.x() + 20, a.y() + 20);
  }
  setStyleSheet(kDark);
  clock_.start();
  buildUi();
  loadState();
  building_ = false;
  refreshAll();
  populateScreens();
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
  connect(qApp, &QGuiApplication::screenAdded, this, &MainWindow::populateScreens);
  connect(qApp, &QGuiApplication::screenRemoved, this, &MainWindow::populateScreens);
  tick_ = new QTimer(this);
  tick_->setInterval(100);
  connect(tick_, &QTimer::timeout, this, &MainWindow::onTick);
  tick_->start();
}

MainWindow::~MainWindow() { delete ndi_; delete ndiIn_; }

int64_t MainWindow::now() const { return clock_.elapsed(); }

QString MainWindow::dataFile() const {
  const QString dir = QStandardPaths::writableLocation(QStandardPaths::AppDataLocation);
  QDir().mkpath(dir);
  return dir + "/timer.json";
}

void MainWindow::buildUi() {
  auto* central = new QWidget;
  auto* root = new QHBoxLayout(central);

  // ---- left: the order of service ----
  auto* left = new QVBoxLayout;
  auto* orderBox = new QGroupBox("Order of service");
  auto* ol = new QVBoxLayout(orderBox);
  table_ = new QTableWidget(0, 2);
  table_->setHorizontalHeaderLabels({"Section", "Minutes"});
  table_->horizontalHeader()->setSectionResizeMode(0, QHeaderView::Stretch);
  table_->horizontalHeader()->setSectionResizeMode(1, QHeaderView::ResizeToContents);
  table_->setSelectionBehavior(QAbstractItemView::SelectRows);
  table_->setSelectionMode(QAbstractItemView::SingleSelection);
  table_->verticalHeader()->setDefaultSectionSize(30);
  ol->addWidget(table_);
  auto* go = new QPushButton("Go to this part");
  ol->addWidget(go);
  orderEdit_ = new QWidget;   // shown by Service > Edit order
  auto* oe = new QVBoxLayout(orderEdit_);
  oe->setContentsMargins(0, 0, 0, 0);
  auto* rowBtns = new QHBoxLayout;
  auto* up = new QPushButton("Up");
  auto* dn = new QPushButton("Down");
  auto* rm = new QPushButton("Remove");
  for (auto* b : {up, dn, rm}) rowBtns->addWidget(b);
  oe->addLayout(rowBtns);
  auto* addRow = new QHBoxLayout;
  newName_ = new QLineEdit;
  newName_->setPlaceholderText("New section, e.g. Testimony");
  newMins_ = new QSpinBox;
  newMins_->setRange(1, 600);
  newMins_->setValue(5);
  newMins_->setSuffix(" min");
  auto* add = new QPushButton("Add");
  addRow->addWidget(newName_, 1);
  addRow->addWidget(newMins_);
  addRow->addWidget(add);
  oe->addLayout(addRow);
  orderEdit_->hide();
  ol->addWidget(orderEdit_);
  total_ = new QLabel;
  total_->setStyleSheet("color:#9fb0c8;");
  ol->addWidget(total_);
  left->addWidget(orderBox, 1);
  root->addLayout(left, 3);

  // ---- right: the running timer, settings, stage window ----
  auto* right = new QVBoxLayout;
  auto* runBox = new QGroupBox("Timer");
  auto* rl = new QVBoxLayout(runBox);
  section_ = new QLabel;
  section_->setStyleSheet("font-size:20px;font-weight:700;color:#f2b134;");
  time_ = new QLabel;
  time_->setAlignment(Qt::AlignCenter);
  time_->setMinimumHeight(120);
  next_ = new QLabel;
  next_->setStyleSheet("color:#9fb0c8;");
  rl->addWidget(section_);
  rl->addWidget(time_);
  rl->addWidget(next_);
  auto* shRow = new QHBoxLayout;   // what the stage screen shows: the timer, the time of day, or both (also in Settings > Stage)
  auto* shL = new QLabel("Stage screen shows");
  shL->setStyleSheet("color:#9fb0c8;");
  shRow->addWidget(shL); shRow->addStretch(1);
  const char* shNames[3] = {"Timer", "Current time", "Both"};
  for (int i = 0; i < 3; ++i) {
    modeBtn_[i] = new QPushButton(shNames[i]); modeBtn_[i]->setCheckable(true); modeBtn_[i]->setMinimumWidth(92);
    shRow->addWidget(modeBtn_[i]);
    connect(modeBtn_[i], &QPushButton::clicked, this, [this, i] { mode_->setCurrentIndex(i); syncDashboard(); });
  }
  rl->addLayout(shRow);
  auto* nmRow = new QHBoxLayout;   // the section name ("Sermon") on the stage screen, NDI and video: shown or hidden
  auto* nmL = new QLabel("Section name on the stage screen");
  nmL->setStyleSheet("color:#9fb0c8;");
  nmRow->addWidget(nmL); nmRow->addStretch(1);
  const char* nmNames[2] = {"Shown", "Hidden"};
  for (int i = 0; i < 2; ++i) {
    nameBtn_[i] = new QPushButton(nmNames[i]); nameBtn_[i]->setCheckable(true); nameBtn_[i]->setMinimumWidth(92); nameBtn_[i]->setFocusPolicy(Qt::NoFocus);
    nmRow->addWidget(nameBtn_[i]);
    connect(nameBtn_[i], &QPushButton::clicked, this, [this, i] { timer_.settings.stageName = (i == 0); syncDashboard(); saveState(); });
  }
  rl->addLayout(nmRow);
  auto* fmRow = new QHBoxLayout;   // how the time of day is written
  auto* fmL = new QLabel("Clock shows");
  fmL->setStyleSheet("color:#9fb0c8;");
  fmtDash_ = new QComboBox;
  fmtDash_->addItem("1:45 PM", "12"); fmtDash_->addItem("1:45:30 PM", "12s"); fmtDash_->addItem("13:45", "24"); fmtDash_->addItem("13:45:30", "24s");
  fmRow->addWidget(fmL); fmRow->addStretch(1); fmRow->addWidget(fmtDash_);
  rl->addLayout(fmRow);
  connect(fmtDash_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this](int i) { fmt_->setCurrentIndex(i); });
  auto* szRow = new QHBoxLayout;   // the stage text size, one click at a time
  auto* szL = new QLabel("Stage text size");
  szL->setStyleSheet("color:#9fb0c8;");
  auto* szMinus = new QPushButton("A -"); auto* szPlus = new QPushButton("A +");
  szMinus->setToolTip("Smaller timer text on the stage screen"); szPlus->setToolTip("Bigger timer text on the stage screen. The text always fits by itself; A+ makes it larger when it leaves room, and stops at the edge of the screen.");
  szVal_ = new QLabel; szVal_->setMinimumWidth(48); szVal_->setAlignment(Qt::AlignCenter);
  for (auto* b : {szMinus, szPlus}) b->setFixedWidth(56);
  szRow->addWidget(szL); szRow->addStretch(1); szRow->addWidget(szMinus); szRow->addWidget(szVal_); szRow->addWidget(szPlus);
  rl->addLayout(szRow);
  connect(szMinus, &QPushButton::clicked, this, [this] { size_->setValue(size_->value() - 10); });
  connect(szPlus, &QPushButton::clicked, this, [this] { size_->setValue(size_->value() + 10); });
  auto* b1 = new QHBoxLayout;
  start_ = new QPushButton("Start");
  start_->setMinimumHeight(44);
  auto* prev = new QPushButton("Previous");
  auto* nxt = new QPushButton("Next");
  auto* restart = new QPushButton("Restart part");
  b1->addWidget(start_, 2);
  b1->addWidget(prev);
  b1->addWidget(nxt);
  b1->addWidget(restart);
  rl->addLayout(b1);
  auto* b2 = new QHBoxLayout;
  auto* m5 = new QPushButton("-5 min");
  auto* m1 = new QPushButton("-1 min");
  auto* p1 = new QPushButton("+1 min");
  auto* p5 = new QPushButton("+5 min");
  for (auto* b : {m5, m1, p1, p5}) b2->addWidget(b);
  rl->addLayout(b2);
  auto* b2b = new QHBoxLayout;
  adjMin_ = new QSpinBox; adjMin_->setRange(0, 600); adjMin_->setSuffix(" min");
  adjSec_ = new QSpinBox; adjSec_->setRange(0, 59); adjSec_->setSuffix(" sec");
  auto* subBtn = new QPushButton("Subtract");
  auto* addBtn = new QPushButton("Add");
  b2b->addWidget(new QLabel("Any amount:"));
  b2b->addWidget(adjMin_); b2b->addWidget(adjSec_); b2b->addWidget(subBtn); b2b->addWidget(addBtn);
  rl->addLayout(b2b);
  connect(subBtn, &QPushButton::clicked, this, [this] { onCustomAdjust(-1); });
  connect(addBtn, &QPushButton::clicked, this, [this] { onCustomAdjust(1); });
  auto* setBox = new QGroupBox("Set the timer");
  auto* sg = new QGridLayout(setBox);
  auto mk = [](int lo, int hi, const QString& suf) { auto* b = new QSpinBox; b->setRange(lo, hi); b->setSuffix(suf); b->setAlignment(Qt::AlignRight); return b; };
  hrSet_ = mk(0, 99, " hr"); mnSet_ = mk(0, 999, " min"); scSet_ = mk(0, 999, " sec");
  mnSet_->setValue(10);
  hrSet_->setToolTip("Leave at 0 when it is under an hour");
  auto* setBtn = new QPushButton("Set time left");
  sg->addWidget(new QLabel("Time left"), 0, 0);
  sg->addWidget(hrSet_, 0, 1); sg->addWidget(mnSet_, 0, 2); sg->addWidget(scSet_, 0, 3); sg->addWidget(setBtn, 0, 4);
  eHr_ = mk(1, 12, ""); eMn_ = mk(0, 59, ""); eSc_ = mk(0, 59, "");
  eAp_ = new QComboBox; eAp_->addItems({"AM", "PM", "24-hour"});
  { const QTime t = QTime::currentTime().addSecs(1800); eHr_->setValue(t.hour() % 12 == 0 ? 12 : t.hour() % 12); eMn_->setValue(t.minute() / 5 * 5); eAp_->setCurrentIndex(t.hour() >= 12 ? 1 : 0); }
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
  auto* endBtn = new QPushButton("Count down to");
  endBtn->setToolTip("The timer counts down to this time of day, for example 1:45 PM. A time that has passed means tomorrow.");
  sg->addWidget(new QLabel("Ends at"), 1, 0);
  sg->addWidget(eHr_, 1, 1); sg->addWidget(eMn_, 1, 2); sg->addWidget(eSc_, 1, 3); sg->addWidget(eAp_, 1, 4);
  sg->addWidget(endBtn, 2, 1, 1, 4);
  rl->addWidget(setBox);
  connect(setBtn, &QPushButton::clicked, this, &MainWindow::onSetHms);
  connect(endBtn, &QPushButton::clicked, this, &MainWindow::onSetEndsAt);
  message_ = new QLineEdit;
  message_->setPlaceholderText("Message to the preacher, e.g. Please wrap up");
  auto* clrMsg = new QPushButton("Clear message");
  connect(clrMsg, &QPushButton::clicked, this, [this] { message_->clear(); });
  auto* b4 = new QHBoxLayout;
  b4->addWidget(message_, 1);
  b4->addWidget(clrMsg);
  rl->addLayout(b4);
  right->addWidget(runBox);

  // ---- output screen: one button per connected screen ----
  auto* outBox = new QGroupBox("Output screen (the stage screen for the preacher)");
  scrLay_ = new QHBoxLayout(outBox);
  screen_ = new QComboBox(outBox);   // keeps the list and the choice; the buttons mirror it
  screen_->hide();
  stageBtn_ = new QPushButton("Show stage screen");
  stageBtn_->setObjectName("go");
  stageBtn_->setMinimumHeight(40);
  auto* idBtn = new QPushButton("Identify");
  idBtn->setMinimumHeight(40);
  connect(idBtn, &QPushButton::clicked, this, &MainWindow::onIdentify);
  connect(screen_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this] { savedScreen_ = screen_->currentData().toString(); saveState(); });
  scrLay_->addStretch(1);
  scrLay_->addWidget(idBtn);
  scrLay_->addWidget(stageBtn_);
  right->addWidget(outBox);

  auto* ruleBox = new QGroupBox("Timer rules");
  auto* fl = new QFormLayout(ruleBox);
  warn_ = new QSpinBox;
  warn_->setRange(0, 60);
  warn_->setSuffix(" min left (colour changes)");
  auto_ = new QCheckBox("Start the next section by itself when time is up");
  fl->addRow("Warn at", warn_);
  fl->addRow(auto_);
  auto* stageSetBox = new QGroupBox("What the stage screen shows");
  auto* fl2 = new QFormLayout(stageSetBox);
  mode_ = new QComboBox;
  mode_->addItems({"Countdown", "Current time only", "Current time and countdown"});
  fmt_ = new QComboBox;
  fmt_->addItem("1:45 PM (hours and minutes)", "12");
  fmt_->addItem("1:45:30 PM (with seconds)", "12s");
  fmt_->addItem("13:45 (24-hour)", "24");
  fmt_->addItem("13:45:30 (24-hour, with seconds)", "24s");
  corner_ = new QCheckBox("With the countdown, also show the time of day in the corner");
  fl2->addRow("Stage screen shows", mode_);
  fl2->addRow("Time format", fmt_);
  fl2->addRow(corner_);

  auto* linkBox = new QGroupBox("Link with Revival Studio");
  auto* kl = new QFormLayout(linkBox);
  linkChk_ = new QCheckBox("Let Revival Studio send the order of service, controls and message");
  linkPortBox_ = new QSpinBox; linkPortBox_->setRange(1024, 65535); linkPortBox_->setValue(8765);
  linkInfo_ = new QLabel; linkInfo_->setWordWrap(true); linkInfo_->setStyleSheet("color:#9fb0c8;");
  kl->addRow(linkChk_);
  kl->addRow("Port", linkPortBox_);
  kl->addRow(linkInfo_);
  connect(linkChk_, &QCheckBox::toggled, this, [this] { if (!building_) { linkOn_ = linkChk_->isChecked(); applyLink(); saveState(); } });
  connect(linkPortBox_, qOverload<int>(&QSpinBox::valueChanged), this, [this] { if (!building_) { linkPort_ = linkPortBox_->value(); applyLink(); saveState(); } });

  auto* ndiBox = new QGroupBox("NDI output (the stage picture as an NDI source)");
  auto* nl = new QFormLayout(ndiBox);
  ndiChk_ = new QCheckBox("Send the stage picture out over NDI");
  ndiNameBox_ = new QLineEdit("Revival Studio Timer");
  ndiInfo_ = new QLabel; ndiInfo_->setWordWrap(true); ndiInfo_->setStyleSheet("color:#9fb0c8;");
  nl->addRow(ndiChk_);
  nl->addRow("NDI name", ndiNameBox_);
  nl->addRow(ndiInfo_);
  connect(ndiChk_, &QCheckBox::toggled, this, [this] { if (!building_) { ndiOn_ = ndiChk_->isChecked(); applyNdi(); saveState(); } });
  connect(ndiNameBox_, &QLineEdit::editingFinished, this, [this] { if (!building_) { ndiName_ = ndiNameBox_->text().trimmed(); if (ndiName_.isEmpty()) ndiName_ = "Revival Studio Timer"; applyNdi(); saveState(); } });

  auto* vidBox = new QGroupBox("Video from NDI on the stage screen");
  auto* vl = new QFormLayout(vidBox);
  vidMode_ = new QComboBox;
  vidMode_->addItems({"Off", "Behind the timer (dimmed)", "Left half, timer on the right"});
  vidSrc_ = new QComboBox;
  vidInfo_ = new QLabel; vidInfo_->setWordWrap(true); vidInfo_->setStyleSheet("color:#9fb0c8;");
  vl->addRow("Show video", vidMode_);
  vl->addRow("NDI source", vidSrc_);
  vl->addRow(vidInfo_);
  connect(vidMode_, qOverload<int>(&QComboBox::currentIndexChanged), this, [this] { if (!building_) { video_.mode = vidMode_->currentIndex(); applyVideo(); saveState(); } });
  connect(vidSrc_, qOverload<int>(&QComboBox::activated), this, [this] { ndiInName_ = vidSrc_->currentData().toString(); applyVideo(); saveState(); });

  auto* lookBox = new QGroupBox("Look of the stage screen");
  auto* ll = new QFormLayout(lookBox);
  font_ = new QFontComboBox;
  bold_ = new QCheckBox("Bold numbers");
  size_ = new QSpinBox; size_->setRange(20, 300); size_->setSuffix(" % (100 = fits the box by itself; more grows into the room, up to the screen edge)");
  flash_ = new QCheckBox("Flash red with white text when the time is up");
  bgBtn_ = new QPushButton; normBtn_ = new QPushButton; warnBtn_ = new QPushButton; overBtn_ = new QPushButton;
  ll->addRow("Font", font_);
  ll->addRow("Text size", size_);
  ll->addRow(bold_);
  ll->addRow(flash_);
  ll->addRow("Background colour", bgBtn_);
  ll->addRow("Normal text colour", normBtn_);
  ll->addRow("Warning colour (from the warn time)", warnBtn_);
  ll->addRow("Over-time (flashing) background", overBtn_);
  connect(font_, &QFontComboBox::currentFontChanged, this, &MainWindow::onLookChanged);
  connect(size_, qOverload<int>(&QSpinBox::valueChanged), this, &MainWindow::onLookChanged);
  connect(bold_, &QCheckBox::toggled, this, &MainWindow::onLookChanged);
  connect(flash_, &QCheckBox::toggled, this, &MainWindow::onLookChanged);
  connect(bgBtn_, &QPushButton::clicked, this, [this] { pickColour(bgBtn_, &Look::bg); });
  connect(normBtn_, &QPushButton::clicked, this, [this] { pickColour(normBtn_, &Look::normal); });
  connect(warnBtn_, &QPushButton::clicked, this, [this] { pickColour(warnBtn_, &Look::warn); });
  connect(overBtn_, &QPushButton::clicked, this, [this] { pickColour(overBtn_, &Look::over); });

  auto* keys = new QLabel("Keys: Space start/pause (whatever has the focus, except while typing in a box), N next, P previous (on this window and on the stage screen). Esc closes the stage screen.");
  keys->setWordWrap(true);
  keys->setStyleSheet("color:#9fb0c8;font-size:12px;");
  right->addWidget(keys);

  // ---- Settings window (built once, shown from the menus) ----
  dlg_ = new QDialog(this);
  dlg_->setWindowTitle("Settings - Revival Studio Timer");
  dlg_->resize(640, 560);
  auto* dl = new QVBoxLayout(dlg_);
  tabs_ = new QTabWidget;
  auto page = [this](std::initializer_list<QWidget*> ws, const QString& title) {
    auto* w = new QWidget; auto* v = new QVBoxLayout(w);
    for (auto* x : ws) v->addWidget(x);
    v->addStretch(1);
    auto* sc = new QScrollArea; sc->setWidgetResizable(true); sc->setFrameShape(QFrame::NoFrame); sc->setWidget(w);
    tabs_->addTab(sc, title);
  };
  page({ruleBox, stageSetBox}, "Timer and stage");
  page({lookBox}, "Look");
  page({linkBox, ndiBox, vidBox}, "Connections");
  dl->addWidget(tabs_);
  auto* closeBtn = new QPushButton("Close");
  connect(closeBtn, &QPushButton::clicked, dlg_, &QDialog::hide);
  dl->addWidget(closeBtn, 0, Qt::AlignRight);
  right->addStretch(1);
  auto* rightBox = new QWidget;
  rightBox->setLayout(right);
  auto* scroll = new QScrollArea;
  scroll->setWidgetResizable(true);
  scroll->setFrameShape(QFrame::NoFrame);
  scroll->setWidget(rightBox);
  root->addWidget(scroll, 5);
  setCentralWidget(central);

  // ---- connections ----
  connect(start_, &QPushButton::clicked, this, &MainWindow::onStartPause);
  connect(nxt, &QPushButton::clicked, this, &MainWindow::onNext);
  connect(prev, &QPushButton::clicked, this, &MainWindow::onPrev);
  connect(restart, &QPushButton::clicked, this, &MainWindow::onRestart);
  connect(m5, &QPushButton::clicked, this, [this] { onAdjust(-5); });
  connect(m1, &QPushButton::clicked, this, [this] { onAdjust(-1); });
  connect(p1, &QPushButton::clicked, this, [this] { onAdjust(1); });
  connect(p5, &QPushButton::clicked, this, [this] { onAdjust(5); });
  connect(add, &QPushButton::clicked, this, &MainWindow::onAddSection);
  connect(newName_, &QLineEdit::returnPressed, this, &MainWindow::onAddSection);
  connect(rm, &QPushButton::clicked, this, &MainWindow::onRemoveSection);
  connect(up, &QPushButton::clicked, this, [this] { onMoveSection(-1); });
  connect(dn, &QPushButton::clicked, this, [this] { onMoveSection(1); });
  connect(go, &QPushButton::clicked, this, &MainWindow::onGoSection);
  connect(table_, &QTableWidget::itemChanged, this, &MainWindow::onTableEdited);
  connect(warn_, qOverload<int>(&QSpinBox::valueChanged), this, &MainWindow::onSettingsChanged);
  connect(auto_, &QCheckBox::toggled, this, &MainWindow::onSettingsChanged);
  connect(corner_, &QCheckBox::toggled, this, &MainWindow::onSettingsChanged);
  connect(mode_, qOverload<int>(&QComboBox::currentIndexChanged), this, &MainWindow::onSettingsChanged);
  connect(fmt_, qOverload<int>(&QComboBox::currentIndexChanged), this, &MainWindow::onSettingsChanged);
  connect(message_, &QLineEdit::textChanged, this, &MainWindow::onSettingsChanged);
  connect(stageBtn_, &QPushButton::clicked, this, &MainWindow::onToggleStage);
  buildMenus();
  stStage_ = new QLabel; stLink_ = new QLabel; stNdi_ = new QLabel;
  for (auto* l : {stStage_, stLink_, stNdi_}) { l->setTextFormat(Qt::RichText); statusBar()->addWidget(l); l->setContentsMargins(8, 0, 14, 0); }

  // keys on this window (ignored while typing in a box)
  qApp->installEventFilter(this);   // Space: see eventFilter
  auto* nk = new QShortcut(QKeySequence(Qt::Key_N), this);
  connect(nk, &QShortcut::activated, this, [this] { if (!qobject_cast<QLineEdit*>(focusWidget())) onNext(); });
  auto* pk = new QShortcut(QKeySequence(Qt::Key_P), this);
  connect(pk, &QShortcut::activated, this, [this] { if (!qobject_cast<QLineEdit*>(focusWidget())) onPrev(); });
}

void MainWindow::populateScreens() {
  QString keep = savedScreen_;
  if (screen_->currentIndex() >= 0) keep = screen_->currentData().toString();
  screen_->blockSignals(true);
  screen_->clear();
  const auto screens = QGuiApplication::screens();
  for (int i = 0; i < screens.size(); ++i) {
    QScreen* s = screens[i];
    QString nm = (s->manufacturer() + " " + s->model()).trimmed();
    if (nm.isEmpty()) nm = s->name();
    QString label = QString("Screen %1: %2 %3x%4").arg(i + 1).arg(nm).arg(s->geometry().width()).arg(s->geometry().height());
    if (s == QGuiApplication::primaryScreen()) label += " (main)";
    screen_->addItem(label, s->name());
  }
  int at = screen_->findData(keep);
  if (at < 0) at = screen_->count() > 1 ? 1 : 0;   // the second screen is usually the stage monitor
  screen_->setCurrentIndex(at);
  screen_->blockSignals(false);
  savedScreen_ = screen_->currentData().toString();
  rebuildScreenButtons();
  if (stage_) moveStage();   // the screen it was on was unplugged, or the list changed: put it on the chosen screen
}

void MainWindow::rebuildScreenButtons() {
  if (!scrLay_) return;
  for (auto* b : scrBtns_) { scrLay_->removeWidget(b); b->deleteLater(); }
  scrBtns_.clear();
  const auto screens = QGuiApplication::screens();
  for (int i = 0; i < screen_->count() && i < screens.size(); ++i) {
    QScreen* sc = screens[i];
    auto* b = new QPushButton(QString("Screen %1\n%2x%3%4").arg(i + 1).arg(sc->geometry().width()).arg(sc->geometry().height()).arg(sc == QGuiApplication::primaryScreen() ? " (main)" : ""));
    b->setCheckable(true);
    b->setChecked(i == screen_->currentIndex());
    b->setMinimumHeight(48);
    b->setStyleSheet("QPushButton:checked{background:#2a6df4;border-color:#2a6df4;color:white;font-weight:600;}");
    connect(b, &QPushButton::clicked, this, [this, i] {
      screen_->setCurrentIndex(i);   // saves the choice
      for (int k = 0; k < scrBtns_.size(); ++k) scrBtns_[k]->setChecked(k == i);
      if (stage_) moveStage();       // already showing: move it there now
    });
    scrLay_->insertWidget(i, b);
    scrBtns_ << b;
  }
}

void MainWindow::moveStage() {
  if (!stage_) return;
  QScreen* target = QGuiApplication::primaryScreen();
  for (QScreen* sc : QGuiApplication::screens()) if (sc->name() == screen_->currentData().toString()) target = sc;
  stage_->showOnScreen(target);
}

void MainWindow::showSettings(int tab) {
  tabs_->setCurrentIndex(tab);
  dlg_->show();
  dlg_->raise();
  dlg_->activateWindow();
}

void MainWindow::buildMenus() {
  auto* svc = menuBar()->addMenu("Service");
  auto* edit = svc->addAction("Edit order of service");
  edit->setCheckable(true);
  connect(edit, &QAction::toggled, this, [this](bool on) { orderEdit_->setVisible(on); });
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
      "Keys: Space start or pause, N next, P previous (also on the stage screen). Esc closes the stage screen.\n\n"
      "Revival Studio Timer\nfor The Revivalists Media\nAdeyemo Raphael and Bawo Raphael Omagbemi\n\nNDI(R) is a registered trademark of Vizrt Group.");
  });
}

void MainWindow::updateStatus() {
  auto dot = [](bool on) { return QString("<span style='color:%1'>&#9679;</span> ").arg(on ? "#3ddc84" : "#5b6477"); };
  QString st = "Stage screen: not showing";
  if (stage_) st = "Stage screen: " + screen_->currentText().section(':', 0, 0) + " - live";
  const bool linkUp = linkOn_ && server_ && server_->listening();
  const QString lk = !linkOn_ ? "Revival Studio link: off" : linkUp ? QString("Revival Studio link: on (port %1)").arg(linkPort_) : "Revival Studio link: port busy";
  const bool nd = ndiOn_ && ndi_ && ndi_->on();
  const QString nt = !ndiOn_ ? "NDI output: off" : nd ? "NDI output: sending" : "NDI output: failed";
  const struct { QLabel* l; QString t; } rows[] = {{stStage_, dot(!stage_.isNull()) + st}, {stLink_, dot(linkUp) + lk}, {stNdi_, dot(nd) + nt}};
  for (const auto& r : rows) if (r.l->text() != r.t) r.l->setText(r.t);
}

void MainWindow::onIdentify() {
  const auto screens = QGuiApplication::screens();
  for (int i = 0; i < screens.size(); ++i) {
    auto* l = new QLabel(QString::number(i + 1), nullptr, Qt::Window | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint | Qt::Tool);
    l->setAttribute(Qt::WA_DeleteOnClose);
    l->setAlignment(Qt::AlignCenter);
    l->setStyleSheet("background:#0a1428;color:#f2b134;font-size:220px;font-weight:800;border:6px solid #f2b134;");
    const QRect g = screens[i]->geometry();
    l->setGeometry(g.x() + g.width() / 2 - 160, g.y() + g.height() / 2 - 160, 320, 320);
    l->show();
    QTimer::singleShot(3000, l, &QLabel::close);
  }
}

void MainWindow::onToggleStage() {
  if (stage_) {
    stage_->close();
    return;
  }
  stage_ = new StageWindow(&timer_, &look_, &video_);
  stage_->setAttribute(Qt::WA_DeleteOnClose);
  connect(stage_, &StageWindow::togglePlay, this, &MainWindow::onStartPause);
  connect(stage_, &StageWindow::nextSection, this, &MainWindow::onNext);
  connect(stage_, &StageWindow::prevSection, this, &MainWindow::onPrev);
  connect(stage_, &StageWindow::closedByUser, this, [this] { stageBtn_->setText("Show stage screen"); stageSig_.clear(); });
  moveStage();
  stageBtn_->setText("Hide stage screen");
}

// ---- actions ----
void MainWindow::onStartPause() { timer_.play(now()); saveState(); refreshAll(); }
void MainWindow::onNext() { timer_.go(timer_.idx + 1, timer_.running, now()); saveState(); refreshAll(); }
void MainWindow::onPrev() { timer_.go(timer_.idx - 1, timer_.running, now()); saveState(); refreshAll(); }
void MainWindow::onRestart() { timer_.go(timer_.idx, false, now()); saveState(); refreshAll(); }
void MainWindow::onAdjust(int minutes) { timer_.adjust((int64_t)minutes * 60000); saveState(); refreshAll(); }

void MainWindow::onCustomAdjust(int sign) {
  const int64_t ms = ((int64_t)adjMin_->value() * 60 + adjSec_->value()) * 1000;
  if (ms == 0) return;
  timer_.adjust(sign * ms);
  saveState();
  refreshAll();
}

void MainWindow::paintSwatch(QPushButton* b, const QColor& c) {
  b->setText(c.name().toUpper());
  const QString fg = c.lightness() > 140 ? "#000" : "#fff";
  b->setStyleSheet(QString("background:%1;color:%2;border:1px solid #888;").arg(c.name(), fg));
}

void MainWindow::pickColour(QPushButton* b, QColor Look::*field) {
  const QColor c = QColorDialog::getColor(look_.*field, this, "Choose a colour");
  if (!c.isValid()) return;
  look_.*field = c;
  paintSwatch(b, c);
  onLookChanged();
}

void MainWindow::onLookChanged() {
  if (building_) return;
  look_.font = font_->currentFont().family();
  look_.sizePct = size_->value();
  if (szVal_) szVal_->setText(QString::number(look_.sizePct) + " %");
  look_.bold = bold_->isChecked();
  look_.flash = flash_->isChecked();
  stageSig_.clear();
  saveState();
  refreshReadout();
  if (stage_) stage_->update();
}

void MainWindow::onSetHms() {
  if (!timer_.setHms(hrSet_->value(), mnSet_->value(), scSet_->value(), now())) {
    for (auto* b : {hrSet_, mnSet_, scSet_}) b->setStyleSheet("border:1px solid #ff5a5a;");
    QTimer::singleShot(1500, this, [this] { for (auto* b : {hrSet_, mnSet_, scSet_}) b->setStyleSheet(""); });
    return;
  }
  saveState();
  refreshAll();
}

void MainWindow::onSetEndsAt() {
  int h = eHr_->value();
  if (eAp_->currentIndex() == 0) h = h % 12;          // 12 AM is 0
  else if (eAp_->currentIndex() == 1) h = h % 12 + 12;   // 12 PM is 12
  const QTime t = QTime::currentTime();
  const int64_t todayMs = ((int64_t)t.hour() * 3600 + t.minute() * 60 + t.second()) * 1000 + t.msec();
  if (!timer_.setEndsAt(h, eMn_->value(), eSc_->value(), todayMs, now())) return;
  saveState();
  refreshAll();
}

void MainWindow::syncDashboard() {   // the dashboard buttons show what the settings say
  const int m = mode_ ? mode_->currentIndex() : 0;
  for (int i = 0; i < 3; ++i) if (modeBtn_[i]) { QSignalBlocker b(modeBtn_[i]); modeBtn_[i]->setChecked(i == m); }
  for (int i = 0; i < 2; ++i) if (nameBtn_[i]) { QSignalBlocker b(nameBtn_[i]); nameBtn_[i]->setChecked((i == 0) == timer_.settings.stageName); }
  if (fmtDash_ && fmt_) { QSignalBlocker b(fmtDash_); fmtDash_->setCurrentIndex(fmt_->currentIndex()); }
}

void MainWindow::onGoSection() {
  const int r = table_->currentRow();
  if (r >= 0) { timer_.go(r, false, now()); saveState(); refreshAll(); }
}

void MainWindow::onAddSection() {
  QString n = newName_->text().trimmed();
  if (n.isEmpty()) return;
  timer_.sections.push_back({ServiceTimer::addId(), n.toStdString(), newMins_->value()});
  newName_->clear();
  if (timer_.sections.size() == 1) timer_.go(0, false, now());
  saveState();
  refreshAll();
}

void MainWindow::onRemoveSection() {
  const int r = table_->currentRow();
  if (r < 0 || r >= (int)timer_.sections.size()) return;
  timer_.sections.erase(timer_.sections.begin() + r);
  if (timer_.sections.empty()) { timer_.idx = 0; timer_.remainMs = 0; timer_.running = false; }
  else if (r < timer_.idx) timer_.idx--;
  else if (r == timer_.idx) timer_.go(std::min(r, (int)timer_.sections.size() - 1), false, now());
  saveState();
  refreshAll();
}

void MainWindow::onMoveSection(int dir) {
  const int r = table_->currentRow(), to = r + dir;
  if (r < 0 || to < 0 || to >= (int)timer_.sections.size()) return;
  std::swap(timer_.sections[r], timer_.sections[to]);
  if (timer_.idx == r) timer_.idx = to;
  else if (timer_.idx == to) timer_.idx = r;
  saveState();
  refreshAll();
  table_->selectRow(to);
}

void MainWindow::onTableEdited(QTableWidgetItem* item) {
  if (building_ || !item) return;
  const int r = item->row();
  if (r < 0 || r >= (int)timer_.sections.size()) return;
  auto& s = timer_.sections[r];
  if (item->column() == 0) {
    s.name = item->text().trimmed().toStdString();
  } else {
    bool ok = false;
    int m = item->text().toInt(&ok);
    if (!ok) m = s.mins;
    m = std::max(1, std::min(600, m));
    const int old = s.mins;
    s.mins = m;
    if (r == timer_.idx && !timer_.running && timer_.remainMs == (int64_t)old * 60000) timer_.remainMs = (int64_t)m * 60000;   // not started yet: use the new length
  }
  saveState();
  refreshAll();
}

void MainWindow::onSettingsChanged() {
  if (building_) return;
  auto& s = timer_.settings;
  s.warnMin = warn_->value();
  s.autoNext = auto_->isChecked();
  s.stageClock = corner_->isChecked();
  s.stageMode = mode_->currentIndex() == 1 ? StageMode::Clock : mode_->currentIndex() == 2 ? StageMode::Both : StageMode::Countdown;
  s.clockFmt = fmt_->currentData().toString().toStdString();
  s.message = message_->text().toStdString();
  syncDashboard();
  stageSig_.clear();   // redraw the stage screen now
  saveState();
  refreshReadout();
}

void MainWindow::onTick() {
  timer_.tick(now());
  if (video_.mode > 0 && ndiIn_) video_.img = ndiIn_->frame();
  refreshReadout();
  if (stage_) {   // repaint only when something shows differently (or every picture when NDI video is on)
    const QString sig = QString::number(timer_.remainMs / 1000) + "|" + QString::number(timer_.idx) + "|" + QString::number(QTime::currentTime().second()) + "|" + QString::number((int)timer_.state()) + "|" + QString::number(flashRed(look_, timer_.state() == TimerState::Over));
    if (video_.mode > 0 || sig != stageSig_) { stageSig_ = sig; stage_->update(); }
  }
  updateStatus();
  const qint64 w = QDateTime::currentMSecsSinceEpoch();
  if (timer_.running && w - lastSave_ > 5000) saveState();   // so a restart can pick a running timer up again
}

// ---- showing it ----
void MainWindow::refreshAll() {
  stageSig_.clear();
  refreshTable();
  refreshReadout();
}

void MainWindow::refreshTable() {
  building_ = true;
  const int keep = table_->currentRow();
  table_->setRowCount((int)timer_.sections.size());
  int total = 0;
  for (int i = 0; i < (int)timer_.sections.size(); ++i) {
    const auto& s = timer_.sections[i];
    auto* a = new QTableWidgetItem(QString::fromStdString(s.name));
    auto* b = new QTableWidgetItem(QString::number(s.mins));
    b->setTextAlignment(Qt::AlignCenter);
    if (i == timer_.idx) {
      for (auto* it : {a, b}) { it->setBackground(QColor("#1d3a6b")); it->setForeground(QColor("#ffffff")); }
      a->setText(QString::fromUtf8("▶ ") + a->text());
    }
    table_->setItem(i, 0, a);
    table_->setItem(i, 1, b);
    total += s.mins;
  }
  if (keep >= 0 && keep < table_->rowCount()) table_->selectRow(keep);
  total_->setText(QString("%1 sections, %2 min in all (%3 h %4 min)").arg(timer_.sections.size()).arg(total).arg(total / 60).arg(total % 60));
  building_ = false;
}

void MainWindow::refreshReadout() {
  const Section* c = timer_.current();
  const auto st = timer_.state();
  const bool over = st == TimerState::Over, red = flashRed(look_, over);
  const QString colour = (over ? (look_.flash ? QColor("#ffffff") : look_.over) : st == TimerState::Warn ? look_.warn : look_.normal).name();
  // the readout shows what the stage screen shows: the countdown, the time of day, or both
  const QTime nowT = QTime::currentTime();
  const QString count = c ? QString::fromStdString(ServiceTimer::shown(timer_.remainMs)) : QStringLiteral("--:--");
  const QString clk = QString::fromStdString(ServiceTimer::clockText(nowT.hour(), nowT.minute(), nowT.second(), timer_.settings.clockFmt));
  const StageMode sm = timer_.settings.stageMode;
  const QString txt = sm == StageMode::Clock ? clk : sm == StageMode::Both ? count + QStringLiteral(" | ") + clk : count;
  if (txt != lastReadout_) {
    lastReadout_ = txt;
    time_->setTextFormat(Qt::PlainText);
    time_->setText(sm == StageMode::Both ? count + QStringLiteral("\n") + clk : txt);
  }
  const QString sty = QString("font-size:%5px;font-weight:%1;font-family:'%2';color:%3;background:%4;border-radius:10px;").arg(look_.bold ? 800 : 400).arg(look_.font, colour, (red ? look_.over : look_.bg).name()).arg(sm == StageMode::Both ? 56 : sm == StageMode::Clock ? 64 : (timer_.remainMs < 0 ? 56 : 92));   // TIME UP is twice as wide as 05:00: smaller so it fits
  if (sty != lastStyle_) { lastStyle_ = sty; time_->setStyleSheet(sty); }   // restyling is slow: only when something really changed
  const QString secTxt = c ? QString("%1. %2").arg(timer_.idx + 1).arg(QString::fromStdString(c->name)) : QStringLiteral("No sections");
  if (section_->text() != secTxt) section_->setText(secTxt);
  const Section* n = timer_.next();
  const QString nxTxt = (!c ? QStringLiteral("Add the order of service on the left") : n ? QString("Next: %1 (%2 min)").arg(QString::fromStdString(n->name)).arg(n->mins) : QStringLiteral("Last section"));
  if (next_->text() != nxTxt) next_->setText(nxTxt);
  const bool started = c && timer_.remainMs != (int64_t)c->mins * 60000;
  const QString stTxt = timer_.running ? "Pause" : started ? "Resume" : "Start";
  if (start_->text() != stTxt) {
    start_->setText(stTxt);
    start_->setObjectName(timer_.running ? "stop" : "go");
    start_->style()->unpolish(start_);
    start_->style()->polish(start_);
  }
}

// ---- keeping it ----
void MainWindow::saveState() {
  lastSave_ = QDateTime::currentMSecsSinceEpoch();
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
  o["message"] = QString::fromStdString(st.message);
  QJsonObject lk;
  lk["font"] = look_.font; lk["size"] = look_.sizePct; lk["bold"] = look_.bold; lk["flash"] = look_.flash;
  lk["bg"] = look_.bg.name(); lk["normal"] = look_.normal.name(); lk["warn"] = look_.warn.name(); lk["over"] = look_.over.name();
  o["look"] = lk;
  o["screen"] = savedScreen_;
  o["cfgVer"] = 3;
  o["linkOn"] = linkOn_;
  o["ndiOn"] = ndiOn_;
  o["vidMode"] = video_.mode;
  o["vidSrc"] = ndiInName_;
  o["ndiName"] = ndiName_;
  o["linkPort"] = linkPort_;
  o["idx"] = timer_.idx;
  o["remainMs"] = (double)timer_.remainMs;
  o["running"] = timer_.running;
  o["savedAt"] = (double)lastSave_;
  QFile f(dataFile());
  if (f.open(QIODevice::WriteOnly | QIODevice::Truncate)) f.write(QJsonDocument(o).toJson(QJsonDocument::Compact));
}

void MainWindow::loadState() {
  QFile f(dataFile());
  if (f.open(QIODevice::ReadOnly)) {
    const QJsonObject o = QJsonDocument::fromJson(f.readAll()).object();
    savedScreen_ = o["screen"].toString();
    cfgVer_ = o["cfgVer"].toInt(0);
    linkOn_ = o["linkOn"].toBool(false);
    ndiOn_ = o["ndiOn"].toBool(false);
    if (cfgVer_ < 2) { linkOn_ = false; ndiOn_ = false; cfgVer_ = 2; }   // one-time: link and NDI start off for everyone
    video_.mode = std::max(0, std::min(2, o["vidMode"].toInt(0)));
    ndiInName_ = o["vidSrc"].toString();
    ndiName_ = o["ndiName"].toString("Revival Studio Timer");
    linkPort_ = std::max(1024, std::min(65535, o["linkPort"].toInt(8765)));
    const QJsonObject lk = o["look"].toObject();
    if (!lk.isEmpty()) {
      look_.font = lk["font"].toString(look_.font);
      look_.sizePct = std::max(20, std::min(200, lk["size"].toInt(100)));
      look_.bold = lk["bold"].toBool(true);
      look_.flash = lk["flash"].toBool(true);
      for (auto [key, f] : {std::pair<const char*, QColor Look::*>{"bg", &Look::bg}, {"normal", &Look::normal}, {"warn", &Look::warn}, {"over", &Look::over}}) {
        const QColor c(lk[key].toString());
        if (c.isValid()) look_.*f = c;
      }
    }
    if (cfgVer_ < 3) { if (look_.over == QColor("#ff5a5a")) look_.over = QColor("#d40000"); cfgVer_ = 3; }   // one-time: a proper red for the flashing background
    const QJsonArray arr = o["sections"].toArray();
    if (!arr.isEmpty()) {
      timer_.sections.clear();
      for (const auto& v : arr) {
        const QJsonObject s = v.toObject();
        QString id = s["id"].toString();
        timer_.sections.push_back({id.isEmpty() ? ServiceTimer::addId() : id.toStdString(), s["name"].toString().toStdString(), std::max(1, std::min(600, s["mins"].toInt(5)))});
      }
      auto& st = timer_.settings;
      st.warnMin = o["warnMin"].toInt(2);
      st.autoNext = o["autoNext"].toBool(false);
      const QString sm = o["stageMode"].toString();
      st.stageMode = sm == "clock" ? StageMode::Clock : sm == "both" ? StageMode::Both : StageMode::Countdown;
      st.clockFmt = o["clockFmt"].toString("12").toStdString();
      st.stageClock = o["stageClock"].toBool(true);
      st.stageName = o["stageName"].toBool(true);
      st.message = o["message"].toString().toStdString();
      timer_.restore(o["idx"].toInt(0), (int64_t)o["remainMs"].toDouble(0), o["running"].toBool(false), (int64_t)o["savedAt"].toDouble(0),
                     QDateTime::currentMSecsSinceEpoch(), now());
    }
  }
  vidMode_->setCurrentIndex(video_.mode);
  ndiChk_->setChecked(ndiOn_);
  ndiNameBox_->setText(ndiName_);
  linkChk_->setChecked(linkOn_);
  linkPortBox_->setValue(linkPort_);
  font_->setCurrentFont(QFont(look_.font));
  size_->setValue(look_.sizePct);
  if (szVal_) szVal_->setText(QString::number(look_.sizePct) + " %");
  bold_->setChecked(look_.bold);
  flash_->setChecked(look_.flash);
  paintSwatch(bgBtn_, look_.bg); paintSwatch(normBtn_, look_.normal); paintSwatch(warnBtn_, look_.warn); paintSwatch(overBtn_, look_.over);
  const auto& st = timer_.settings;
  warn_->setValue(st.warnMin);
  auto_->setChecked(st.autoNext);
  corner_->setChecked(st.stageClock);
  mode_->setCurrentIndex(st.stageMode == StageMode::Clock ? 1 : st.stageMode == StageMode::Both ? 2 : 0);
  const int fi = fmt_->findData(QString::fromStdString(st.clockFmt));
  fmt_->setCurrentIndex(fi < 0 ? 0 : fi);
  message_->setText(QString::fromStdString(st.message));
  syncDashboard();
}

void MainWindow::closeEvent(QCloseEvent* e) {
  saveState();
  if (stage_) stage_->close();
  if (closing_) { QMainWindow::closeEvent(e); return; }
  // the closing screen, then the app ends
  closing_ = true;
  e->ignore();
  hide();
  auto* card = new ScreenCard(ScreenCard::Closing);
  card->show();
  QTimer::singleShot(3200, qApp, &QCoreApplication::quit);
}

// ---- the link with Revival Studio ----
void MainWindow::applyLink() {
  if (!server_) return;
  if (!linkOn_) { server_->stop(); linkInfo_->setText("The link is off."); return; }
  if (!server_->listen((quint16)linkPort_)) { linkInfo_->setText("The port is busy. Pick another port, or close the other program using it."); return; }
  QStringList ips;
  for (const QHostAddress& a : QNetworkInterface::allAddresses())
    if (a.protocol() == QAbstractSocket::IPv4Protocol && !a.isLoopback()) ips << QString("http://%1:%2").arg(a.toString()).arg(linkPort_);
  linkInfo_->setText(QString("Type this address in Revival Studio (on this PC: http://127.0.0.1:%1). On another PC use one of: %2. Revival Studio sends, this Timer follows. Windows may ask once to allow the network.")
                         .arg(linkPort_).arg(ips.join("   ")));
}

QJsonObject MainWindow::stateJson() const {
  QJsonObject o;
  QJsonArray arr;
  for (const auto& s : timer_.sections) arr.append(QJsonObject{{"id", QString::fromStdString(s.id)}, {"name", QString::fromStdString(s.name)}, {"mins", s.mins}});
  o["ok"] = true;
  o["app"] = "Revival Studio Timer";
  o["sections"] = arr;
  o["idx"] = timer_.idx;
  o["remainMs"] = (double)timer_.remainMs;
  o["running"] = timer_.running;
  const auto st = timer_.state();
  o["state"] = st == TimerState::Over ? "over" : st == TimerState::Warn ? "warn" : st == TimerState::Run ? "run" : st == TimerState::Ready ? "ready" : "idle";
  o["message"] = QString::fromStdString(timer_.settings.message);
  o["text"] = QString::fromStdString(ServiceTimer::fmt(timer_.remainMs));
  o["display"] = QString::fromStdString(ServiceTimer::shown(timer_.remainMs));   // what the screens show (TIME UP when over)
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
  if (method == "GET" && path == "/api/state") return stateJson();
  if (method != "POST") return fail(404, "not found");
  if (path == "/api/order") {
    const QJsonValue v = body["sections"];
    if (!v.isArray()) return fail(400, "sections must be a list");
    std::vector<Section> ns;
    for (const auto& x : v.toArray()) {
      const QJsonObject s = x.toObject();
      const QString nm = s["name"].toString().trimmed();
      if (nm.isEmpty()) continue;
      QString id = s["id"].toString();
      ns.push_back({id.isEmpty() ? ServiceTimer::addId() : id.toStdString(), nm.toStdString(), std::max(1, std::min(600, s["mins"].toInt(5)))});
    }
    timer_.applyOrder(ns, now());
    saveState(); refreshAll();
    return stateJson();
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
    message_->setText(body["text"].toString());   // saves and redraws through the box
    return stateJson();
  }
  if (path == "/api/cmd") {
    const QString c = body["cmd"].toString();
    if (c == "start") { if (!timer_.running) onStartPause(); }
    else if (c == "pause") { if (timer_.running) onStartPause(); }
    else if (c == "toggle") onStartPause();
    else if (c == "next") onNext();
    else if (c == "prev") onPrev();
    else if (c == "restart") onRestart();
    else if (c == "go") { timer_.go(body["index"].toInt(timer_.idx), body["run"].toBool(false), now()); saveState(); refreshAll(); }
    else if (c == "sync") {   // RS sends exactly where it is: part, time left, running
      timer_.go(body["index"].toInt(timer_.idx), body["running"].toBool(false), now());
      timer_.remainMs = (int64_t)body["remainMs"].toDouble((double)timer_.remainMs);
      timer_.autoFired = timer_.remainMs <= 0;
      saveState(); refreshAll();
    }
    else if (c == "adjust") { timer_.adjust((int64_t)body["ms"].toDouble(0)); saveState(); refreshAll(); }
    else if (c == "set") { if (!timer_.setFrom(body["text"].toString().toStdString(), now())) return fail(400, "bad time"); saveState(); refreshAll(); }
    else return fail(400, "unknown command");
    return stateJson();
  }
  return fail(404, "not found");
}

void MainWindow::applyNdi() {
  if (!ndi_) return;
  if (!ndiOn_) { ndi_->stop(); ndiTick_->stop(); ndiInfo_->setText("NDI output is off."); return; }
  if (!ndi_->start(ndiName_)) { ndiTick_->stop(); ndiInfo_->setText(ndi_->why()); return; }
  ndiTick_->start();
  ndiInfo_->setText(QString("Sending \"%1\" (1280x720). In Revival Studio: Add input, then NDI, then pick it. NDI(R) is a registered trademark of Vizrt Group.").arg(ndiName_));
}

void MainWindow::applyVideo() {
  if (!ndiIn_) return;
  if (video_.mode == 0) {
    ndiIn_->stop(); vidTick_->stop(); video_.img = QImage();
    vidInfo_->setText("Off. Pick a layout to show an NDI video, for example the Revival Studio program, on the stage screen.");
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
    vidSrc_->blockSignals(true);
    vidSrc_->clear();
    for (const QString& n : names) vidSrc_->addItem(n, n);
    const int at = vidSrc_->findData(ndiInName_);
    vidSrc_->setCurrentIndex(at);   // -1 shows nothing until one is picked
    vidSrc_->blockSignals(false);
  }
  vidInfo_->setText(QString("%1 source(s) found. %2").arg(names.size()).arg(ndiInName_.isEmpty() ? "Pick one above." : "Status: " + ndiIn_->state()));
}

// Space starts / pauses the timer, whichever button, list or box has the focus. Only while typing in a text or number box it stays a space.
bool MainWindow::eventFilter(QObject* o, QEvent* e) {
  if (e->type() == QEvent::KeyPress) {
    auto* k = static_cast<QKeyEvent*>(e);
    if (k->key() == Qt::Key_Space && k->modifiers() == Qt::NoModifier && QApplication::activeWindow() == this) {
      QWidget* f = QApplication::focusWidget();
      const bool typing = f && (qobject_cast<QLineEdit*>(f) || qobject_cast<QAbstractSpinBox*>(f) || qobject_cast<QTextEdit*>(f) || qobject_cast<QPlainTextEdit*>(f) ||
                                (qobject_cast<QComboBox*>(f) && static_cast<QComboBox*>(f)->isEditable()));
      if (!typing) { if (!k->isAutoRepeat()) onStartPause(); return true; }
    }
  }
  return QMainWindow::eventFilter(o, e);
}
