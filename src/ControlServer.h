#pragma once
#include <QHash>
#include <QJsonObject>
#include <QObject>
#include <functional>

class QTcpServer;
class QTcpSocket;

// A small web server so Revival Studio (or any program) can send the service order, controls and the preacher message.
//   GET  /api/state            -> the order, the running part, the time left, the message
//   POST /api/order            -> {"sections":[{"id","name","mins"}]}
//   POST /api/cmd              -> {"cmd":"start|pause|toggle|next|prev|restart|go|adjust|set", "index":2, "ms":60000, "text":"12:30"}
//   POST /api/message          -> {"text":"Please wrap up"}
class ControlServer : public QObject {
  Q_OBJECT
 public:
  using Handler = std::function<QJsonObject(const QString& method, const QString& path, const QJsonObject& body, int& status)>;
  explicit ControlServer(Handler h, QObject* parent = nullptr);
  bool listen(quint16 port);
  void stop();
  bool listening() const;
  quint16 port() const;

 private:
  void onConnection();
  void onData(QTcpSocket* s);
  void reply(QTcpSocket* s, int status, const QByteArray& body);

  QTcpServer* srv_;
  Handler handler_;
  QHash<QTcpSocket*, QByteArray> buf_;
};
