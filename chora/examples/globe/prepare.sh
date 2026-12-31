#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p ../dist/globe/site
(
  cd ../dist/globe
  archive=cesium-1.124.0.tgz
  if [ ! -f "$archive" ]; then
    npm pack cesium@1.124.0 --ignore-scripts --silent --fetch-retries=1 --fetch-timeout=65000
  fi
  echo "7f6d804f331ed5f828b56c19887d1b7c0ed45afde469255c9de26bb6137e23d5  $archive" | shasum -a 256 -c -
  tar -xzf "$archive" package/Build/Cesium package/LICENSE.md
  cp -R package/Build/Cesium site/
  cp package/LICENSE.md site/Cesium/
)
node examples/globe/build.mjs
