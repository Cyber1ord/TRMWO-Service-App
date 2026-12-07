#pragma once
#include <QImage>
#include <QString>

// Sends the stage picture out as an NDI source (Revival Studio can take it as an input).
// The NDI runtime (Processing.NDI.Lib.x64.dll) comes in the same folder as the program.
// NDI(R) is a registered trademark of Vizrt Group.
class NdiOut {
 public:
  ~NdiOut() { stop(); }
  bool start(const QString& name);   // false: see why()
  void stop();
  bool on() const { return sender_ != nullptr; }
  void send(const QImage& bgra);     // a Format_ARGB32 picture
  const QString& why() const { return why_; }

 private:
  void* sender_ = nullptr;
  QString why_;
};
