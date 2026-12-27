#!/bin/sh
# A .jpl file is a plain tar archive of the plugin files
set -e
cd "$(dirname "$0")"
mkdir -p dist
tar --format=ustar -cf dist/com.agteamdev.onetree.jpl -C src manifest.json index.js panel.js panel.css
echo "Built dist/com.agteamdev.onetree.jpl"
