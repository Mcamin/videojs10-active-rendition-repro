# Video.js 10: `active` rendition vs the rendition on screen

A minimal reproduction for Video.js 10 (`@videojs/html` 10.8.0, the same code in 10.9.0).

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/Mcamin/videojs10-active-rendition-repro)

## Status

- Reported upstream as [videojs/video.js#10017](https://github.com/videojs/video.js/issues/10017): open and
  labelled `confirmed` (checked 16 Dec 2026).
- 16 Dec 2026 ([#1](https://github.com/Mcamin/videojs10-active-rendition-repro/pull/1)): 48 s stream with 4 s
  segments and the fast phase limited to 5 Mbit/s, so every engine, `<hls-video>` included, now switches up
  reliably on StackBlitz as well as locally (see step 2 below).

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

1. Pick an engine. The page plays a short synthetic stream (48 s, 4 s segments; 3 renditions: 144p, 216p, 288p;
   the height is burned into the picture). All renditions are smaller than the 640 px player, so the engines' cap-to-player-size never
   removes one, whatever the window size.
2. The dev server throttles the stream to 500 kbit/s for the first 8 s, then raises the limit to 5 Mbit/s, so ABR
   switches while segments of other renditions are still buffered. No DevTools needed. The second phase is
   limited on purpose: from an unlimited local (or in-browser) server a segment arrives in under 5 ms, and SPF's
   bandwidth estimator drops samples shorter than 5 ms (`minDuration` in `spf/network/bandwidth-estimator`), so
   `<hls-video>` never saw the bandwidth go up and never switched back up. Override with
   `?kbps=<slow>&fast=<fast, 0 = unlimited>&slow=<ms>&run=<ms>`.
3. Every 20 ms the page compares the `active` rendition's height with `videoHeight` (the decoded picture) and logs
   each change with the playhead, plus the total time the two differed. A live line under the buttons shows
   `now: active …p | on screen …p` and turns red while the two differ.

## Example runs (headless Chromium 160, Linux, 16 Dec 2026)

Time `active` differed from the picture during a 45 s run, with the dev server answering at once and with
150 ms added before every media response (roughly what an in-browser dev server like StackBlitz adds). Every
engine switched 144/216p → 288p after the bandwidth went up.

| Media | no added delay | 150 ms per request |
|---|---|---|
| `<hls-video>` (SPF) | 15.8 s | 13.3 s |
| `<shaka-video>` | 9.7 s | 9.8 s |
| `<dash-video>` | 3.6 s | 2.8 s |
| `<hlsjs-video>` | 0.0 s | 0.0 s |
| Shaka Player alone: `track.active` | 9.7 s | 9.8 s |
| Shaka Player alone: `mediaqualitychanged` | 0.1 s | 0.1 s |

The first version (24 s stream, 2 s segments, limit removed entirely) gave the same pattern locally but missed
the `<hls-video>` up-switch on StackBlitz, for the reason in step 2.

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
