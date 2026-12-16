import '@videojs/html/media/hls-video';
import '@videojs/html/media/hlsjs-video';
import '@videojs/html/media/dash-video';
import '@videojs/html/media/shaka-video';
// Shaka Player on its own, without Video.js: the same shaka-player version that
// @videojs/shaka-video ships (5.2.4), to tell Shaka's behaviour from Video.js's mapping.
import shaka from 'shaka-player';

const SOURCES = {
  'hls-video': '/media/master.m3u8',
  'hlsjs-video': '/media/master.m3u8',
  'dash-video': '/media/manifest.mpd',
  'shaka-video': '/media/manifest.mpd',
  'shaka-player': '/media/manifest.mpd',
};
// Defaults fit the 48 s stream with 4 s segments; override for experiments:
//   ?run=<ms>&slow=<ms>&kbps=<slow kbit/s>&fast=<kbit/s after the slow phase, 0 = unlimited>
// The fast phase is limited (5 Mbit/s) on purpose: from an unlimited local server the body chunks arrive in
// < 5 ms, and SPF's bandwidth estimator drops samples shorter than 5 ms, so <hls-video> never saw the
// bandwidth go up and never switched up.
const q = new URLSearchParams(location.search);
const RUN_MS = Number(q.get('run') ?? 45_000);
const SLOW_MS = Number(q.get('slow') ?? 8_000);
const SLOW_KBPS = Number(q.get('kbps') ?? 500);
const FAST_KBPS = Number(q.get('fast') ?? 5000);
const throttle = (kbps) => fetch(`/__throttle?kbps=${kbps}`, { cache: 'no-store' });

const results = (window.__results = {});
const summary = document.getElementById('summary');
const nowLine = document.getElementById('now');
const playerBox = document.getElementById('player');
let timers = [];

async function run(tag) {
  for (const t of timers) clearInterval(t), clearTimeout(t);
  timers = [];
  playerBox.replaceChildren();
  nowLine.textContent = '';
  nowLine.className = '';
  await throttle(SLOW_KBPS);

  const plainShaka = tag === 'shaka-player';
  const media = document.createElement(plainShaka ? 'video' : tag);
  media.muted = true;
  media.autoplay = true;
  media.setAttribute('playsinline', '');
  const table = document.createElement('table');
  table.innerHTML = '<tr><th>time</th><th class="kind">what</th><th>height</th><th>playhead</th></tr>';
  playerBox.append(media, table);

  const log = [];
  results[tag] = log;
  const t0 = performance.now();
  const add = (kind, height, cls) => {
    const row = { t: Math.round(performance.now() - t0), kind, height, playhead: Number(media.currentTime.toFixed(2)) };
    log.push(row);
    const tr = table.insertRow();
    tr.className = cls;
    tr.innerHTML = cls === 'note'
      ? `<td>${row.t} ms</td><td colspan="3">${kind}</td>`
      : `<td>${row.t} ms</td><td class="kind">${kind}</td><td>${height ?? '–'}p</td><td>${row.playhead.toFixed(2)} s</td>`;
  };

  // Video.js media: the videoRenditions "active" flag. Plain Shaka: Shaka's own track.active
  // (the signal @videojs/shaka-video maps to "active"), plus Shaka's mediaqualitychanged event,
  // which reports the rendition that is actually rendered.
  let player;
  let shakaRendered;
  const activeHeight = () => {
    if (plainShaka) return player?.getVideoTracks?.().find((t) => t.active)?.height;
    for (const r of media.videoRenditions ?? []) if (r.active) return r.height;
    return undefined;
  };
  let lastRendered;
  let renderedMismatchMs = 0;
  let lastActive;
  let lastShown;
  let mismatchMs = 0;
  let lastTick = performance.now();
  timers.push(setInterval(() => {
    const now = performance.now();
    const a = activeHeight();
    const s = media.videoHeight || undefined;
    const dt = now - lastTick;
    if (a !== undefined && s !== undefined && a !== s && !media.paused) mismatchMs += dt;
    lastTick = now;
    if (plainShaka && shakaRendered !== undefined && s !== undefined && shakaRendered !== s && !media.paused) renderedMismatchMs += dt;
    if (a !== lastActive) add(plainShaka ? 'active (Shaka track.active)' : 'active', (lastActive = a), 'active');
    if (plainShaka && shakaRendered !== lastRendered) add('rendered (Shaka mediaqualitychanged)', (lastRendered = shakaRendered), 'rendered');
    if (s !== lastShown) add('on screen', (lastShown = s), 'screen');
    if (plainShaka) results[tag].renderedMismatchMs = Math.round(renderedMismatchMs);
    // Live line: what Video.js reports as active vs what is decoded on screen right now.
    const differ = a !== undefined && s !== undefined && a !== s;
    nowLine.textContent = `now: active ${a ?? '–'}p | on screen ${s ?? '–'}p${plainShaka ? ` | Shaka mediaqualitychanged ${shakaRendered ?? '–'}p` : ''}${differ ? '  ← differ' : ''}`;
    nowLine.className = differ ? 'mismatch' : '';
    summary.textContent = `${tag}: "active" differed from the picture on screen for ${(mismatchMs / 1000).toFixed(1)} s so far`
      + (plainShaka ? `; Shaka's mediaqualitychanged differed for ${(renderedMismatchMs / 1000).toFixed(1)} s` : '');
    results[tag].mismatchMs = Math.round(mismatchMs);
  }, 20));
  timers.push(setTimeout(async () => {
    await throttle(FAST_KBPS);
    add(`bandwidth raised (${SLOW_KBPS} kbit/s → ${FAST_KBPS ? `${FAST_KBPS} kbit/s` : 'unlimited'})`, undefined, 'note');
  }, SLOW_MS));
  timers.push(setTimeout(() => {
    for (const t of timers) clearInterval(t);
    media.pause();
    add('run finished', undefined, 'note');
    results[tag].done = true;
  }, RUN_MS));

  if (plainShaka) {
    shaka.polyfill.installAll();
    player = new shaka.Player();
    await player.attach(media);
    player.configure({ streaming: { observeQualityChanges: true } });
    player.addEventListener('mediaqualitychanged', (e) => {
      if (e.mediaQuality?.contentType === 'video') shakaRendered = e.mediaQuality.height;
    });
    add(`started at ${SLOW_KBPS} kbit/s, Shaka Player ${shaka.Player.version} without Video.js, src ${SOURCES[tag]}`, undefined, 'note');
    await player.load(SOURCES[tag]);
    return;
  }
  media.src = SOURCES[tag];
  add(`started at ${SLOW_KBPS} kbit/s, src ${SOURCES[tag]}`, undefined, 'note');
}

for (const b of document.querySelectorAll('button[data-tag]')) b.addEventListener('click', () => run(b.dataset.tag));
const auto = q.get('engine');
if (auto && SOURCES[auto]) run(auto);
