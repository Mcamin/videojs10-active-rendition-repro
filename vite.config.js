// Vite dev server + a small network throttle for /media/ (so ABR switches happen on any machine).
// The page sets the rate through GET /__throttle?kbps=N (0 = no throttle).
import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { join, normalize, sep } from 'node:path';

const TYPES = { '.mpd': 'application/dash+xml', '.m3u8': 'application/vnd.apple.mpegurl', '.m4s': 'video/iso.segment' };
let kbps = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function throttleMedia() {
  return {
    name: 'throttle-media',
    configureServer(server) {
      const mediaDir = join(server.config.root, 'public', 'media');
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/__throttle') {
          kbps = Math.max(0, Number(url.searchParams.get('kbps')) || 0);
          res.setHeader('cache-control', 'no-store');
          res.end(String(kbps));
          return;
        }
        if (!url.pathname.startsWith('/media/') || !kbps) return next();
        const file = normalize(join(mediaDir, decodeURIComponent(url.pathname.slice('/media/'.length))));
        if (!file.startsWith(mediaDir + sep)) return next();
        let data;
        try {
          data = await readFile(file);
        } catch {
          return next();
        }
        const rate = kbps; // the rate when the request arrived
        res.writeHead(200, {
          'content-type': TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream',
          'content-length': data.length,
          'cache-control': 'no-store',
        });
        const chunk = 8 * 1024;
        for (let i = 0; i < data.length && !res.destroyed; i += chunk) {
          res.write(data.subarray(i, i + chunk));
          await sleep((Math.min(chunk, data.length - i) * 8) / rate); // bytes*8 / kbit/s = ms
        }
        res.end();
      });
    },
  };
}

export default defineConfig({
  plugins: [throttleMedia()],
  server: { headers: { 'cache-control': 'no-store' } },
});
