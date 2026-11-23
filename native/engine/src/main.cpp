// Revival Studio engine (rs-engine): the heavy work of Revival Studio in one native program.
// Usage: rs-engine [--port N] [--token T] [--stay] [--state FILE]
// --state: the engine writes {port, token, pid} there while it runs, so a helper started again (after the app closed or crashed while
// live) finds the running engine and takes it over instead of starting a second one.
// It prints "RS-ENGINE READY <port>" when it listens; the helper connects to that port (127.0.0.1 only).
#include <csignal>
#include <cstdlib>
#include <cstring>
#include <string>

#include "engine.hpp"
#ifdef _WIN32
#include <windows.h>
#include <timeapi.h>
#endif

int main(int argc, char** argv) {
  int port = 0; std::string token, state; bool stay = false;
  for (int i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "--port") && i + 1 < argc) port = atoi(argv[++i]);
    else if (!strcmp(argv[i], "--token") && i + 1 < argc) token = argv[++i];
    else if (!strcmp(argv[i], "--stay")) stay = true;
    else if (!strcmp(argv[i], "--state") && i + 1 < argc) state = argv[++i];
    else if (!strcmp(argv[i], "--version")) { printf("%s\n", rs::ENGINE_VERSION); return 0; }
  }
  if (token.empty()) if (const char* t = getenv("RS_ENGINE_TOKEN")) token = t;
#ifdef _WIN32
  timeBeginPeriod(1);   // Windows wakes threads every ~15 ms otherwise; sound and pictures need 1 ms (every media program does this)
#else
  signal(SIGPIPE, SIG_IGN);   // a closed connection is an error to handle, not the end of the program
#endif
  rs::Engine e;
  return e.run(port, token, !stay, state);
}
