#!/usr/bin/env bash
# Deploys from this machine, the same way CI does (.github/workflows/ci.yml):
# build, package one release, upload it next to the live one, switch atomically.
#
#   deploy/deploy.sh                                   # deploy@185.233.45.87
#   DEPLOY_TARGET=deploy@host DEPLOY_KEY=~/.ssh/key deploy/deploy.sh
#
# Roll back:  ssh deploy@host versalo-activate --list ; ssh deploy@host versalo-activate <id>
set -euo pipefail
cd "$(dirname "$0")/.."

TARGET="${DEPLOY_TARGET:-deploy@185.233.45.87}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/versalo_root_admin}"
SSH="ssh -i $KEY -o IdentitiesOnly=yes"
ID="$(date -u +%Y%m%d-%H%M%S)-$(git rev-parse --short HEAD 2>/dev/null || echo local)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "== Building release $ID"
npm run build
cp -R dist "$STAGE/public"
rsync -a --exclude-from=deploy/release-exclude.txt backend/ "$STAGE/backend/"
# Production dependencies only, resolved for the server's PHP 8.3 (composer.json platform).
docker run --rm -u "$(id -u):$(id -g)" -e COMPOSER_HOME=/tmp/composer -v "$STAGE/backend:/app" -w /app \
  composer:2 install --no-dev --prefer-dist --optimize-autoloader --classmap-authoritative --no-interaction --no-progress

echo "== Uploading to $TARGET"
rsync -az --chmod=D755,F644 --link-dest=/srv/versalo/current/ -e "$SSH" "$STAGE/" "$TARGET:/srv/versalo/releases/$ID/"

echo "== Activating"
$SSH "$TARGET" versalo-activate "$ID"
