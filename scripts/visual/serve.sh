#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -R src public angular.json tsconfig*.json ngsw-config.json package*.json "$work/"
ln -s "$PWD/node_modules" "$work/node_modules"
cp scripts/visual/fixture.ts "$work/src/main.ts"
cd "$work"
echo 'window.__FITTRACK_CONFIG__ = {firebase:{apiKey:"visual",projectId:"demo-visual",authDomain:"example.invalid",appId:"demo"}}' >public/firebase-config.js
CI=true node_modules/.bin/ng serve --host 127.0.0.1 --port "${PORT:-4220}" --watch=false
