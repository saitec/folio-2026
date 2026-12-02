#!/bin/bash
# Build the site and publish dist/ to the gh-pages branch (served at https://saitec.github.io/folio-2026/).
set -e
[ -f .env ] || cp .env.example .env
npm run build
cd dist
find . -name "*.wav" -delete
touch .nojekyll
cp ../license.md LICENSE.md
git init -q -b gh-pages
git add -A
git commit -qm "Deploy folio 2026"
git push -f "$(git -C .. remote get-url origin)" gh-pages
rm -rf .git
echo "Deployed. Live in about a minute."
