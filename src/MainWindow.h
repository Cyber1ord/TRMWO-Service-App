#pragma once
#include <QElapsedTimer>
#include <QMainWindow>
#include <QPointer>
#include <QJsonObject>
#include <QScreen>
#include "Look.h"
#include "StageWindow.h"
#include "screen_find.hpp"
#include "service_plan.hpp"
#include "timer_core.hpp"

class QCheckBox;
class QFontComboBox;
class QComboBox;
class QDialog;
class QFrame;
class QTabWidget;
class QWidget;
class QHBoxLayout;
class QLabel;
class QLineEdit;
class QListWidget;
class QPushButton;
class QSpinBox;
class QStackedWidget;
class QTimeEdit;
class QTimer;
class StageWindow;
class ControlServer;
class NdiOut;
class NdiIn;
class KeyButton;
class ServiceStrip;
class StagePreview;

class MainWindow : public QMainWindow {
  Q_OBJECT
 public:
  MainWindow();
  ~MainWindow() override;
  enum StageState { StageHidden, StageLive, StageLost };   // Lost: it should be showing, but its screen is unplugged
  StageState stageState() const;

 protected:
  void closeEvent(QCloseEvent*) override;
  void resizeEvent(QResizeEvent*) override;
  bool eventFilter(QObject*, QEvent*) override;   // the keys (Space, N, P, Ctrl+Z), and the mouse wheel over boxes

 private slots:
  void onTick();
  void onStartPause();
  void onNext();
  void onPrev();
  void onRestart();
  void onNewService();
  void onUndo();
  void onGo();
  void onAdjust(int64_t ms);
  void onSetHms();
  void onSetEndsAt();
  void onAddPart();
  void onRemovePart();
  void onMovePart(int dir);
  void onRenamePart();
  void onPartMinutes(int mins);
  void onSelectPart();
  void onPlanEdited();
  void onQuickEdited();
  void onSettingsChanged();
  void onLookChanged();
  void onToggleStage();
  void onIdentify();
  void onScreensChanged();
  void applyLink();
  void applyNdi();
  void showSettings(int tab);

 private:
  // building the window
  void buildUi();
  QWidget* buildTop();
  QWidget* buildOrder();
  QWidget* buildCentre();
  QWidget* buildRight();
  void buildSettings();
  void buildMenus();
  // showing it
  void refresh(bool force = true);   // everything that can have changed
  void refreshList(const trmwo::Plan& p);
  void refreshStatus();
  void refreshChoices();              // the buttons that show what is chosen
  void fillEdit();                    // the boxes under the list, for the chosen part
  void setEditing(bool on);
  void sendMessage(const QString& text);
  // the stage screen
  void rebuildScreenButtons();
  void chooseScreen(int i);
  int wantedScreen() const;           // which connected screen is the chosen one, -1 = it is not there, or that is not certain (see findScreen)
  int offeredScreen() const;          // the wanted one, else the usual one (the second screen)
  int screenNo(const QScreen* s);     // its number. A screen keeps its number while others are unplugged and plugged in
  void placeStage(bool byHand = false);
  // keeping it
  void loadState();
  void saveState();
  QString dataFile() const;
  int64_t now() const;                // for the countdown: never jumps when the PC's clock is set
  static int64_t wall();              // the time of day
  int64_t plannedStart() const;
  QString tod(int64_t wall) const;    // a time of day, the way the user chose
  void touched();                     // the user did something, or the timer runs
  static bool typing(bool letters);   // is the keyboard in a box where text is typed?
  void pickColour(QPushButton* b, QColor Look::*field);
  void paintSwatch(QPushButton* b, const QColor& c);
  void applyVideo();
  void refreshSources();
  QJsonObject stateJson() const;
  QJsonObject handleApi(const QString& method, const QString& path, const QJsonObject& body, int& status);

  trmwo::ServiceTimer timer_;
  trmwo::ServiceLog log_, undoLog_;
  std::string undoMessage_;
  Look look_;
  QElapsedTimer clock_;
  QTimer* tick_ = nullptr;
  qint64 lastSave_ = 0, activeAt_ = 0;
  int64_t clockBase_ = 0;             // the time of day when clock_ was 0. It moves only when the PC's clock is set
  bool building_ = true, closing_ = false, awake_ = false;
  int planMin_ = -1;                  // planned start, minutes after midnight. -1 = none
  int cfgVer_ = 0;
  QString sig_, listSig_;

  // the link, NDI and video
  bool linkOn_ = false;               // off until the person turns it on (Connections)
  int linkPort_ = 8765;
  qint64 heardAt_ = 0;                // when Revival Studio last sent something
  QString lastRsMessage_;             // it sends its message again with every sync: only a new text counts
  ControlServer* server_ = nullptr;
  NdiOut* ndi_ = nullptr;
  NdiIn* ndiIn_ = nullptr;
  StageVideo video_;
  QString ndiInName_;
  bool ndiOn_ = false;
  QString ndiName_ = "Revival Studio Timer";
  QTimer *ndiTick_ = nullptr, *vidTick_ = nullptr;

  // the stage screen
  QPointer<StageWindow> stage_;
  bool stageOn_ = false;              // it should be showing
  QPointer<QScreen> want_;            // the chosen screen, while it is connected
  QString wantName_, wantModel_;      // what it is called. Kept when it is unplugged, so the picture can go back to it
  std::vector<trmwo::ScreenId> beside_;   // the other screens that were connected while it was there
  int wantNo_ = 0;                    // its number
  QStringList numbers_;               // every screen seen so far: the first has number 1

  // the window
  QLabel *stStage_ = nullptr, *stLink_ = nullptr, *stNdi_ = nullptr, *stClock_ = nullptr;
  QWidget *left_ = nullptr, *right_ = nullptr;
  ServiceStrip* strip_ = nullptr;
  QLabel *endBig_ = nullptr, *endSmall_ = nullptr;
  QListWidget* list_ = nullptr;
  QLabel* total_ = nullptr;
  QPushButton *editBtn_ = nullptr, *goBtn_ = nullptr, *upBtn_ = nullptr, *downBtn_ = nullptr, *removeBtn_ = nullptr;
  QWidget* editBox_ = nullptr;
  QString editId_;                    // the part whose name and minutes are in the boxes
  QLineEdit *editName_ = nullptr, *newName_ = nullptr;
  QSpinBox *editMins_ = nullptr, *newMins_ = nullptr;
  QCheckBox* planOn_ = nullptr;
  QTimeEdit* planTime_ = nullptr;
  QStackedWidget* viewHead_ = nullptr;
  QLabel *viewTitle_ = nullptr, *lostText_ = nullptr;
  QHBoxLayout *scrRow_ = nullptr, *otherRow_ = nullptr;
  QList<QPushButton*> scrBtns_, otherBtns_;
  QPushButton* stageBtn_ = nullptr;
  StagePreview* preview_ = nullptr;
  QLabel *infoLeft_ = nullptr, *infoMid_ = nullptr, *infoRight_ = nullptr;
  KeyButton *prevBtn_ = nullptr, *startBtn_ = nullptr, *nextBtn_ = nullptr;
  QList<QWidget*> needPart_;          // the buttons that do nothing while the order of service is empty
  QFrame* undoBar_ = nullptr;
  QLabel* undoText_ = nullptr;
  QPushButton* undoBtn_ = nullptr;
  QPushButton* quickEditBtn_ = nullptr;
  QStackedWidget* quickPages_ = nullptr;
  QPushButton* quickBtn_[4] = {nullptr, nullptr, nullptr, nullptr};
  QLineEdit* quickEdit_[4] = {nullptr, nullptr, nullptr, nullptr};
  QString quick_[4] = {"Please wrap up", "5 minutes left", "Altar call now", "Hold the mic closer"};
  QLineEdit* draft_ = nullptr;
  QPushButton *sendBtn_ = nullptr, *clearBtn_ = nullptr;
  QLabel* liveText_ = nullptr;
  QSpinBox *hrSet_ = nullptr, *mnSet_ = nullptr, *scSet_ = nullptr, *eHr_ = nullptr, *eMn_ = nullptr, *eSc_ = nullptr, *adjMin_ = nullptr, *adjSec_ = nullptr;
  QComboBox *eAp_ = nullptr, *fmtDash_ = nullptr;
  QPushButton* modeBtn_[3] = {nullptr, nullptr, nullptr};
  QPushButton* nameBtn_[2] = {nullptr, nullptr};
  QLabel* szVal_ = nullptr;

  // the Settings window
  QDialog* dlg_ = nullptr;
  QTabWidget* tabs_ = nullptr;
  QSpinBox *warn_ = nullptr, *size_ = nullptr, *linkPortBox_ = nullptr;
  QCheckBox *auto_ = nullptr, *corner_ = nullptr, *bar_ = nullptr, *flash_ = nullptr, *bold_ = nullptr, *linkChk_ = nullptr, *ndiChk_ = nullptr;
  QComboBox *mode_ = nullptr, *fmt_ = nullptr, *vidSrc_ = nullptr, *vidMode_ = nullptr;
  QFontComboBox* font_ = nullptr;
  QPushButton *bgBtn_ = nullptr, *normBtn_ = nullptr, *warnBtn_ = nullptr, *overBtn_ = nullptr;
  QLineEdit* ndiNameBox_ = nullptr;
  QLabel *linkInfo_ = nullptr, *ndiInfo_ = nullptr, *vidInfo_ = nullptr;
};
