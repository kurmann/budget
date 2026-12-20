#!/bin/zsh -f
set -eu
dest="$1"
mkdir -p "$dest"
node_modules/.bin/esbuild mac-mcp/finance.js --bundle --format=iife --target=safari18 --outfile="$dest/Finance.js"
cp mac-mcp/card.html "$dest/Finance.html"
