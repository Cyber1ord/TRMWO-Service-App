# Revival Studio native engine (`rs-engine`)

The heavy work of Revival Studio in one native program (C++17 + the FFmpeg libraries). The app (page) stays in charge; the engine does:

| Part | What it does |
|---|---|
| **Inputs** (`inputs.cpp`, `ndi.cpp`) | Cameras and capture cards (dshow / avfoundation / v4l2), files, rtmp/srt/rtsp links, pictures, test patterns, NDI (runtime loaded if installed), and "page" inputs (JPEG pictures from the app for sources only the app has). One thread each; the newest picture is kept as 4:2:0 YUV. Unplugged → tried again every 2 s. |
| **Sound** (`audio.cpp`) | Each sound input fills its own buffer; the mixer thread takes exactly 48 000 samples/s by the engine clock, stretching each input by at most 0.1 % (a gentle, damped lock on the buffer fill) so sound never drifts. Gaps covered softly; gain, mute, delay (0–2 s), pan per input; master; look-ahead limiter (never over the ceiling, -1 dBFS); meters. |
| **Compositor** (`compositor.cpp`) | The program at its own clock: boxes (full screen, picture-in-picture, crops, fitted), fades, fade to black, overlays from the app (RGBA, only changed rectangles are sent; only drawn parts are blended). Multiview/preview JPEGs for the app. |
| **Encode once** (`encode.cpp`) | One video encoder per picture size (NVENC / Quick Sync / AMF / VideoToolbox, else x264), one AAC (Windows' / Apple's own when available). Every destination and the recording take the same packets. |
| **Outputs** (`outputs.cpp`) | One thread and queue per destination: starts on a key picture, skips ahead when the line is too slow (> 3 s waiting), reconnects by itself (2 → 30 s), never holds up the others. Recordings never skip (MP4 fragmented, MKV, TS, MOV, MXF). |
| **Control** (`net.cpp`, `engine.cpp`) | One local TCP connection (127.0.0.1, secret token). Messages: 4-byte length, 1-byte kind (0 JSON, 1 overlay RGBA, 2 preview JPEG, 3 page-input JPEG). |

The helper starts it (`app/engine-link.js`) and passes messages; the page module is `app/js/engine.js` (Stream settings → **Native engine (test)**).

## Commands (JSON, kind 0)
`hello{token}`, `devices`, `encoders`, `program.size{w,h,fps}`, `input.add{id,name,kind,format,url,opts,audio}`, `input.remove{id}`, `inputs`,
`sound.add{id,name,format,url,opts}`, `sound.remove{id}`, `sound.set{id,gainDb,mute,delayMs,pan,program}`, `sound.master{gainDb,limiter,ceilingDb}`, `levels`,
`cut{scene}`, `transition{scene,kind,ms}`, `preview.set{scene}`, `ftb{on,ms}`, `overlay.show{id,on,fadeMs,z}`, `overlay.clear{id|all}`,
`stream.config{video{kbps,encoder},audio{kbps}}`, `stream.start{…,outputs[]}`, `dest.start{output}`, `dest.stop{id}`, `stream.stop`,
`record.start{id,url,codec,acodec,kbps}`, `record.stop{id}`, `keyframe`, `ndi.out{on,name}`, `preview{on,fps,w,h,inputs[]}`, `stats`, `quit`.
A scene is an input id, or `{boxes:[{input,x,y,w,h,cx,cy,cw,ch,opacity,fit}]}` (all 0..1). Events: `log`, `levels` (10/s), `stats` (1/s), `dest`.

## Build
- Windows: `scripts/build-engine.ps1` (Visual Studio + BtbN FFmpeg shared GPL) → `app/engine/rs-engine.exe` + DLLs.
- Mac / Linux: `scripts/build-engine.sh [out] [arch]` (FFmpeg + x264 from source, static) → one `rs-engine`.
- CI: **Build the native engine** (by hand), or Release with **engine** ticked. Nothing builds it automatically.

## Tests
`rs-engine-tests` (31): JSON, the sound lock over 5 minutes (made-up clock), gaps, limiter, recording sync (sound and picture start together, same length, right pitch), overlay in the picture, picture-in-picture, one encoder per size, a broken destination alone, every destination starting at 0 on a key picture.
App + engine: `tests/e2e/engine.test.js` (RS_ENGINE=path): cameras moved to the engine, tiles show its pictures, cuts, the page's verse overlay on the engine program, a page-only source, going live (H.264 + AAC at program size, the mixer's sound, no gaps), the stream status, recording.
