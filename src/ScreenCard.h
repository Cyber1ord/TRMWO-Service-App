#pragma once
#include <QWidget>
#include <QElapsedTimer>
#include <QPixmap>

class QTimer;

// The loading screen and the closing screen, in the same style as Revival Studio.
class ScreenCard : public QWidget {
  Q_OBJECT
 public:
  enum Kind { Loading, Closing };
  explicit ScreenCard(Kind kind);
  void setStep(const QString& s) { step_ = s; update(); }

 protected:
  void paintEvent(QPaintEvent*) override;

 private:
  Kind kind_;
  QPixmap logo_;
  QElapsedTimer t_;
  QTimer* anim_;
  QString step_;
};
