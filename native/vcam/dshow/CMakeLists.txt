# Revival Studio Camera - DirectShow virtual camera (Windows 10 and 11, 64-bit)
#
# Built from the open-source "Softcam" library by tshino (MIT licence, see LICENSE-softcam.txt),
# which includes the Microsoft DirectShow base classes (MIT, from Windows-classic-samples).
# Changes: its own camera name ("Revival Studio Camera"), its own class id, its own
# shared-memory names. The receiver program sends pictures to it with scCreateCamera / scSendFrame.
#
#   cmake -S native/vcam/dshow -B build-dshow -A x64
#   cmake --build build-dshow --config Release
cmake_minimum_required(VERSION 3.20)
cmake_policy(SET CMP0091 NEW)
project(rsvcam_dshow LANGUAGES CXX)

if(NOT MSVC OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
  message(FATAL_ERROR "Builds with MSVC for x64 only.")
endif()

set(CMAKE_CXX_STANDARD 17)
# Static C runtime: camera apps (Zoom, Teams, Chrome...) load this DLL, so it must not need the VC++ redistributable.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

set(BASE
  src/baseclasses/amfilter.cpp
  src/baseclasses/amvideo.cpp
  src/baseclasses/combase.cpp
  src/baseclasses/dllentry.cpp
  src/baseclasses/dllsetup.cpp
  src/baseclasses/mtype.cpp
  src/baseclasses/source.cpp
  src/baseclasses/winutil.cpp
  src/baseclasses/wxdebug.cpp
  src/baseclasses/wxlist.cpp
  src/baseclasses/wxutil.cpp)
file(GLOB CORE src/softcamcore/*.cpp)

add_library(rsvcam_dshow SHARED ${BASE} ${CORE} src/softcam/softcam.cpp src/softcam/softcam.def)
set_target_properties(rsvcam_dshow PROPERTIES OUTPUT_NAME "rsvcam-dshow")
target_include_directories(rsvcam_dshow PRIVATE src src/baseclasses)
target_compile_definitions(rsvcam_dshow PRIVATE WIN32 _CRT_SECURE_NO_WARNINGS UNICODE _UNICODE NOMINMAX)
# old Microsoft sample code: not strict about the standard
target_compile_options(rsvcam_dshow PRIVATE /W3 /EHsc /utf-8 /Zi)
target_link_options(rsvcam_dshow PRIVATE /DEBUG /OPT:REF /OPT:ICF)
target_link_libraries(rsvcam_dshow PRIVATE winmm strmiids uuid kernel32 user32 gdi32 advapi32 shell32 ole32 oleaut32)
