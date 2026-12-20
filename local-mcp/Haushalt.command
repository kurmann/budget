#!/bin/zsh -f
set -eu
cd "${0:A:h:h}"
[[ -f .local/Familientest/.demo ]] || exit 1
open -n "$PWD/build/native/Build/Products/Debug/Finanzwerkstatt.app" --args --work "$PWD/.local/Familientest"
