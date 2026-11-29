#!/usr/bin/env bash
# Publish docs/ to the directory the host Caddy serves at https://tando.iohtechco.com/docs/.
#   /docs/            public product docs (no login)
#   /docs/internal/   team docs (Caddy basic auth, see /etc/caddy/Caddyfile)
# Source files (.md, .pdf, deck build inputs) are never published.
set -euo pipefail
SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${1:-/var/www/aiops-docs}"

rsync -a --delete --delete-excluded \
  --exclude '*.md' --exclude '*.pdf' --exclude 'publish.sh' \
  --exclude 'deck/build' --exclude 'deck/ref' --exclude 'deck/assets' \
  --exclude 'deck/*Technical-Deck.pptx' \
  --exclude 'deck/Sahabat-Ops-*.pptx' \
  --exclude 'internal/deck' \
  "$SRC/" "$DEST/"

# The technical deck is for the team only, so it is served from the internal area.
mkdir -p "$DEST/internal/deck"
cp -p "$SRC/deck/Tando-Technical-Deck.pptx" "$DEST/internal/deck/"
echo "Published $SRC -> $DEST"
