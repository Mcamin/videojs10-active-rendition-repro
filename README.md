# Video.js 10: `active` rendition vs the rendition on screen

A minimal reproduction for Video.js 10 (`@videojs/html` 10.8.0, the same code in 10.9.0).

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/Mcamin/videojs10-active-rendition-repro)

`@videojs/media` documents `activeVideoRendition` as the "video rendition currently playing, including when
automatic ABR is selected". The media elements set each rendition's `active` flag from different engine
signals. Only some of those signals mean "on screen":

| Media | `active` is set from |
|---|---|
| `<hlsjs-video>` | `LEVEL_SWITCHED` (the switch is effective) |
| `<dash-video>` | `QUALITY_CHANGE_RENDERED`, and `getCurrentRepresentationForType('video')` at stream start |
| `<shaka-video>` | `variantchanged` / `adaptation` + `getVideoTracks()[].active` (the variant being streamed) |
| `<hls-video>` (SPF) | `selectedVideoTrackId` (the ABR choice for loading) |

The page also has **Shaka Player alone**: the same `shaka-player` 5.2.4 that `<shaka-video>` ships, without
Video.js, on the same stream. It logs Shaka's own `track.active`, which Shaka documents as "the track being
streamed (another track may be visible/audible in the buffer)", and Shaka's `mediaqualitychanged` event
(with `streaming.observeQualityChanges`), which reports the rendition that is rendered.

## What the page does

1. Pick an engine. The page plays a short synthetic stream (3 renditions: 144p, 216p, 288p; the height is burned
   into the picture). All renditions are smaller than the 640 px player, so the engines' cap-to-player-size never
   removes one, whatever the window size.
2. The dev server throttles the stream to 500 kbit/s for the first 6 s, then removes the limit, so ABR switches
   while segments of other renditions are still buffered. No DevTools needed.
3. Every 20 ms the page compares the `active` rendition's height with `videoHeight` (the decoded picture) and logs
   each change with the playhead, plus the total time the two differed. A live line under the buttons shows
   `now: active …p | on screen …p` and turns red while the two differ.

## Example run (headless Chromium 159, Linux; same result at 1280 px and 520 px window width)

| Media | `active` differed from the picture | Example |
|---|---|---|
| `<shaka-video>` | 9.9 s of 24 s | `active` = 288p at playhead 8.07 s; 288p on screen at 17.99 s |
| `<hls-video>` (SPF) | 2.1 s | `active` = 216p at playhead 1.93 s; 216p on screen at 4.00 s |
| `<dash-video>` | 2.1 s | `active` = 288p at playhead 4.21 s; 288p on screen at 6.01 s (`active` follows dash.js's `QUALITY_CHANGE_RENDERED`, which fired early) |
| `<hlsjs-video>` | 0.0 s | `active` follows the picture within ~20–40 ms |
| Shaka Player alone: `track.active` | 9.9 s | same as `<shaka-video>`: 288p at playhead 8.08 s; on screen at 18.00 s |
| Shaka Player alone: `mediaqualitychanged` | 0.0–0.1 s | 288p reported at playhead 18.04 s; on screen at 18.00 s |

Exact numbers vary from run to run; the pattern does not.

## Run locally

```sh
npm install
npm run dev          # http://localhost:5173
```

Open `/?engine=shaka-video` (or `hls-video`, `dash-video`, `hlsjs-video`) to start a run directly.
`scripts/gen-stream.sh` rebuilds the test stream with ffmpeg; the generated files are committed.

## Licence

MIT. The test stream is synthetic (ffmpeg `testsrc2` and a sine tone).
