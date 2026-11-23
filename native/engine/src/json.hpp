// Revival Studio engine: a small JSON value (parse + write). Enough for the control messages; no outside library.
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <map>
#include <memory>
#include <stdexcept>
#include <string>
#include <vector>

namespace rs {

class Json {
 public:
  enum Type { Null, Bool, Num, Str, Arr, Obj };
  Json() = default;
  Json(std::nullptr_t) {}
  Json(bool b) : t_(Bool), b_(b) {}
  Json(int v) : t_(Num), n_(v) {}
  Json(int64_t v) : t_(Num), n_((double)v) {}
  Json(double v) : t_(Num), n_(v) {}
  Json(const char* s) : t_(Str), s_(s) {}
  Json(std::string s) : t_(Str), s_(std::move(s)) {}
  static Json array() { Json j; j.t_ = Arr; return j; }
  static Json object() { Json j; j.t_ = Obj; return j; }

  Type type() const { return t_; }
  bool isNull() const { return t_ == Null; }
  bool isObj() const { return t_ == Obj; }
  bool isArr() const { return t_ == Arr; }
  bool isStr() const { return t_ == Str; }
  bool isNum() const { return t_ == Num; }

  // reading with a fallback: a missing or wrong-typed field gives the fallback
  double num(double d = 0) const { return t_ == Num ? n_ : t_ == Bool ? (b_ ? 1 : 0) : d; }
  int64_t i64(int64_t d = 0) const { return t_ == Num ? (int64_t)n_ : d; }
  int i(int d = 0) const { return t_ == Num ? (int)n_ : d; }
  bool boolean(bool d = false) const { return t_ == Bool ? b_ : t_ == Num ? n_ != 0 : d; }
  const std::string& str() const { static const std::string e; return t_ == Str ? s_ : e; }
  std::string str(const std::string& d) const { return t_ == Str ? s_ : d; }

  const Json& operator[](const std::string& k) const {
    static const Json nul;
    if (t_ != Obj) return nul;
    auto it = o_.find(k);
    return it == o_.end() ? nul : it->second;
  }
  Json& operator[](const std::string& k) { if (t_ != Obj) { *this = object(); } return o_[k]; }
  const Json& operator[](size_t i) const { static const Json nul; return t_ == Arr && i < a_.size() ? a_[i] : nul; }
  const Json& operator[](int i) const { return (*this)[(size_t)(i < 0 ? 0 : i)]; }   // j[0]: an index, not a key (0 is also a null pointer)
  const Json& operator[](int i) { return static_cast<const Json&>(*this)[(size_t)(i < 0 ? 0 : i)]; }
  const Json& operator[](size_t i) { return static_cast<const Json&>(*this)[i]; }
  const Json& operator[](const char* k) const { return (*this)[std::string(k)]; }
  Json& operator[](const char* k) { return (*this)[std::string(k)]; }
  bool has(const std::string& k) const { return t_ == Obj && o_.count(k); }
  size_t size() const { return t_ == Arr ? a_.size() : t_ == Obj ? o_.size() : 0; }
  void push(Json v) { if (t_ != Arr) *this = array(); a_.push_back(std::move(v)); }
  const std::vector<Json>& items() const { static const std::vector<Json> e; return t_ == Arr ? a_ : e; }
  const std::map<std::string, Json>& fields() const { static const std::map<std::string, Json> e; return t_ == Obj ? o_ : e; }

  std::string dump() const { std::string out; write(out); return out; }

  static Json parse(const std::string& s) {
    size_t p = 0; Json j = val(s, p, 0); ws(s, p);
    if (p != s.size()) throw std::runtime_error("json: extra text");
    return j;
  }

 private:
  Type t_ = Null; bool b_ = false; double n_ = 0; std::string s_;
  std::vector<Json> a_; std::map<std::string, Json> o_;

  static void esc(std::string& out, const std::string& s) {
    out += '"';
    for (unsigned char c : s) {
      switch (c) {
        case '"': out += "\\\""; break; case '\\': out += "\\\\"; break;
        case '\n': out += "\\n"; break; case '\r': out += "\\r"; break; case '\t': out += "\\t"; break;
        default: if (c < 0x20) { char b[8]; snprintf(b, sizeof b, "\\u%04x", c); out += b; } else out += (char)c;
      }
    }
    out += '"';
  }
  void write(std::string& out) const {
    switch (t_) {
      case Null: out += "null"; break;
      case Bool: out += b_ ? "true" : "false"; break;
      case Num: {
        char b[32];
        if (n_ == (double)(int64_t)n_ && n_ < 9e15 && n_ > -9e15) snprintf(b, sizeof b, "%lld", (long long)n_);
        else snprintf(b, sizeof b, "%.6g", n_);
        out += b; break;
      }
      case Str: esc(out, s_); break;
      case Arr: { out += '['; bool f = true; for (auto& v : a_) { if (!f) out += ','; f = false; v.write(out); } out += ']'; break; }
      case Obj: { out += '{'; bool f = true; for (auto& kv : o_) { if (!f) out += ','; f = false; esc(out, kv.first); out += ':'; kv.second.write(out); } out += '}'; break; }
    }
  }
  static void ws(const std::string& s, size_t& p) { while (p < s.size() && (s[p] == ' ' || s[p] == '\n' || s[p] == '\r' || s[p] == '\t')) p++; }
  static void utf8(std::string& o, uint32_t c) {
    if (c < 0x80) o += (char)c;
    else if (c < 0x800) { o += (char)(0xC0 | (c >> 6)); o += (char)(0x80 | (c & 63)); }
    else if (c < 0x10000) { o += (char)(0xE0 | (c >> 12)); o += (char)(0x80 | ((c >> 6) & 63)); o += (char)(0x80 | (c & 63)); }
    else { o += (char)(0xF0 | (c >> 18)); o += (char)(0x80 | ((c >> 12) & 63)); o += (char)(0x80 | ((c >> 6) & 63)); o += (char)(0x80 | (c & 63)); }
  }
  static uint32_t hex4(const std::string& s, size_t& p) {
    if (p + 4 > s.size()) throw std::runtime_error("json: bad \\u");
    uint32_t v = 0;
    for (int i = 0; i < 4; i++) { char c = s[p++]; v <<= 4; if (c >= '0' && c <= '9') v |= c - '0'; else if (c >= 'a' && c <= 'f') v |= c - 'a' + 10; else if (c >= 'A' && c <= 'F') v |= c - 'A' + 10; else throw std::runtime_error("json: bad \\u"); }
    return v;
  }
  static std::string strv(const std::string& s, size_t& p) {
    std::string o; p++;   // past the quote
    while (true) {
      if (p >= s.size()) throw std::runtime_error("json: open string");
      char c = s[p++];
      if (c == '"') return o;
      if (c != '\\') { o += c; continue; }
      if (p >= s.size()) throw std::runtime_error("json: open string");
      char e = s[p++];
      switch (e) {
        case '"': o += '"'; break; case '\\': o += '\\'; break; case '/': o += '/'; break;
        case 'b': o += '\b'; break; case 'f': o += '\f'; break; case 'n': o += '\n'; break; case 'r': o += '\r'; break; case 't': o += '\t'; break;
        case 'u': {
          uint32_t c1 = hex4(s, p);
          if (c1 >= 0xD800 && c1 < 0xDC00 && p + 1 < s.size() && s[p] == '\\' && s[p + 1] == 'u') { p += 2; uint32_t c2 = hex4(s, p); c1 = 0x10000 + ((c1 - 0xD800) << 10) + (c2 - 0xDC00); }
          utf8(o, c1); break;
        }
        default: throw std::runtime_error("json: bad escape");
      }
    }
  }
  static Json val(const std::string& s, size_t& p, int depth) {
    if (depth > 64) throw std::runtime_error("json: too deep");
    ws(s, p);
    if (p >= s.size()) throw std::runtime_error("json: empty");
    char c = s[p];
    if (c == '{') {
      Json j = object(); p++; ws(s, p);
      if (p < s.size() && s[p] == '}') { p++; return j; }
      while (true) {
        ws(s, p); if (p >= s.size() || s[p] != '"') throw std::runtime_error("json: key");
        std::string k = strv(s, p); ws(s, p);
        if (p >= s.size() || s[p] != ':') throw std::runtime_error("json: colon");
        p++; j.o_[k] = val(s, p, depth + 1); ws(s, p);
        if (p < s.size() && s[p] == ',') { p++; continue; }
        if (p < s.size() && s[p] == '}') { p++; return j; }
        throw std::runtime_error("json: object");
      }
    }
    if (c == '[') {
      Json j = array(); p++; ws(s, p);
      if (p < s.size() && s[p] == ']') { p++; return j; }
      while (true) {
        j.a_.push_back(val(s, p, depth + 1)); ws(s, p);
        if (p < s.size() && s[p] == ',') { p++; continue; }
        if (p < s.size() && s[p] == ']') { p++; return j; }
        throw std::runtime_error("json: array");
      }
    }
    if (c == '"') return Json(strv(s, p));
    if (s.compare(p, 4, "true") == 0) { p += 4; return Json(true); }
    if (s.compare(p, 5, "false") == 0) { p += 5; return Json(false); }
    if (s.compare(p, 4, "null") == 0) { p += 4; return Json(); }
    const char* b = s.c_str() + p; char* e = nullptr; double d = strtod(b, &e);
    if (e == b) throw std::runtime_error("json: value");
    p += e - b; return Json(d);
  }
};

}  // namespace rs
