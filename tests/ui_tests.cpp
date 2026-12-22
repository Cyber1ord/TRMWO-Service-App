// Presses the real buttons and keys of the real window. Its settings go to a test folder of their own, never to the user's file.
// Run:  cmake -S . -B build -DBUILD_GUI=ON && cmake --build build && ctest --test-dir build --output-on-failure
#include "../src/ControlServer.h"
#include "../src/Dash.h"
#include "../src/MainWindow.h"
#include "../src/Theme.h"
#include <QComboBox>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QLabel>
#include <QLineEdit>
#include <QListWidget>
#include <QMessageBox>
#include <QPushButton>
#include <QSpinBox>
#include <QStandardPaths>
#include <QTcpServer>
#include <QTcpSocket>
#include <QTest>
#include <QTimer>
#include <memory>

class UiTests : public QObject {
  Q_OBJECT
  std::unique_ptr<MainWindow> w;
  int port = 0;

  static QString file() { return QStandardPaths::writableLocation(QStandardPaths::AppDataLocation) + "/timer.json"; }
  static QJsonObject saved() { QFile f(file()); f.open(QIODevice::ReadOnly); return QJsonDocument::fromJson(f.readAll()).object(); }
  void start(QJsonObject o = {}) {   // opens the program with this saved file
    w.reset();
    QDir().mkpath(QFileInfo(file()).path());
    if (!o.contains("cfgVer")) o["cfgVer"] = 4;
    const double now = double(QDateTime::currentMSecsSinceEpoch());
    if (!o.contains("savedAt")) o["savedAt"] = now;
    o["linkOn"] = true;
    { QTcpServer free; QVERIFY(free.listen(QHostAddress::LocalHost)); port = free.serverPort(); }   // a port that nobody uses
    o["linkPort"] = port;
    QFile f(file());
    QVERIFY(f.open(QIODevice::WriteOnly | QIODevice::Truncate));
    f.write(QJsonDocument(o).toJson());
    f.close();
    w = std::make_unique<MainWindow>();
    w->setWindowState(Qt::WindowNoState);
    w->resize(1280, 640);
    w->show();
    QVERIFY(QTest::qWaitForWindowActive(w.get()));
  }
  // the same small web server that Revival Studio talks to
  QJsonObject api(const QString& path, const QJsonObject& body = {}, bool get = false) {
    QTcpSocket s;
    s.connectToHost("127.0.0.1", quint16(port));
    QByteArray b = QJsonDocument(body).toJson(QJsonDocument::Compact), all;
    if (!QTest::qWaitFor([&] { return s.state() == QAbstractSocket::ConnectedState; }, 3000)) return {};
    s.write((get ? "GET" : "POST") + QByteArray(" /api/") + path.toUtf8() + " HTTP/1.1\r\nContent-Length: " + QByteArray::number(b.size()) + "\r\n\r\n" + b);
    (void)QTest::qWaitFor([&] { all += s.readAll(); return s.state() == QAbstractSocket::UnconnectedState; }, 3000);
    all += s.readAll();
    return QJsonDocument::fromJson(all.mid(all.indexOf("\r\n\r\n") + 4)).object();
  }
  QJsonObject state() { return api("state", {}, true); }
  int left() { return int(state()["remainMs"].toDouble() / 1000 + 0.5); }
  void at(int i, int seconds, bool run) { api("cmd", {{"cmd", "sync"}, {"index", i}, {"remainMs", seconds * 1000}, {"running", run}}); }
  QPushButton* btn(const QString& text) {
    for (auto* b : w->findChildren<QPushButton*>()) if (b->isVisible() && (b->text() == text || (qobject_cast<KeyButton*>(b) && qobject_cast<KeyButton*>(b)->title() == text))) return b;
    qWarning() << "no button" << text;
    return nullptr;
  }
  void press(const QString& text) { auto* b = btn(text); QVERIFY(b); QTest::mouseClick(b, Qt::LeftButton); }
  bool says(const QString& text) {   // is this text on the window?
    for (auto* l : w->findChildren<QLabel*>()) if (l->isVisible() && l->text().contains(text)) return true;
    return false;
  }
  template <class T> T* get(const char* name) { return w->findChild<T*>(name); }
  void allFits() {
    for (const QSize s : {QSize(1280, 640), QSize(1024, 560), QSize(1920, 1000)}) {
      w->resize(s); QTest::qWait(80);
      for (auto* c : w->findChildren<QWidget*>()) {
        if (!c->isVisible() || !c->parentWidget() || c->window() != w.get()) continue;
        auto* b = qobject_cast<QPushButton*>(c); auto* sp = qobject_cast<QSpinBox*>(c);
        if (b && !qobject_cast<KeyButton*>(c)) QVERIFY2(b->fontMetrics().horizontalAdvance(QString(b->text()).replace("&&", "&")) <= b->width() - 4, qPrintable(QString("%1x%2: %3").arg(s.width()).arg(s.height()).arg(b->text())));
        if (sp) QVERIFY2(sp->fontMetrics().horizontalAdvance(sp->text()) <= sp->width() - 18, qPrintable(QString("%1x%2: %3 in %4").arg(s.width()).arg(s.height()).arg(sp->text()).arg(sp->width())));
        auto* line = qobject_cast<QLineEdit*>(c); auto* box = qobject_cast<QComboBox*>(c);
        if (b || sp || box || (line && !qobject_cast<QAbstractSpinBox*>(c->parentWidget()))) for (auto* o : c->parentWidget()->findChildren<QWidget*>(Qt::FindDirectChildrenOnly))   // nothing lies on top of its neighbour
          if (o != c && o->isVisible() && (qobject_cast<QPushButton*>(o) || qobject_cast<QAbstractSpinBox*>(o) || qobject_cast<QComboBox*>(o) || qobject_cast<QLineEdit*>(o)))
            QVERIFY2(!o->geometry().intersects(c->geometry()), qPrintable(QString("%1x%2: two boxes overlap: %3 / %4").arg(s.width()).arg(s.height()).arg(c->accessibleName() + c->objectName() + (b ? b->text() : QString()), o->accessibleName() + o->objectName())));
        if (b || sp) { const QRect r(c->mapTo(w.get(), QPoint(0, 0)), c->size()); QVERIFY2(w->rect().contains(r), qPrintable(QString("%1x%2: outside the window: %3").arg(s.width()).arg(s.height()).arg(b ? b->text() : sp->text()))); }
      }
    }
  }

 private slots:
  void initTestCase() {
    QStandardPaths::setTestModeEnabled(true);
    QCoreApplication::setApplicationName("Revival Studio Timer Tests");
    QCoreApplication::setOrganizationName("TRMWO");
    theme::prepare();
  }
  void cleanupTestCase() { w.reset(); QFile::remove(file()); }

  void strayKeyKeepsTheTime() {
    start(); at(5, 720, true);
    QTest::keyClick(w.get(), Qt::Key_N); QCOMPARE(state()["idx"].toInt(), 6); QCOMPARE(left(), 300);
    QTest::keyClick(w.get(), Qt::Key_P); QCOMPARE(state()["idx"].toInt(), 5);
    QVERIFY2(left() >= 717 && left() <= 720, "Next then Previous: the sermon carries on with about 12:00, not 45:00");
  }
  void aPartLeftKeepsItsTimeInTheFile() {
    start(); at(1, 600, true); api("cmd", {{"cmd", "adjust"}, {"ms", 60000}}); press("Next");
    QCOMPARE(saved()["kept"].toArray().size(), 1); const QJsonObject o = saved(); w.reset(); start(o);
    QTest::keyClick(w.get(), Qt::Key_P); QCOMPARE(state()["idx"].toInt(), 1); QVERIFY2(left() >= 650 && left() <= 660, "after a restart, Previous still finds the time it had");
  }
  void goBackBar() {
    start(); at(5, 720, true);
    QVERIFY(!w->findChild<QFrame*>("undo")->isVisible());
    press("Next"); QVERIFY(says("Sermon still had 12:00 to go."));
    press("Go back"); QCOMPARE(state()["idx"].toInt(), 5); QVERIFY(left() >= 717 && left() <= 720); QVERIFY(state()["running"].toBool());
    QVERIFY(!w->findChild<QFrame*>("undo")->isVisible());
    press("Restart part"); QCOMPARE(left(), 45 * 60); press("Undo"); QVERIFY(left() >= 716 && left() <= 720);
    QTest::keyClick(w.get(), Qt::Key_N); QTest::keyClick(w.get(), Qt::Key_Z, Qt::ControlModifier); QCOMPARE(state()["idx"].toInt(), 5);
    press("Next"); QVERIFY(w->findChild<QFrame*>("undo")->isVisible()); press("Previous"); QVERIFY2(!w->findChild<QFrame*>("undo")->isVisible(), "put right: nothing left to offer");
  }
  void lastPartIsNotRefilled() {
    start(); at(6, 60, true);
    QVERIFY(!btn("Last part")->isEnabled());
    QTest::keyClick(w.get(), Qt::Key_N); QCOMPARE(state()["idx"].toInt(), 6); QVERIFY(left() <= 60);
    at(0, 100, true); QVERIFY(!btn("Previous")->isEnabled()); QTest::keyClick(w.get(), Qt::Key_P); QVERIFY(left() <= 100);
  }
  void aKeyHeldDownCountsOnce() {
    start(); at(1, 600, true);
    QKeyEvent held(QEvent::KeyPress, Qt::Key_N, Qt::NoModifier, "n", true);
    for (int i = 0; i < 5; ++i) QCoreApplication::sendEvent(w.get(), &held);
    QCOMPARE(state()["idx"].toInt(), 1);
  }
  void typingNeverPressesAButton() {
    start(); at(1, 600, true);
    auto* draft = get<QLineEdit>("draft"); draft->setFocus();
    QTest::keyClicks(draft, "no pen "); QCOMPARE(draft->text(), QString("no pen ")); QCOMPARE(state()["idx"].toInt(), 1); QVERIFY(state()["running"].toBool());
    for (auto* b : w->findChildren<QSpinBox*>()) if (b->isVisible()) { b->setFocus(); QTest::keyClick(b, Qt::Key_N); QTest::keyClick(b, Qt::Key_P); QCOMPARE(state()["idx"].toInt(), 1); }
    for (auto* c : w->findChildren<QComboBox*>()) if (c->isVisible()) { c->setFocus(); QTest::keyClick(c, Qt::Key_P); QCOMPARE(state()["idx"].toInt(), 1); }
    btn("Restart part")->setFocus(); QTest::keyClick(btn("Restart part"), Qt::Key_Space); QVERIFY2(!state()["running"].toBool(), "Space pauses, whichever button has the focus");
    QCOMPARE(state()["idx"].toInt(), 1); QVERIFY(left() > 590 && left() <= 600);
  }
  void messageGoesOutOnlyWithSend() {
    start(); at(5, 720, true);
    auto* draft = get<QLineEdit>("draft"); draft->setFocus();
    QTest::keyClicks(draft, "Please wr"); QCOMPARE(state()["message"].toString(), QString()); QVERIFY(says("Not sent yet"));
    QTest::keyClicks(draft, "ap it up"); press("Send"); QCOMPARE(state()["message"].toString(), QString("Please wrap it up")); QCOMPARE(draft->text(), QString());
    QVERIFY(!draft->hasFocus()); QTest::keyClick(w.get(), Qt::Key_Space); QVERIFY2(!state()["running"].toBool(), "after Send, Space pauses again");
    press("Please wrap up"); QCOMPARE(state()["message"].toString(), QString("Please wrap up")); QVERIFY(btn("Please wrap up")->isChecked());
    press("Clear"); QCOMPARE(state()["message"].toString(), QString()); QVERIFY(!btn("Please wrap up")->isChecked());
    draft->setFocus(); QTest::keyClicks(draft, "Thank you"); QTest::keyClick(draft, Qt::Key_Return); QCOMPARE(state()["message"].toString(), QString("Thank you"));
  }
  void revivalStudioDoesNotWipeAMessage() {   // what Revival Studio really sends, every 2 seconds while its timer runs
    start();
    const QJsonArray order = state()["sections"].toArray();
    auto push = [&](int i, int sec, const QString& msg) { api("cmd", {{"cmd", "sync"}, {"index", i}, {"remainMs", sec * 1000}, {"running", true}}); api("message", {{"text", msg}}); };
    api("order", {{"sections", order}}); push(5, 720, ""); push(5, 718, "");
    press("Altar call now"); push(5, 716, ""); push(5, 714, ""); QCOMPARE(state()["message"].toString(), QString("Altar call now"));
    auto* draft = get<QLineEdit>("draft"); draft->setText("half a thou"); push(5, 712, "From RS"); QCOMPARE(state()["message"].toString(), QString("From RS")); QCOMPARE(draft->text(), QString("half a thou"));
    push(5, 710, ""); QCOMPARE(state()["message"].toString(), QString());
    push(6, 300, ""); QVERIFY2(!state()["undo"].toBool(), "Revival Studio moved on: there is nothing to go back to here"); QCOMPARE(left(), 300);
    push(5, 700, ""); QVERIFY(left() >= 698 && left() <= 700);
  }
  void whatIsChosenShows() {
    start(); press("Edit");   // any tab first
    auto* tabs = w->findChild<QTabWidget*>("dashTabs"); tabs->setCurrentIndex(1);
    QVERIFY(btn("Timer")->isChecked()); QVERIFY(btn("Shown")->isChecked()); QVERIFY(!btn("Hidden")->isChecked());
    press("Both"); QVERIFY(btn("Both")->isChecked()); QVERIFY(!btn("Timer")->isChecked());
    press("Both"); QVERIFY2(btn("Both")->isChecked(), "pressed again: it stays chosen");
    press("Hidden"); QVERIFY(btn("Hidden")->isChecked()); QVERIFY(!saved()["stageName"].toBool(true)); QCOMPARE(saved()["stageMode"].toString(), QString("both"));
  }
  void renamingTheRunningPart() {
    start(); at(5, 720, true);
    auto* list = get<QListWidget>("order"); list->setCurrentRow(5); press("Edit");
    QLineEdit* name = nullptr; for (auto* e : w->findChildren<QLineEdit*>()) if (e->accessibleName() == "Name of the chosen part") name = e;
    QVERIFY(name); QCOMPARE(name->text(), QString("Sermon"));
    name->setFocus(); QTest::keyClick(name, Qt::Key_End); QTest::keyClicks(name, " 2");
    QCOMPARE(state()["sections"].toArray()[5].toObject()["name"].toString(), QString("Sermon"));   // not letter by letter
    QTest::keyClick(name, Qt::Key_Return);
    QCOMPARE(state()["sections"].toArray()[5].toObject()["name"].toString(), QString("Sermon 2")); QCOMPARE(list->item(5)->text(), QString("Sermon 2")); QVERIFY(left() >= 717);
  }
  void changingTheOrder() {
    start();
    auto* list = get<QListWidget>("order"); QCOMPARE(list->count(), 7); press("Edit");
    auto* nn = get<QLineEdit>("newName"); nn->setText("Testimony"); press("Add"); QCOMPARE(list->count(), 8); QCOMPARE(list->currentRow(), 7);
    press("Up"); QCOMPARE(list->item(6)->text(), QString("Testimony")); QCOMPARE(list->currentRow(), 6);
    press("Remove"); QCOMPARE(list->count(), 7); QCOMPARE(state()["sections"].toArray().size(), 7);
    list->setCurrentRow(0); press("Down"); QCOMPARE(list->item(1)->text(), QString("Opening prayer")); QCOMPARE(state()["idx"].toInt(), 1);   // the part that is on goes along
    list->setCurrentRow(1); press("Remove"); QCOMPARE(list->count(), 6); QCOMPARE(state()["idx"].toInt(), 1); QCOMPARE(left(), 600);
    while (list->count()) { list->setCurrentRow(0); press("Remove"); }
    QVERIFY(says("Press Edit to add the first part")); QVERIFY(!btn("Start")->isEnabled());
    nn->setText("Prayer & praise"); press("Add"); QCOMPARE(list->count(), 1); QVERIFY(btn("Start")->isEnabled()); QCOMPARE(left(), 300);
  }
  void goToAPart() {
    start(); at(5, 720, true);
    auto* list = get<QListWidget>("order"); list->setCurrentRow(3);
    auto* go = get<QPushButton>("goTo"); QCOMPARE(go->text(), QString("Go to Announcements")); QTest::mouseClick(go, Qt::LeftButton);
    QCOMPARE(state()["idx"].toInt(), 3); QVERIFY(!state()["running"].toBool()); QVERIFY(says("Sermon still had"));
    list->setCurrentRow(3); QVERIFY(!go->isEnabled());
  }
  void newService() {
    start(); at(5, 720, true); press("Please wrap up"); press("New service");
    QCOMPARE(state()["idx"].toInt(), 0); QCOMPARE(left(), 300); QVERIFY(!state()["running"].toBool()); QCOMPARE(state()["message"].toString(), QString());
    press("Undo"); QCOMPARE(state()["idx"].toInt(), 5); QCOMPARE(state()["message"].toString(), QString("Please wrap up")); QVERIFY(left() >= 717);
  }
  void opensFreshHoursLater() {
    const double now = double(QDateTime::currentMSecsSinceEpoch());
    QJsonObject o{{"idx", 5}, {"remainMs", 1000}, {"running", true}, {"message", "Please wrap up"}, {"savedAt", now - 7 * 3600e3}, {"activeAt", now - 7 * 3600e3}};
    start(o); QCOMPARE(state()["idx"].toInt(), 0); QVERIFY(!state()["running"].toBool()); QCOMPARE(state()["message"].toString(), QString()); QCOMPARE(left(), 300);
    o["savedAt"] = o["activeAt"] = now - 60e3; o["remainMs"] = 720000; start(o);   // but after a crash it carries on
    QCOMPARE(state()["idx"].toInt(), 5); QVERIFY(state()["running"].toBool()); QVERIFY(left() >= 655 && left() <= 661);
  }
  void theOldSettingsFile() {   // as version 1.1 wrote it
    QJsonObject look{{"font", "Segoe UI"}, {"size", 170}, {"bold", true}, {"flash", true}, {"bg", "#05080f"}, {"normal", "#ffffff"}, {"warn", "#f2b030"}, {"over", "#d40000"}};
    QJsonArray parts{QJsonObject{{"id", "a"}, {"name", "Praise"}, {"mins", 30}}, QJsonObject{{"id", "b"}, {"name", QString::fromUtf8("\xe2\x96\xb6 Word")}, {"mins", 50}}};
    start({{"cfgVer", 3}, {"look", look}, {"sections", parts}, {"idx", 1}, {"remainMs", 600000}, {"warnMin", 5}, {"stageMode", "both"}, {"clockFmt", "24"}, {"screen", "\\\\.\\DISPLAY2"}});
    QCOMPARE(state()["sections"].toArray()[1].toObject()["name"].toString(), QString("Word")); QCOMPARE(state()["idx"].toInt(), 1); QCOMPARE(left(), 600);
    api("cmd", {{"cmd", "adjust"}, {"ms", 1000}});
    const QJsonObject s = saved(); QCOMPARE(s["cfgVer"].toInt(), 4); QCOMPARE(s["look"].toObject()["font"].toString(), QString("Barlow Condensed")); QCOMPARE(s["look"].toObject()["size"].toInt(), 100);
    QCOMPARE(s["warnMin"].toInt(), 5); QCOMPARE(s["stageMode"].toString(), QString("both")); QCOMPARE(s["clockFmt"].toString(), QString("24")); QCOMPARE(s["screen"].toString(), QString("\\\\.\\DISPLAY2"));
    look["font"] = "Arial"; start({{"cfgVer", 3}, {"look", look}}); api("cmd", {{"cmd", "adjust"}, {"ms", 1000}}); QCOMPARE(saved()["look"].toObject()["font"].toString(), QString("Arial"));   // a font picked by hand stays
  }
  void aDamagedFile() {
    start(); w.reset();
    QFile f(file()); QVERIFY(f.open(QIODevice::WriteOnly | QIODevice::Truncate)); f.write("{\"sections\":[{\"na"); f.close();
    w = std::make_unique<MainWindow>(); w->show(); QCOMPARE(get<QListWidget>("order")->count(), 7);
  }
  void readyMessagesCanBeChanged() {
    start();
    QPushButton* edit = nullptr; for (auto* b : w->findChildren<QPushButton*>()) if (b->toolTip().contains("ready messages")) edit = b;
    QVERIFY(edit); QTest::mouseClick(edit, Qt::LeftButton);
    QLineEdit* one = nullptr; for (auto* e : w->findChildren<QLineEdit*>()) if (e->accessibleName() == "Ready message 2") one = e;
    QVERIFY(one && one->isVisible()); one->setText("Ten minutes & no more"); QTest::mouseClick(edit, Qt::LeftButton);
    QCOMPARE(saved()["quick"].toArray()[1].toString(), QString("Ten minutes & no more")); press("Ten minutes && no more"); QCOMPARE(state()["message"].toString(), QString("Ten minutes & no more"));
  }
  void setTheTime() {
    start(); at(5, 720, true);
    QTest::mouseClick(get<QPushButton>("setLeft"), Qt::LeftButton); QVERIFY(left() >= 598 && left() <= 600); QVERIFY(says("A new time was set. It was 1")); press("Undo"); QVERIFY(left() >= 716);
    press(QString::fromUtf8("\xe2\x88\x92" "5 min")); QVERIFY(left() >= 415 && left() <= 420); press("+1 min"); QVERIFY(left() >= 475 && left() <= 480);
  }
  void withoutPartsNothingCanBePressed() {
    start({{"sections", QJsonArray()}});
    for (const QString& s : {QString("Start"), QString("Next"), QString("Previous"), QString("Restart part"), QString("+1 min"), QString("+5 min"), QString("Subtract")}) { auto* b = btn(s); QVERIFY(b); QVERIFY2(!b->isEnabled(), qPrintable(s)); }
    QVERIFY(!get<QPushButton>("setLeft")->isEnabled()); QVERIFY(!get<QPushButton>("setEnds")->isEnabled());
    const QColor c = btn("Start")->grab().toImage().pixelColor(12, 26); QVERIFY2(c.lightness() < 60, qPrintable("a button that does nothing must not be bright: " + c.name()));
    press("Edit"); get<QLineEdit>("newName")->setText("Word"); press("Add"); QVERIFY(btn("+1 min")->isEnabled()); QVERIFY(get<QPushButton>("setLeft")->isEnabled());
  }
  bool asked(const QString& answer) {   // closes the window. Was there a question? It is answered with this button
    bool was = false;
    QTimer look;
    connect(&look, &QTimer::timeout, this, [&] {
      auto* m = w->findChild<QMessageBox*>("closeQuestion");
      if (!m || !m->isVisible()) return;
      was = true; look.stop();
      for (auto* b : m->buttons()) if (b->text() == answer) { b->click(); return; }
    });
    look.start(50);
    w->close();   // comes back when the question is answered, or at once when there is none
    return was;
  }
  void closingAsksOnlyWhileThePreacherSeesIt() {
    start(); at(5, 720, true); api("stage", {{"on", true}}); QCOMPARE(state()["stage"].toString(), QString("live"));
    QVERIFY(asked("Keep it open")); QVERIFY(w->isVisible()); QCOMPARE(state()["stage"].toString(), QString("live"));
    api("stage", {{"on", false}}); QVERIFY(!asked("Close the timer")); QVERIFY(!w->isVisible());
    start(); api("stage", {{"on", true}}); QVERIFY(asked("Close the timer")); QVERIFY(!w->isVisible());
  }
  void windowsShutsDown() {   // Qt says aboutToQuit and then closes the windows. A question would hold the PC up, and nobody would answer it
    start(); at(5, 720, true); api("stage", {{"on", true}}); QFile::remove(file());
    QVERIFY(QMetaObject::invokeMethod(qApp, "aboutToQuit", Qt::DirectConnection));
    QVERIFY2(QFile::exists(file()), "the time is saved before anything else"); QVERIFY(!asked("Close the timer")); QCOMPARE(saved()["idx"].toInt(), 5); QVERIFY(saved()["running"].toBool());
  }
  void nothingIsCutOff() {
    start({{"planMin", 540}}); at(5, 720, true); press("Next");
    for (int tab : {0, 1}) for (bool edit : {false, true}) {
      w->findChild<QTabWidget*>("dashTabs")->setCurrentIndex(tab);
      if (w->findChild<QLineEdit*>("newName")->isVisible() != edit) press(edit ? "Edit" : "Done");
      allFits();
    }
  }
};

QTEST_MAIN(UiTests)
#include "ui_tests.moc"
