#pragma once
#include <QImage>
#include <QString>
#include <atomic>
#include <mutex>
#include <thread>

// Sends the stage picture out as an NDI source (Revival Studio can take it as an input).
// The NDI runtime (Processing.NDI.Lib.x64.dll) comes in the same folder as the program.
// Sending runs on its own thread, so the window never waits for NDI.
// NDI(R) is a registered trademark of Vizrt Group.
class NdiOut {
 public:
  ~NdiOut() { stop(); }
  bool start(const QString& name);   // false: see why()
  void stop();
  bool on() const { return sender_ != nullptr; }
  void send(const QImage& bgra);     // hands over the newest picture (a Format_ARGB32 picture); the thread keeps sending it
  const QString& why() const { return why_; }

 private:
  void run();
  void* sender_ = nullptr;
  QString why_;
  std::thread th_;
  std::atomic<bool> quit_{false};
  std::mutex m_;
  QImage latest_;
};
