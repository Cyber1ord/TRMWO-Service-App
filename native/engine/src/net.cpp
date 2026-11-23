#include "net.hpp"

#include <cstring>

#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
typedef int socklen_t;
#define CLOSESOCK closesocket
#else
#include <arpa/inet.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <sys/socket.h>
#include <unistd.h>
#define CLOSESOCK close
#endif

namespace rs {

void netInit() {
#ifdef _WIN32
  static bool done = false;
  if (!done) { WSADATA w; WSAStartup(MAKEWORD(2, 2), &w); done = true; }
#endif
}

Control::~Control() { stop(); }

int Control::listen(int port) {
  netInit();
  intptr_t s = (intptr_t)socket(AF_INET, SOCK_STREAM, 0);
  if (s < 0) return -1;
  int one = 1;
  setsockopt((int)s, SOL_SOCKET, SO_REUSEADDR, (const char*)&one, sizeof one);
  sockaddr_in a{}; a.sin_family = AF_INET; a.sin_port = htons((uint16_t)port); a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  if (bind((int)s, (sockaddr*)&a, sizeof a) < 0 || ::listen((int)s, 2) < 0) { CLOSESOCK((int)s); return -1; }
  socklen_t l = sizeof a; getsockname((int)s, (sockaddr*)&a, &l);
  server_ = s; return ntohs(a.sin_port);
}

bool Control::readAll(intptr_t s, void* b, size_t n) {
  char* p = (char*)b;
  while (n) { int r = recv((int)s, p, (int)(n > 1 << 20 ? 1 << 20 : n), 0); if (r <= 0) return false; p += r; n -= r; }
  return true;
}

void Control::serve(OnMsg onMsg, std::function<void()> onConnect, std::function<void()> onClose) {
  while (!stop_) {
    sockaddr_in a{}; socklen_t l = sizeof a;
    intptr_t c = (intptr_t)accept((int)server_, (sockaddr*)&a, &l);
    if (c < 0) { if (stop_) break; std::this_thread::sleep_for(std::chrono::milliseconds(100)); continue; }
    int one = 1; setsockopt((int)c, IPPROTO_TCP, TCP_NODELAY, (const char*)&one, sizeof one);
    { std::lock_guard<std::mutex> g(sendM_); client_ = c; }
    if (onConnect) onConnect();
    std::vector<uint8_t> body;
    while (!stop_) {
      uint8_t h[5];
      if (!readAll(c, h, 5)) break;
      uint32_t len = h[0] | h[1] << 8 | h[2] << 16 | (uint32_t)h[3] << 24;
      if (len < 1 || len > 64u << 20) break;   // at most 64 MB (an 8K overlay); anything else is a broken line
      body.resize(len - 1);
      if (len > 1 && !readAll(c, body.data(), len - 1)) break;
      onMsg(h[4], body);
    }
    { std::lock_guard<std::mutex> g(sendM_); CLOSESOCK((int)c); client_ = -1; }
    if (onClose) onClose();
  }
}

bool Control::send(uint8_t kind, const void* data, size_t n) {
  std::lock_guard<std::mutex> g(sendM_);
  if (client_ < 0) return false;
  uint32_t len = (uint32_t)n + 1;
  uint8_t h[5] = {(uint8_t)len, (uint8_t)(len >> 8), (uint8_t)(len >> 16), (uint8_t)(len >> 24), kind};
  auto put = [&](const void* b, size_t k) {
    const char* p = (const char*)b;
    while (k) { int r = ::send((int)client_, p, (int)k, 0); if (r <= 0) return false; p += r; k -= r; }
    return true;
  };
  return put(h, 5) && (n == 0 || put(data, n));
}

bool Control::sendWithHeader(uint8_t kind, const std::string& header, const void* data, size_t n) {
  std::vector<uint8_t> b(4 + header.size() + n);
  uint32_t hl = (uint32_t)header.size();
  b[0] = (uint8_t)hl; b[1] = (uint8_t)(hl >> 8); b[2] = (uint8_t)(hl >> 16); b[3] = (uint8_t)(hl >> 24);
  memcpy(b.data() + 4, header.data(), header.size());
  if (n) memcpy(b.data() + 4 + header.size(), data, n);
  return send(kind, b.data(), b.size());
}

void Control::stop() {
  stop_ = true;
  // shutdown first: a thread waiting in accept() wakes up (closing alone doesn't wake it on Linux)
  if (server_ >= 0) {
#ifdef _WIN32
    shutdown((SOCKET)server_, SD_BOTH);
#else
    shutdown((int)server_, SHUT_RDWR);
#endif
    CLOSESOCK((int)server_); server_ = -1; }
  std::lock_guard<std::mutex> g(sendM_);
  if (client_ >= 0) {
#ifdef _WIN32
    shutdown((SOCKET)client_, SD_BOTH);
#else
    shutdown((int)client_, SHUT_RDWR);
#endif
    CLOSESOCK((int)client_); client_ = -1; }
}

}  // namespace rs
