#pragma once
// Keeps Windows from switching the screens off or going to sleep. Used while the stage screen is showing or the timer is running.
namespace keepawake {
void set(bool on);   // call as often as you like: it only acts when something changes
bool on();
}  // namespace keepawake
