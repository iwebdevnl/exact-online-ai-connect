#!/usr/bin/env bash
# Rebuilds plugins/exact-online-lite from plugins/exact-online.
#
# The lite folder is the one submitted to Anthropic's plugin directory. The
# directory accepts only Markdown, text, JSON, YAML and images from
# organizations that are not Verified, so it carries the commands and the
# skills that need no bundled scripts. Its README.md is maintained by hand.
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=plugins/exact-online
DST=plugins/exact-online-lite
SKILLS=(creditcard-aflettering mollie-afletteren)

mkdir -p "$DST/.claude-plugin" "$DST/skills"
cp "$SRC/.claude-plugin/plugin.json" "$SRC/.claude-plugin/icon.png" "$DST/.claude-plugin/"
cp "$SRC/.mcp.json" "$SRC/LICENSE" "$DST/"

rm -rf "$DST/commands"
cp -R "$SRC/commands" "$DST/commands"

rm -rf "$DST/skills"
mkdir -p "$DST/skills"
for s in "${SKILLS[@]}"; do
  cp -R "$SRC/skills/$s" "$DST/skills/$s"
done

find "$DST" -name .DS_Store -delete

# Fail when a file type slipped in that the directory refuses.
bad=$(find "$DST" -type f ! -name '*.md' ! -name '*.json' ! -name '*.png' ! -name LICENSE)
if [ -n "$bad" ]; then
  echo "Not allowed in the lite plugin:" >&2
  echo "$bad" >&2
  exit 1
fi
