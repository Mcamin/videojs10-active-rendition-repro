import '@videojs/html/media/hls-video';
import '@videojs/html/media/hlsjs-video';
import '@videojs/html/media/dash-video';
import '@videojs/html/media/shaka-video';

const SOURCES = {
  'hls-video': '/media/master.m3u8',
  'hlsjs-video': '/media/master.m3u8',
  'dash-video': '/media/manifest.mpd',
  'shaka-video': '/media/manifest.mpd',
};
const RUN_MS = 25_000;
const SLOW_MS = 6_000;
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
  await throttle(500);

  const media = document.createElement(tag);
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

  const activeHeight = () => {
    for (const r of media.videoRenditions ?? []) if (r.active) return r.height;
    return undefined;
  };
  let lastActive;
  let lastShown;
  let mismatchMs = 0;
  let lastTick = performance.now();
  timers.push(setInterval(() => {
    const now = performance.now();
    const a = activeHeight();
    const s = media.videoHeight || undefined;
    if (a !== undefined && s !== undefined && a !== s && !media.paused) mismatchMs += now - lastTick;
    lastTick = now;
    if (a !== lastActive) add('active', (lastActive = a), 'active');
    if (s !== lastShown) add('on screen', (lastShown = s), 'screen');
    // Live line: what Video.js reports as active vs what is decoded on screen right now.
    const differ = a !== undefined && s !== undefined && a !== s;
    nowLine.textContent = `now: active ${a ?? '–'}p | on screen ${s ?? '–'}p${differ ? '  ← differ' : ''}`;
    nowLine.className = differ ? 'mismatch' : '';
    summary.textContent = `${tag}: "active" differed from the picture on screen for ${(mismatchMs / 1000).toFixed(1)} s so far`;
    results[tag].mismatchMs = Math.round(mismatchMs);
  }, 20));
  timers.push(setTimeout(async () => {
    await throttle(0);
    add('bandwidth limit removed (500 kbit/s → unlimited)', undefined, 'note');
  }, SLOW_MS));
  timers.push(setTimeout(() => {
    for (const t of timers) clearInterval(t);
    media.pause();
    add('run finished', undefined, 'note');
    results[tag].done = true;
  }, RUN_MS));

  media.src = SOURCES[tag];
  add(`started at 500 kbit/s, src ${SOURCES[tag]}`, undefined, 'note');
}

for (const b of document.querySelectorAll('button[data-tag]')) b.addEventListener('click', () => run(b.dataset.tag));
const auto = new URLSearchParams(location.search).get('engine');
if (auto && SOURCES[auto]) run(auto);
