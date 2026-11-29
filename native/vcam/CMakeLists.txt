# Revival Studio Camera - Windows 11 virtual camera (test pattern + live NDI picture/sound via the receiver)
#
#   cmake -S native/vcam -B build-vcam -A x64
#   cmake --build build-vcam --config Release
#   ctest --test-dir build-vcam -C Release --output-on-failure
#
# Needs MSVC + Windows SDK 10.0.22000 or newer (mfvirtualcamera.h).
cmake_minimum_required(VERSION 3.20)
cmake_policy(SET CMP0091 NEW)  # CMAKE_MSVC_RUNTIME_LIBRARY
project(rsvcam LANGUAGES CXX)

if(NOT MSVC OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
  message(FATAL_ERROR "Revival Studio Camera builds with MSVC for x64 only.")
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
# Static C runtime: the Frame Server service must be able to load rsvcam.dll on a
# PC without the Visual C++ redistributable.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

message(STATUS "Windows SDK: ${CMAKE_VS_WINDOWS_TARGET_PLATFORM_VERSION}")

add_compile_definitions(UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
add_compile_options(/W3 /EHsc /utf-8 /permissive- /Zi)
add_link_options(/DEBUG /OPT:REF /OPT:ICF)

# ---- rsvcam.dll : the media source -----------------------------------------
add_library(rsvcam SHARED
  src/dllmain.cpp
  src/source.cpp
  src/pattern.cpp
  src/feedproto.cpp
  src/feed.cpp
  src/log.cpp
  src/rsvcam.def)
target_link_libraries(rsvcam PRIVATE mfplat mfuuid mfsensorgroup ole32 advapi32 delayimp)
# mfsensorgroup only exists on newer Windows; load it on first use.
target_link_options(rsvcam PRIVATE /DELAYLOAD:mfsensorgroup.dll)

# ---- rsvcam-ctl.exe : install / uninstall / status ---------------------------
add_executable(rsvcam-ctl ctl/ctl.cpp src/log.cpp)
target_link_libraries(rsvcam-ctl PRIVATE mfplat mf mfreadwrite mfuuid ole32 shell32 advapi32 delayimp)
target_link_options(rsvcam-ctl PRIVATE
  /DELAYLOAD:mfplat.dll /DELAYLOAD:mf.dll /DELAYLOAD:mfreadwrite.dll
  "/MANIFESTUAC:level='requireAdministrator' uiAccess='false'")

# ---- rsvcam-receiver.exe : NDI receiver (tray program) -----------------------
# Picture -> the camera (pipe), sound -> the virtual microphone (VB-Cable). Needs no admin rights.
add_executable(rsvcam-receiver WIN32
  receiver/main.cpp
  receiver/core.cpp
  receiver/selftest.cpp
  receiver/feed_server.cpp
  receiver/audio_out.cpp
  receiver/ndi_dyn.cpp
  receiver/dshow_out.cpp
  src/feed.cpp
  src/feedproto.cpp
  src/pattern.cpp
  src/log.cpp)
target_link_libraries(rsvcam-receiver PRIVATE mfplat mfuuid ole32 oleaut32 uuid propsys advapi32 shell32 user32)

# ---- tests ---------------------------------------------------------------------
enable_testing()

add_executable(pattern_test tests/pattern_test.cpp src/pattern.cpp src/feedproto.cpp)
add_test(NAME pattern_test COMMAND pattern_test)

add_executable(feed_test tests/feed_test.cpp src/feedproto.cpp src/pattern.cpp)
add_test(NAME feed_test COMMAND feed_test)

add_executable(rsvcam-smoke tests/smoke.cpp src/log.cpp)
target_link_libraries(rsvcam-smoke PRIVATE mfplat mfuuid ole32 advapi32 delayimp)
target_link_options(rsvcam-smoke PRIVATE /DELAYLOAD:mfplat.dll)
add_test(NAME smoke COMMAND rsvcam-smoke $<TARGET_FILE:rsvcam> ${CMAKE_BINARY_DIR})

# exports + no VC++ runtime dependency + admin manifest
add_test(NAME binaries
  COMMAND powershell -NoProfile -ExecutionPolicy Bypass -File ${CMAKE_CURRENT_SOURCE_DIR}/tests/check-binaries.ps1
          -Dll $<TARGET_FILE:rsvcam> -Exe $<TARGET_FILE:rsvcam-ctl>)
