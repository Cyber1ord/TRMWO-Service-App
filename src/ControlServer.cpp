#include "ControlServer.h"
#include <QJsonDocument>
#include <QTcpServer>
#include <QTcpSocket>

ControlServer::ControlServer(Handler h, QObject* parent) : QObject(parent), srv_(new QTcpServer(this)), handler_(std::move(h)) {
  connect(srv_, &QTcpServer::newConnection, this, &ControlServer::onConnection);
}

bool ControlServer::listen(quint16 port) { stop(); return srv_->listen(QHostAddress::Any, port); }
void ControlServer::stop() { if (srv_->isListening()) srv_->close(); }
bool ControlServer::listening() const { return srv_->isListening(); }
quint16 ControlServer::port() const { return srv_->serverPort(); }

void ControlServer::onConnection() {
  while (QTcpSocket* s = srv_->nextPendingConnection()) {
    connect(s, &QTcpSocket::readyRead, this, [this, s] { onData(s); });
    connect(s, &QTcpSocket::disconnected, this, [this, s] { buf_.remove(s); s->deleteLater(); });
  }
}

void ControlServer::reply(QTcpSocket* s, int status, const QByteArray& body) {
  const char* text = status == 200 ? "OK" : status == 204 ? "No Content" : status == 400 ? "Bad Request" : status == 404 ? "Not Found" : "Error";
  QByteArray r = "HTTP/1.1 " + QByteArray::number(status) + " " + text + "\r\n";
  r += "Content-Type: application/json; charset=utf-8\r\n";
  r += "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Content-Type\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n";
  r += "Access-Control-Allow-Private-Network: true\r\nCache-Control: no-store\r\nConnection: close\r\n";
  r += "Content-Length: " + QByteArray::number(body.size()) + "\r\n\r\n" + body;
  s->write(r);
  s->disconnectFromHost();
}

void ControlServer::onData(QTcpSocket* s) {
  QByteArray& b = buf_[s];
  b += s->readAll();
  if (b.size() > 4 * 1024 * 1024) { reply(s, 400, "{\"ok\":false,\"error\":\"too big\"}"); return; }
  const int he = b.indexOf("\r\n\r\n");
  if (he < 0) return;                               // the head is not all here yet
  const QList<QByteArray> lines = b.left(he).split('\n');
  const QList<QByteArray> first = lines[0].trimmed().split(' ');
  if (first.size() < 2) { reply(s, 400, "{\"ok\":false}"); return; }
  int len = 0;
  for (const auto& l : lines) if (l.toLower().startsWith("content-length:")) len = l.mid(15).trimmed().toInt();
  if (b.size() < he + 4 + len) return;              // the body is not all here yet: wait for more
  const QString method = QString::fromLatin1(first[0]).toUpper();
  QString path = QString::fromLatin1(first[1]);
  const int q = path.indexOf('?'); if (q >= 0) path = path.left(q);
  const QByteArray body = b.mid(he + 4, len);
  buf_.remove(s);
  if (method == "OPTIONS") { reply(s, 204, QByteArray()); return; }
  QJsonObject obj;
  if (!body.isEmpty()) {
    QJsonParseError e;
    const auto d = QJsonDocument::fromJson(body, &e);
    if (e.error != QJsonParseError::NoError || !d.isObject()) { reply(s, 400, "{\"ok\":false,\"error\":\"bad JSON\"}"); return; }
    obj = d.object();
  }
  int status = 200;
  const QJsonObject out = handler_(method, path, obj, status);
  reply(s, status, QJsonDocument(out).toJson(QJsonDocument::Compact));
}
