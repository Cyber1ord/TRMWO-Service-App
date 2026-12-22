#include "Theme.h"
#include <QApplication>
#include <QFontDatabase>
#include <QMap>
#include <QPalette>
#include <utility>

namespace theme {

// Windows can know the Medium and SemiBold files under a family name of their own ("Barlow Medium"), Linux under "Barlow".
// So the name that this PC really uses is asked for each file, and never guessed.
static QMap<int, QString> uiFam, numFam;

static void add(QMap<int, QString>& m, int weight, const char* file, const char* fallback) {
  const int id = QFontDatabase::addApplicationFont(file);
  const QStringList f = id < 0 ? QStringList() : QFontDatabase::applicationFontFamilies(id);
  m[weight] = f.isEmpty() ? QString(fallback) : f.first();
}

void prepare() {
  if (!uiFam.isEmpty()) return;
  // one look on every PC, whatever style and colours Windows itself is set to
  QApplication::setStyle("Fusion");
  QPalette p;
  const std::pair<QPalette::ColorRole, const char*> colours[] = {{QPalette::Window, "#0c1015"}, {QPalette::WindowText, "#e7ebf1"}, {QPalette::Base, "#090c11"}, {QPalette::AlternateBase, "#10151c"}, {QPalette::Text, "#e7ebf1"},
                                                                 {QPalette::Button, "#1a212b"}, {QPalette::ButtonText, "#e7ebf1"}, {QPalette::BrightText, "#ffffff"}, {QPalette::Highlight, "#2a6df4"}, {QPalette::HighlightedText, "#ffffff"},
                                                                 {QPalette::ToolTipBase, "#e7ebf1"}, {QPalette::ToolTipText, "#0c1015"}, {QPalette::Link, "#8cc2ff"}, {QPalette::PlaceholderText, "#8b95a4"}};
  for (const auto& [role, c] : colours) p.setColor(role, QColor(c));
  for (const auto role : {QPalette::WindowText, QPalette::Text, QPalette::ButtonText}) p.setColor(QPalette::Disabled, role, QColor("#7d899a"));
  QApplication::setPalette(p);
  add(uiFam, QFont::Normal, ":/fonts/Barlow-Regular.ttf", "Segoe UI");
  add(uiFam, QFont::Medium, ":/fonts/Barlow-Medium.ttf", "Segoe UI");
  add(uiFam, QFont::DemiBold, ":/fonts/Barlow-SemiBold.ttf", "Segoe UI");
  add(uiFam, QFont::Bold, ":/fonts/Barlow-Bold.ttf", "Segoe UI");
  add(numFam, QFont::DemiBold, ":/fonts/BarlowCondensed-SemiBold.ttf", "Arial Narrow");
  add(numFam, QFont::Bold, ":/fonts/BarlowCondensed-Bold.ttf", "Arial Narrow");
}

static QFont make(const QMap<int, QString>& m, int px, QFont::Weight w) {
  QFont f(m.value(w, m.isEmpty() ? QString("Segoe UI") : m.last()));
  f.setPixelSize(px);
  f.setWeight(w);
  return f;
}
QFont ui(int px, QFont::Weight w) { return make(uiFam, px, w); }
QFont num(int px, QFont::Weight w) { return make(numFam, px, w); }

QString sheet() {
  auto fam = [](int w) { return QString("font-family:\"%1\";font-weight:%2;").arg(uiFam.value(w, "Segoe UI")).arg(w); };
  QString s =
      "QWidget{color:#e7ebf1;font-size:14px;@reg}"
      "QMainWindow,QDialog,QMessageBox{background:#0c1015;}"
      "QWidget#centre,QWidget#body{background:#0c1015;}"
      "QFrame#side{background:#10151c;border:0;}"
      "QFrame#top{background:#0c1015;border:0;border-bottom:1px solid #27303c;}"
      "QFrame#left{background:#10151c;border:0;border-right:1px solid #27303c;}"
      "QFrame#right{background:#10151c;border:0;border-left:1px solid #27303c;}"
      "QLabel{background:transparent;}"
      "QLabel#head{font-size:15px;@semi}"
      "QLabel#dim{color:#9aa5b5;font-size:13px;}"
      "QLabel#soft{color:#c6cfdb;}"
      "QLabel#small{color:#c6cfdb;font-size:13px;}"
      "QLabel#mid{font-size:13px;@semi}"
      "QPushButton{background:#1a212b;border:1px solid #34404f;border-radius:5px;padding:0 12px;min-height:34px;@med}"
      "QPushButton:hover{background:#242e3b;}"
      "QPushButton:pressed{background:#11171f;}"
      "QPushButton:focus{border-color:#5aa9ff;}"
      "QPushButton:disabled{color:#7d899a;border-color:#27303c;background:#141a22;}"
      "QPushButton:checked{background:#2a6df4;border-color:#2a6df4;color:#ffffff;}"
      "QPushButton:checked:focus{border-color:#a9ceff;}"
      "QPushButton#go{background:#2fbf71;border-color:#2fbf71;color:#04160b;@semi}"
      "QPushButton#go:hover{background:#45cf84;}"
      "QPushButton#go:focus{border-color:#ffffff;}"
      "QPushButton#pause{background:#e7ebf1;border-color:#e7ebf1;color:#0c1015;}"
      "QPushButton#pause:hover{background:#ffffff;}"
      "QPushButton#pause:focus{border-color:#5aa9ff;}"
      "QPushButton#go:disabled,QPushButton#pause:disabled{color:#7d899a;border-color:#27303c;background:#141a22;}"
      "QPushButton#tight{padding:0 4px;}"
      "QPushButton#link{background:transparent;border:1px solid transparent;color:#8cc2ff;padding:0 7px;min-height:24px;}"
      "QPushButton#link:hover{color:#ffffff;}"
      "QPushButton#link:focus{border-color:#5aa9ff;}"
      "QPushButton#link:checked{background:transparent;border-color:transparent;color:#8cc2ff;}"
      "QFrame#undo{background:#e7ebf1;border-radius:5px;}"
      "QFrame#undo QLabel{color:#0c1015;}"
      "QFrame#undo QPushButton{background:#0c1015;border:1px solid #0c1015;color:#ffffff;min-height:24px;border-radius:4px;@semi}"
      "QFrame#undo QPushButton:hover{background:#2a3440;}"
      "QFrame#undo QPushButton:focus{border-color:#2a6df4;}"
      "QFrame#lost{background:#5c1518;border:1px solid #e5484d;border-radius:5px;}"
      "QFrame#lost QLabel{@med}"
      "QLineEdit,QSpinBox,QTimeEdit,QComboBox,QFontComboBox{background:#090c11;border:1px solid #34404f;border-radius:5px;min-height:34px;padding:0 9px;selection-background-color:#2a6df4;selection-color:#ffffff;}"
      "QSpinBox,QTimeEdit{@semi}"
      "QLineEdit:focus,QSpinBox:focus,QTimeEdit:focus,QComboBox:focus{border-color:#5aa9ff;}"
      "QLineEdit:disabled,QSpinBox:disabled,QTimeEdit:disabled{color:#7d899a;border-color:#27303c;}"
      "QComboBox{background:#1a212b;}"
      "QComboBox::drop-down{border:0;width:26px;}"
      "QComboBox::down-arrow{image:url(:/down.png);width:12px;height:8px;}"
      "QComboBox QAbstractItemView{background:#141a22;border:1px solid #34404f;selection-background-color:#2a6df4;selection-color:#ffffff;outline:0;}"
      "QCheckBox{spacing:9px;}"
      "QCheckBox::indicator{width:18px;height:18px;border:1px solid #7d8a9d;border-radius:4px;background:#090c11;}"
      "QCheckBox::indicator:hover{border-color:#c6cfdb;}"
      "QCheckBox::indicator:focus{border-color:#5aa9ff;}"
      "QCheckBox::indicator:checked{background:#2a6df4;border-color:#2a6df4;image:url(:/tick.png);}"
      "QListWidget{background:transparent;border:0;outline:0;}"
      "QScrollArea{background:transparent;border:0;}"
      "QScrollArea>QWidget>QWidget#page{background:#0c1015;}"
      "QScrollBar:vertical{background:transparent;width:12px;margin:0;}"
      "QScrollBar::handle:vertical{background:#3c495b;border-radius:4px;min-height:30px;margin:2px;}"
      "QScrollBar::handle:vertical:hover{background:#56657b;}"
      "QScrollBar:horizontal{background:transparent;height:12px;margin:0;}"
      "QScrollBar::handle:horizontal{background:#3c495b;border-radius:4px;min-width:30px;margin:2px;}"
      "QScrollBar::add-line,QScrollBar::sub-line{width:0;height:0;}"
      "QScrollBar::add-page,QScrollBar::sub-page{background:none;}"
      "QTabWidget::pane{border:0;border-top:1px solid #34404f;}"
      "QTabBar{background:transparent;}"
      "QTabBar::tab{background:transparent;color:#aab4c3;border:0;border-bottom:3px solid transparent;padding:8px 14px;font-size:15px;@semi}"
      "QTabBar::tab:hover{color:#ffffff;}"
      "QTabBar::tab:selected{color:#ffffff;border-bottom:3px solid #2a6df4;}"
      "QTabBar::tab:focus{color:#ffffff;background:#1a212b;}"
      "QMenuBar{background:#10151c;border-bottom:1px solid #27303c;padding:2px 4px;}"
      "QMenuBar::item{background:transparent;color:#c6cfdb;padding:6px 9px;border-radius:4px;}"
      "QMenuBar::item:selected{background:#242e3b;color:#ffffff;}"
      "QMenu{background:#141a22;border:1px solid #34404f;padding:4px;}"
      "QMenu::item{padding:7px 26px 7px 14px;border-radius:4px;}"
      "QMenu::item:selected{background:#2a6df4;color:#ffffff;}"
      "QMenu::separator{height:1px;background:#34404f;margin:4px 8px;}"
      "QGroupBox{border:1px solid #27303c;border-radius:6px;margin-top:10px;padding-top:14px;}"
      "QGroupBox::title{subcontrol-origin:margin;left:12px;padding:0 4px;color:#c6cfdb;}"
      "QToolTip{background:#e7ebf1;color:#0c1015;border:0;padding:5px 8px;}";
  s.replace("@reg", fam(QFont::Normal)).replace("@med", fam(QFont::Medium)).replace("@semi", fam(QFont::DemiBold));
  return s;
}

}  // namespace theme
