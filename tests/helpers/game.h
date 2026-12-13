// 테스트용: 불씨의 game.h 와 같은 모양만 적어 둔 머리 파일 (g++ 로 바꾼 코드가 컴파일되는지 볼 때 써요).
// 진짜 명령은 앱의 C++ 실행기(docs/js/c/game.js)에 있어요. 여기 함수들은 아무것도 그리지 않아요.
#pragma once
#include <string>

namespace game {
inline void screen(int = 960, int = 540) {}
inline int width() { return 960; }
inline int height() { return 540; }
inline void quit() {}
inline std::string rgb(int r, int g, int b) { return "rgb(" + std::to_string(r) + "," + std::to_string(g) + "," + std::to_string(b) + ")"; }
inline std::string rgba(int r, int g, int b, double a) { return rgb(r, g, b) + std::to_string(a); }
inline void clear(const std::string & = "black") {}
inline void rect(double, double, double, double, const std::string & = "white", double = 0, double = 0) {}
inline void circle(double, double, double, const std::string & = "white", double = 0) {}
inline void ellipse(double, double, double, double, const std::string & = "white", double = 0) {}
inline void line(double, double, double, double, const std::string & = "white", double = 2) {}
inline void polygon(const double *, int, const std::string & = "white", double = 0) {}
inline void text(const std::string &, double, double, double = 24, const std::string & = "white", const std::string & = "left", int = 0, double = 0) {}
inline void light(double, double, double, double = 0.6) {}
inline void darkness(double = 0.85, const std::string & = "#03020a") {}
inline void push() {}
inline void pop() {}
inline void translate(double, double) {}
inline void rotate(double) {}
inline void scale(double, double = 0) {}
inline void opacity(double) {}
inline void blend(const std::string & = "normal") {}
inline void camera(double, double, double = 1, double = 0) {}
inline void camera_end() {}
inline void paper_begin(const std::string &, int = 0, int = 0, int = 0) {}
inline void paper_end() {}
inline void load_image(const std::string &, const std::string &) {}
inline void load_sheet(const std::string &, const std::string &, int, int) {}
inline void pixel_art(const std::string &, const char *const *, int, const std::string & = "", int = 1) {}
inline void image(const std::string &, double, double, double = 0, double = 0, double = 0, double = 1, int = 0, int = 1) {}
inline void image_frame(const std::string &, double, double, int, double = 0, double = 0, double = 0, int = 0) {}
inline double image_width(const std::string &) { return 0; }
inline double image_height(const std::string &) { return 0; }
inline bool key(const std::string &) { return false; }
inline bool key_pressed(const std::string &) { return false; }
inline bool key_released(const std::string &) { return false; }
inline bool pointer(double *x, double *y) { *x = *y = 0; return false; }
inline bool pointer_down() { return false; }
inline bool tapped(double *x, double *y) { *x = *y = 0; return false; }
inline int touch_count() { return 0; }
inline bool touch(int, double *x, double *y) { *x = *y = 0; return false; }
inline void touch_controls(int = 1, const std::string & = "AB") {}
inline void sound(const std::string &, double = 1) {}
inline void tone(double, double = 0.15, const std::string & = "square", double = 0.3) {}
inline double time() { return 0; }
inline int frame() { return 0; }
inline double fps() { return 60; }
inline bool overlaps(double, double, double, double, double, double, double, double) { return false; }
inline bool circles_touch(double, double, double, double, double, double) { return false; }
inline double distance(double, double, double, double) { return 0; }
inline double clamp(double v, double lo, double hi) { return v < lo ? lo : v > hi ? hi : v; }
inline double lerp(double a, double b, double t) { return a + (b - a) * t; }
inline double random(double lo, double hi) { return lo + (hi - lo) / 2; }
inline int random_int(int lo, int) { return lo; }
}  // namespace game
