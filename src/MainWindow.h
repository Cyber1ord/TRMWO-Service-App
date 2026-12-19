#pragma once
#include <QElapsedTimer>
#include <QMainWindow>
#include <QPointer>
#include <QJsonObject>
#include "Look.h"
#include "StageWindow.h"
#include "timer_core.hpp"

class QCheckBox;
class QFontComboBox;
class QComboBox;
class QDialog;
class QTabWidget;
class QWidget;
class QHBoxLayout;
class QLabel;
class QLineEdit;
class QPushButton;
class QSpinBox;
class QTableWidget;
class QTableWidgetItem;
class QTimer;
class StageWindow;
class ControlServer;
class NdiOut;
class NdiIn;

class MainWindow : public QMainWindow {
  Q_OBJECT
 public:
  MainWindow();
  ~MainWindow() override;

 protected:
  void closeEvent(QCloseEvent*) override;
  bool eventFilter(QObject*, QEvent*) override;   // Space starts / pauses, whichever button or list has the focus

 private slots:
  void onTick();
  void onStartPause();
  void onNext();
  void onPrev();
  void onRestart();
  void onAdjust(int minutes);
  void onSetHms();
  void onSetEndsAt();
  void syncDashboard();   // the dashboard buttons follow the settings (also when they are changed in Settings or over the API)
  void onAddSection();
  void onRemoveSection();
  void onMoveSection(int dir);
  void onGoSection();
  void onTableEdited(QTableWidgetItem* item);
  void onSettingsChanged();
  void onToggleStage();
  void onCustomAdjust(int sign);
  void onIdentify();
  void applyLink();
  void applyNdi();
  void onLookChanged();
  void populateScreens();
  void showSettings(int tab);

 private:
  void pickColour(QPushButton* b, QColor Look::*field);
  void buildUi();
  void buildMenus();
  void rebuildScreenButtons();
  void moveStage();
  void updateStatus();
  void refreshAll();
  void refreshTable();
  void refreshReadout();
  void loadState();
  void saveState();
  QString dataFile() const;
  int64_t now() const;

  void paintSwatch(QPushButton* b, const QColor& c);
  trmwo::ServiceTimer timer_;
  Look look_;
  QElapsedTimer clock_;
  QTimer* tick_ = nullptr;
  qint64 lastSave_ = 0;
  bool building_ = true;
  bool closing_ = false;
  QString savedScreen_;
  bool linkOn_ = false;   // off until the person turns it on (Connections)
  int linkPort_ = 8765;
  ControlServer* server_ = nullptr;
  NdiOut* ndi_ = nullptr;
  NdiIn* ndiIn_ = nullptr;
  StageVideo video_;
  QString ndiInName_;
  QComboBox* vidSrc_ = nullptr;
  QComboBox* vidMode_ = nullptr;
  QLabel* vidInfo_ = nullptr;
  QTimer* vidTick_ = nullptr;
  void applyVideo();
  void refreshSources();
  bool ndiOn_ = false;
  QString ndiName_ = "Revival Studio Timer";
  QCheckBox* ndiChk_ = nullptr;
  QLineEdit* ndiNameBox_ = nullptr;
  QLabel* ndiInfo_ = nullptr;
  QTimer* ndiTick_ = nullptr;
  QCheckBox* linkChk_ = nullptr;
  QSpinBox* linkPortBox_ = nullptr;
  QLabel* linkInfo_ = nullptr;
  QJsonObject stateJson() const;
  QJsonObject handleApi(const QString& method, const QString& path, const QJsonObject& body, int& status);

  QLabel *section_ = nullptr, *time_ = nullptr, *next_ = nullptr, *total_ = nullptr;
  QPushButton *start_ = nullptr, *stageBtn_ = nullptr;
  QTableWidget* table_ = nullptr;
  QLineEdit *newName_ = nullptr, *message_ = nullptr;
  QSpinBox *hrSet_ = nullptr, *mnSet_ = nullptr, *scSet_ = nullptr, *eHr_ = nullptr, *eMn_ = nullptr, *eSc_ = nullptr;
  QComboBox *eAp_ = nullptr, *fmtDash_ = nullptr;
  QPushButton* modeBtn_[3] = {nullptr, nullptr, nullptr};
  QPushButton* nameBtn_[2] = {nullptr, nullptr};   // section name on the stage screen: Shown / Hidden
  QSpinBox *newMins_ = nullptr, *warn_ = nullptr;
  QCheckBox *auto_ = nullptr, *corner_ = nullptr;
  QSpinBox *adjMin_ = nullptr, *adjSec_ = nullptr, *size_ = nullptr;
  QLabel* szVal_ = nullptr;
  QCheckBox* flash_ = nullptr;
  QFontComboBox* font_ = nullptr;
  QCheckBox* bold_ = nullptr;
  QPushButton *bgBtn_ = nullptr, *normBtn_ = nullptr, *warnBtn_ = nullptr, *overBtn_ = nullptr;
  QComboBox *mode_ = nullptr, *fmt_ = nullptr, *screen_ = nullptr;
  QPointer<StageWindow> stage_;
  QDialog* dlg_ = nullptr;
  QTabWidget* tabs_ = nullptr;
  QWidget* orderEdit_ = nullptr;
  QHBoxLayout* scrLay_ = nullptr;
  QList<QPushButton*> scrBtns_;
  QLabel *stStage_ = nullptr, *stLink_ = nullptr, *stNdi_ = nullptr;
  QString stageSig_, lastReadout_, lastStyle_;
  int cfgVer_ = 0;
};
