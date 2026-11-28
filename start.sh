#!/bin/bash
# Peluncur lokal (mis. dari Spotlight): build bila perlu, jalankan server di port 3333, buka browser.
# Server tetap berjalan sampai dimatikan: kill $(lsof -ti :3333)
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT=3333
NODE_BIN="$(command -v node || echo /Users/gahasapurba/.nvm/versions/node/v24.16.0/bin/node)"

cd "$DIR"
if [ ! -f dist/index.html ]; then
  npm run build >/dev/null
fi

if ! lsof -ti :$PORT >/dev/null 2>&1; then
  nohup "$NODE_BIN" "$DIR/server.cjs" > /dev/null 2>&1 &
  sleep 1
fi

open "http://localhost:$PORT"
