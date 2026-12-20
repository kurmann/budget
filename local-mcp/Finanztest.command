#!/bin/zsh -f
set -eu
umask 077
cd "${0:A:h}"
[[ -x ../.local/tunnel-client && -f ../.local/Familientest/.demo ]] || exit 1
print 'Kurmann Finanztest · nur Beispieldaten. Ctrl+C beendet den Tunnel.'
read -r 'tid?Neue Finanztest-Tunnel-ID (tunnel_…): '
[[ "$tid" =~ '^tunnel_[a-zA-Z0-9_-]+$' ]] || exit 1
read -rs 'key?OpenAI Runtime API Key (verdeckt): '
print
[[ -n "$key" ]] || exit 1
export CONTROL_PLANE_API_KEY="$key"
unset key
exec ../.local/tunnel-client run --control-plane.tunnel-id "$tid" --health.listen-addr 127.0.0.1:0 --mcp.command "command=$PWD/server,channel=main" --mcp.stdio-send-initialized-notification
