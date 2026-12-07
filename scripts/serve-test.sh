#!/usr/bin/env bash
# Serves the Astro build plus the Laravel API like production, for the Playwright tests.
# Uses local PHP when installed (CI), otherwise the official php:8.3-cli image,
# the same PHP version Ubuntu 24.04 runs on the server.
#
#   scripts/serve-test.sh <port> <rate-limit>
set -euo pipefail

PORT="${1:-4173}"
RATE_LIMIT="${2:-1000}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if [ ! -f "$ROOT/dist/index.html" ]; then
  echo "dist/ is missing: run npm run build first" >&2
  exit 1
fi
if [ ! -f "$ROOT/backend/vendor/autoload.php" ]; then
  echo "backend/vendor/ is missing: run composer install in backend/ first" >&2
  exit 1
fi

# A throwaway app key and database per server; nothing is written into the repo.
APP_ENV_VARS=(
  APP_ENV=testing APP_DEBUG=false APP_KEY="base64:$(printf 'versalo-e2e-key-%016d' 0 | base64)"
  LOG_CHANNEL=stderr LOG_LEVEL=error SESSION_DRIVER=array QUEUE_CONNECTION=sync
  CACHE_STORE=file DB_CONNECTION=sqlite LEAD_RATE_LIMIT="$RATE_LIMIT"
)

if command -v php >/dev/null 2>&1; then
  STATE="$ROOT/.test-db/$PORT"
  rm -rf "$STATE" && mkdir -p "$STATE/cache" "$STATE/views"
  export "${APP_ENV_VARS[@]}" DB_DATABASE="$STATE/database.sqlite" CACHE_FILE_PATH="$STATE/cache" VIEW_COMPILED_PATH="$STATE/views"
  touch "$DB_DATABASE"
  php "$ROOT/backend/artisan" migrate --force --no-interaction >/dev/null
  exec php -S "127.0.0.1:$PORT" -t "$ROOT/dist" "$ROOT/scripts/test-router.php"
fi

# Docker: state lives inside the container. (SQLite's WAL mode memory-maps its
# -shm file; on a macOS bind mount two processes doing that crash with SIGBUS.)
NAME="versalo-test-$PORT"
docker rm -f "$NAME" >/dev/null 2>&1 || true
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT INT TERM
ENV_FLAGS=()
for pair in "${APP_ENV_VARS[@]}" DB_DATABASE=/tmp/database.sqlite CACHE_FILE_PATH=/tmp/cache VIEW_COMPILED_PATH=/tmp/views; do
  ENV_FLAGS+=(-e "$pair")
done
docker run --rm --init --name "$NAME" -p "127.0.0.1:$PORT:$PORT" "${ENV_FLAGS[@]}" \
  -v "$ROOT/dist:/app/dist:ro" -v "$ROOT/backend:/app/backend:ro" -v "$ROOT/scripts:/app/scripts:ro" \
  php:8.3-cli sh -c 'mkdir -p /tmp/cache /tmp/views && touch /tmp/database.sqlite \
    && php /app/backend/artisan migrate --force --no-interaction >/dev/null \
    && exec php -S 0.0.0.0:'"$PORT"' -t /app/dist /app/scripts/test-router.php' &
wait $!
