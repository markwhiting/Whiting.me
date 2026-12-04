#!/usr/bin/env bash
# Prints the built CV to a PDF with headless Chrome, so every reader gets the
# same paginated, page-numbered file whatever browser they use. The PDF is
# written where the CV page's PDF link (data-cv-pdf) points, so the link and
# the file always come from the same build.
#
# usage: .github/scripts/cv-pdf.sh [site_dir] [output_pdf]
#   site_dir    built Jekyll site (default: _site)
#   output_pdf  override the output path (e.g. to preview locally)
#   CHROME      path to a Chrome/Chromium binary (default: found on PATH or in /Applications)
set -euo pipefail

site="${1:-_site}"
port="${PORT:-4100}"

if [ -n "${2:-}" ]; then
  out="$2"
else
  name="$(python3 -c '
import re, sys, urllib.parse
html = open(sys.argv[1], encoding="utf-8").read()
link = re.search(r"<a data-cv-pdf href=\"/([^\"]+)\"", html)
sys.exit("No data-cv-pdf link on the CV page") if not link else print(urllib.parse.unquote(link.group(1)))
' "$site/cv.html")"
  out="$site/$name"
fi
out="$(cd "$(dirname "$out")" && pwd)/$(basename "$out")"

chrome="${CHROME:-}"
if [ -z "$chrome" ]; then
  for candidate in google-chrome chromium chromium-browser "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; do
    if command -v "$candidate" >/dev/null 2>&1 || [ -x "$candidate" ]; then chrome="$candidate"; break; fi
  done
fi
[ -n "$chrome" ] || { echo "No Chrome found; set CHROME" >&2; exit 1; }

python3 -m http.server "$port" --bind 127.0.0.1 --directory "$site" >/dev/null 2>&1 &
server=$!
trap 'kill "$server"' EXIT
for _ in $(seq 1 50); do
  curl -sf "http://127.0.0.1:$port/cv.html" >/dev/null && break
  sleep 0.2
done

"$chrome" --headless --disable-gpu --no-pdf-header-footer --virtual-time-budget=10000 \
  --print-to-pdf="$out" "http://127.0.0.1:$port/cv.html" 2>/dev/null

# Fail loudly rather than publish a missing or broken PDF.
[ "$(head -c 4 "$out")" = "%PDF" ] || { echo "Not a PDF: $out" >&2; exit 1; }
echo "Wrote $out ($(wc -c < "$out" | tr -d ' ') bytes)"
