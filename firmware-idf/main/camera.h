// Onboard OV2640 camera, streamed over Wi-Fi.
//
//   ws://roomba.local:81/camera    one binary WebSocket message per JPEG frame,
//                                  320x240, about 10 per second
//   http://roomba.local:81/capture a single JPEG (handy for curl or a quick look)
//
// The camera has its own server on port 81, separate from the robot link on
// port 80, so sending video can never delay a stop command.
//
// Frames are only ever held in memory while being sent: nothing is saved, to
// flash or to the SD card. See "Privacy" in OVERVIEW.md.
#pragma once

#include <stdbool.h>
#include "esp_err.h"

#define CAMERA_PORT 81

// Start the camera and its server. If no camera is found it prints why and
// returns an error; everything else keeps working.
esp_err_t camera_start(void);

// Print whether the camera is running, the frame rate and how many are watching.
void camera_print_status(void);
