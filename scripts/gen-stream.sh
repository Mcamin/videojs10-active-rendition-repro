#!/usr/bin/env bash
# Generates the synthetic test stream in public/media/ (needs ffmpeg). The files are committed,
# so you only need this to rebuild them. One set of CMAF segments serves both manifests:
#   public/media/manifest.mpd  (DASH)   public/media/master.m3u8  (HLS)
# 3 H.264 renditions (144p 100 kbit/s, 216p 250 kbit/s, 288p 550 kbit/s) + AAC, 48 s, 4 s segments.
# Longer segments make the engines' bandwidth estimate less sensitive to per-request latency (e.g. the
# in-browser dev server on StackBlitz), so the up-switch the page looks for happens reliably.
# All are smaller than the 640 px player, so the players' cap-to-player-size never removes one.
# Picture: ffmpeg's testsrc2 with the rendition's height burned in, so you can see which one is on screen.
set -euo pipefail
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/media"
command -v ffmpeg >/dev/null || { echo "ffmpeg not found" >&2; exit 1; }
rm -rf "$OUT" && mkdir -p "$OUT" && cd "$OUT"
label() { echo "scale=-2:$1,drawtext=text='$1p':fontsize=$(( $1 / 4 )):fontcolor=white:box=1:boxcolor=black@0.6:x=(w-tw)/2:y=(h-th)/2"; }
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "testsrc2=size=512x288:rate=25" \
  -f lavfi -i "sine=frequency=440:sample_rate=48000" \
  -map 0:v -map 0:v -map 0:v -map 1:a -t 48 \
  -c:v libx264 -preset veryfast -profile:v main -pix_fmt yuv420p \
  -g 100 -keyint_min 100 -sc_threshold 0 -bf 0 \
  -filter:v:0 "$(label 144)" -b:v:0 100k -maxrate:v:0 110k -bufsize:v:0 200k \
  -filter:v:1 "$(label 216)" -b:v:1 250k -maxrate:v:1 275k -bufsize:v:1 500k \
  -filter:v:2 "$(label 288)" -b:v:2 550k -maxrate:v:2 605k -bufsize:v:2 1100k \
  -c:a aac -b:a 64k -ac 2 \
  -f dash -seg_duration 4 -use_template 1 -use_timeline 0 \
  -adaptation_sets "id=0,streams=v id=1,streams=a" \
  -init_seg_name 'init-$RepresentationID$.m4s' \
  -media_seg_name 'seg-$RepresentationID$-$Number%05d$.m4s' \
  -hls_playlist 1 -hls_master_name master.m3u8 \
  manifest.mpd
# SPF (<hls-video>) treats a playlist without PLAYLIST-TYPE:VOD as live; ffmpeg's DASH muxer omits the tag.
for f in media_*.m3u8; do
  grep -q '^#EXT-X-PLAYLIST-TYPE' "$f" || sed -i 's/^#EXT-X-TARGETDURATION:/#EXT-X-PLAYLIST-TYPE:VOD\n&/' "$f"
done
echo "generated $(ls | wc -l) files, $(du -sh . | cut -f1)"
