#include <QApplication>
#include "MainWindow.h"

int main(int argc, char** argv) {
  QApplication app(argc, argv);
  QApplication::setApplicationName("TRMWO Timer");
  QApplication::setOrganizationName("TRMWO");
  MainWindow w;
  w.show();
  return app.exec();
}
