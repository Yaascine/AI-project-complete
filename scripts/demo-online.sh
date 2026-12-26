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
# cloudflared's own quick-tunnel request gives up after 15 s, but on some
# networks Cloudflare's link service takes 20-35 s to answer. So we ask for
# the link ourselves with a longer timeout, then give cloudflared the result.
url=""
for attempt in 1 2 3; do
	echo "Asking Cloudflare for a public link (try $attempt, can take up to a minute)..."
	if curl -s -m 90 -X POST https://api.trycloudflare.com/tunnel -o "$LOG_DIR/link.json" &&
		creds=$(python3 - "$LOG_DIR/link.json" <<'PY'
import base64, json, sys
r = json.load(open(sys.argv[1]))["result"]
token = {"a": r["account_tag"], "t": r["id"], "s": r["secret"]}
print(r["hostname"], base64.b64encode(json.dumps(token).encode()).decode())
PY
		); then
		url="https://${creds%% *}"
		token="${creds#* }"
		break
	fi
	echo "  No answer from Cloudflare, trying again..."
	sleep 2
done
[ -n "$url" ] || {
	echo "Cloudflare did not give a link after 3 tries. Check the internet"
	echo "connection (try a phone hotspot) and run this again."
	exit 1
}

echo "Connecting the tunnel..."
TUNNEL_TOKEN="$token" cloudflared tunnel --no-autoupdate run --url "http://127.0.0.1:$PORT" >"$LOG_DIR/tunnel.log" 2>&1 &
pids+=($!)
for _ in $(seq 1 60); do
	grep -q "Registered tunnel connection" "$LOG_DIR/tunnel.log" && break
	sleep 1
done
grep -q "Registered tunnel connection" "$LOG_DIR/tunnel.log" || {
	echo "The tunnel did not connect, see $LOG_DIR/tunnel.log"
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
