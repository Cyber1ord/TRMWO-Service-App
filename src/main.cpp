#include <QApplication>
#include <QIcon>
#include <QTimer>
#include "MainWindow.h"
#include "ScreenCard.h"
#include "Theme.h"

int main(int argc, char** argv) {
  QApplication app(argc, argv);
  QApplication::setApplicationName("Revival Studio Timer");
  QApplication::setOrganizationName("TRMWO");
  QApplication::setWindowIcon(QIcon(":/icon.png"));
  theme::prepare();   // the program's own fonts and colours, before the first window
  auto* splash = new ScreenCard(ScreenCard::Loading);
  splash->show();
  MainWindow* w = nullptr;
  QTimer::singleShot(2300, [&] {
    w = new MainWindow;
    w->show();
    splash->close();
    splash->deleteLater();
  });
  return app.exec();
}
