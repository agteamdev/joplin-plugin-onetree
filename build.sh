#!/bin/sh
# A .jpl file is a plain tar archive of the plugin files
set -e
cd "$(dirname "$0")"
id=com.agteamdev.onetree
mkdir -p dist publish release
tar --format=ustar -cf "dist/$id.jpl" -C src manifest.json index.js panel.js panel.css
# publish/ is what npm ships to the Joplin plugin directory
cp "dist/$id.jpl" "publish/$id.jpl"
node -e '
const fs = require("fs");
const run = c => { try { return require("child_process").execSync(c, { stdio: "pipe" }).toString().trim(); } catch (e) { return ""; } };
const info = JSON.parse(fs.readFileSync("src/manifest.json"));
info._publish_hash = "sha256:" + require("crypto").createHash("sha256").update(fs.readFileSync("publish/'"$id"'.jpl")).digest("hex");
info._publish_commit = run("git rev-parse --abbrev-ref HEAD") + ":" + run("git rev-parse HEAD");
fs.writeFileSync("publish/'"$id"'.json", JSON.stringify(info, null, "\t"));
'
version=$(node -p 'require("./src/manifest.json").version')
cp "dist/$id.jpl" "release/joplin-plugin-onetree-$version.jpl"
echo "Built dist/$id.jpl, publish/ and release/joplin-plugin-onetree-$version.jpl"
