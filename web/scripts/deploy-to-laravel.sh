#!/usr/bin/env bash
# Builds the customer web app + Super Admin + Merchant dashboards and publishes them into the Laravel public/ folder.
# Laravel (routes/web.php) serves index.html, admin.html and merchant.html; the apps call the same /api on the same origin.
set -euo pipefail
cd "$(dirname "$0")/.."
npx vite build
PUB=../backend/public
rm -rf "$PUB/assets"
cp -r dist/assets "$PUB/assets"
cp dist/index.html dist/admin.html dist/merchant.html "$PUB/"
# static files from web/public (images, icons) — never overwrite Laravel's own index.php / .htaccess / print.js
( cd dist && find . -maxdepth 1 -mindepth 1 ! -name assets ! -name '*.html' -exec cp -r {} "../$PUB/" \; )
echo "published to backend/public"
