cmake_minimum_required(VERSION 3.21)
project(RevivalStudioTimer VERSION 1.2.0 LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
option(BUILD_GUI "Build the Qt window (needs Qt 6)" ON)

add_library(timer_core STATIC src/timer_core.cpp src/service_plan.cpp src/screen_find.cpp)
target_include_directories(timer_core PUBLIC src)

enable_testing()
add_executable(core_tests tests/core_tests.cpp)
target_link_libraries(core_tests PRIVATE timer_core)
add_test(NAME core_tests COMMAND core_tests)

if(BUILD_GUI)
  find_package(Qt6 REQUIRED COMPONENTS Widgets Network Test)
  set(CMAKE_AUTOMOC ON)
  set(CMAKE_AUTORCC ON)
  set(RS_RC "")
  if(WIN32)
    set(RS_RC res/app.rc)
  endif()
  # everything but main.cpp, so that the window tests use exactly the same code as the program
  add_library(timer_gui OBJECT res/resources.qrc
    src/ControlServer.cpp src/ControlServer.h src/Dash.cpp src/Dash.h src/KeepAwake.cpp src/KeepAwake.h src/Look.h
    src/MainWindow.cpp src/MainWindow.h src/MainWindowUi.cpp src/NdiIn.cpp src/NdiIn.h src/NdiLib.cpp src/NdiLib.h src/NdiOut.cpp src/NdiOut.h
    src/ScreenCard.cpp src/ScreenCard.h src/StageWindow.cpp src/StageWindow.h src/Theme.cpp src/Theme.h)
  target_compile_definitions(timer_gui PUBLIC TIMER_VERSION="${PROJECT_VERSION}")
  target_link_libraries(timer_gui PUBLIC timer_core Qt6::Widgets Qt6::Network)
  add_executable(RevivalStudioTimer WIN32 ${RS_RC} src/main.cpp)
  target_link_libraries(RevivalStudioTimer PRIVATE timer_gui)
  # presses the real buttons and keys of the real window
  add_executable(ui_tests tests/ui_tests.cpp)
  target_link_libraries(ui_tests PRIVATE timer_gui Qt6::Test)
  add_test(NAME ui_tests COMMAND ui_tests)
  set_tests_properties(ui_tests PROPERTIES ENVIRONMENT "QT_QPA_PLATFORM=offscreen")
endif()
