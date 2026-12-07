#pragma once
#include <QImage>
#include <QMutex>
#include <QString>
#include <QStringList>
#include <atomic>
#include <thread>

// Finds NDI sources on the network and receives the picture of the one you choose.
class NdiIn {
 public:
  NdiIn() = default;
  ~NdiIn() { stop(); }
  bool start();                         // starts finding sources; false: see why()
  void stop();
  void choose(const QString& name);     // "" = none
  QStringList sources();                // names found so far
  QImage frame();                       // the newest picture (a copy), null if none yet
  QString state();                      // for the screen: searching / receiving / lost
  const QString& why() const { return why_; }

 private:
  void run();
  std::thread th_;
  std::atomic<bool> quit_{false};
  QMutex m_;
  QStringList found_;
  QString want_, state_ = "off";
  QImage img_;
  QString why_;
};
