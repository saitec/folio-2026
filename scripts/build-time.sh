#!/bin/bash
# Build the slim booking site (time.5aitec.com) into dist/.
# Same code as the folio, in time-only mode: one ring, one pane, Sai's faces everywhere.
set -e
[ -f .env ] || cp .env.example .env
VITE_TIME_ONLY=1 npm run build
bash scripts/slim-dist.sh
python3 scripts/time-head.py dist/index.html
cd dist
echo "time.5aitec.com" > CNAME
touch .nojekyll
echo "Built the time site in dist/."
