#!/usr/bin/env bash
# Online demo: runs the whole game on this Mac and shares it through a
# temporary Cloudflare link (https://<random>.trycloudflare.com).
# Open that link on any computer, e.g. the classroom PC.
# Press Ctrl+C to stop: the game, the tunnel and the link all stop.
#
#   npm run demo:online
#
# Needs: cloudflared (brew install cloudflared). No Cloudflare account.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT=3000
LOG_DIR="$(mktemp -d)"
pids=()

cleanup() {
	echo
	echo "Stopping the demo..."
	for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
	wait 2>/dev/null || true
	echo "Stopped. The link no longer works."
}
trap cleanup EXIT INT TERM

command -v cloudflared >/dev/null || {
	echo "cloudflared is missing. Install it with: brew install cloudflared"
	exit 1
}

# 1. Port free + local model ready (same checks as npm start)
node scripts/check-ports.mjs "$PORT"
node scripts/ollama.mjs

# 2. Build the website so it calls the API on its own address (/api)
echo "Building the website..."
VITE_BACKEND_URL=/api npm --prefix frontend run build >"$LOG_DIR/build.log" 2>&1 || {
	echo "Build failed, see $LOG_DIR/build.log"
	exit 1
}

# 3. Backend serves the website and the API on one port
echo "Starting the game server..."
npm --prefix backend start >"$LOG_DIR/backend.log" 2>&1 &
pids+=($!)
for _ in $(seq 1 60); do
	curl -sf "http://127.0.0.1:$PORT/" >/dev/null && break
	sleep 1
done
curl -sf "http://127.0.0.1:$PORT/" >/dev/null || {
	echo "Game server did not start, see $LOG_DIR/backend.log"
	exit 1
}

# 4. Keep the Mac awake while the demo runs
caffeinate -dimsu &
pids+=($!)

# 5. Open the tunnel and print the link
url=""
for attempt in 1 2 3 4 5; do
	echo "Opening the public link (try $attempt)..."
	cloudflared tunnel --no-autoupdate --url "http://127.0.0.1:$PORT" >"$LOG_DIR/tunnel.log" 2>&1 &
	tunnel_pid=$!
	for _ in $(seq 1 60); do
		# api.trycloudflare.com is Cloudflare's own address, not our link
		url=$(grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | grep -v '//api\.' | head -1 || true)
		[ -n "$url" ] && break
		kill -0 "$tunnel_pid" 2>/dev/null || break # cloudflared gave up
		sleep 1
	done
	if [ -n "$url" ]; then
		pids+=("$tunnel_pid")
		break
	fi
	kill "$tunnel_pid" 2>/dev/null || true
	echo "  Cloudflare did not answer in time, trying again..."
	sleep 2
done
[ -n "$url" ] || {
	echo "No link from Cloudflare after 5 tries. Check the internet connection"
	echo "(try a phone hotspot). Log: $LOG_DIR/tunnel.log"
	exit 1
}
printf '%s' "$url" | pbcopy

cat <<EOF

==============================================================
  Exam Cell AI is online at:

      $url

  (copied to the clipboard; it can take ~30 s to start working)
  Local copy:  http://localhost:$PORT
  Logs:        $LOG_DIR
  Press Ctrl+C to stop the demo and close the link.
==============================================================

EOF
wait
