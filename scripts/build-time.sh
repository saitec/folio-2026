#!/bin/bash
# Build the slim booking site (time.5aitec.com) into dist/.
# Same code as the game, in time-only mode: one island, one pane, Sai's faces everywhere.
set -e
[ -f .env ] || cp .env.example .env
VITE_TIME_ONLY=1 npm run build
bash scripts/slim-dist.sh
bash scripts/slim-time.sh
TIME_URL="${TIME_DOMAIN:+https://$TIME_DOMAIN/}" python3 scripts/time-head.py dist/index.html
cd dist
# Custom domain only once DNS points here: TIME_DOMAIN=time.5aitec.com npm run build:time
[ -n "$TIME_DOMAIN" ] && echo "$TIME_DOMAIN" > CNAME
touch .nojekyll
echo "Built the time site in dist/: $(du -sh . | cut -f1)"
