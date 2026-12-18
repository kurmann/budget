#!/bin/zsh
# scripts/signing-identity.sh einer App — dünner Wrapper (ADR-0057, Nachtrag 2026-10-25).
#
# Die Signatur-Identität hat EIN Skript, und das liegt im Atelier:
#   skills/kurmann-swift-app/references/signing-identity.sh
# Die App führt keine Kopie davon. Diese Datei ist in jeder App gleich und ändert sich
# nie; sie sucht das Atelier-Skript und reicht alle Argumente durch. Findet sie es
# nicht, bricht sie ab — sie fällt NIE auf eine eigene Kopie oder auf «neu erzeugen»
# zurück.
#
# Suchreihenfolge:
#   1. $KURMANN_ATELIER           (ausdrücklich gesetzt, z. B. für ein anderes Klon-Verzeichnis)
#   2. ~/Code/kurmann/atelier     (der Klon)
#   3. ~/.claude/skills           (der Symlink aus claude-einrichten.sh, zeigt aufs Atelier)
set -euo pipefail

REL="kurmann-swift-app/references/signing-identity.sh"
kandidaten=(
  "${KURMANN_ATELIER:+$KURMANN_ATELIER/skills/$REL}"
  "$HOME/Code/kurmann/atelier/skills/$REL"
  "$HOME/.claude/skills/$REL"
)
for k in "${kandidaten[@]}"; do
  if [[ -n "$k" && -f "$k" ]]; then
    export KURMANN_SIGNING_AUFRUF="scripts/${0:t}"
    exec /bin/zsh "$k" "$@"
  fi
done

print -u2 "✗ Atelier-Skript für die Signatur-Identität nicht gefunden. Gesucht:"
for k in "${kandidaten[@]}"; do [[ -n "$k" ]] && print -u2 "    $k"; done
print -u2 "  Atelier klonen bzw. auf diesem Mac einmal ausführen:"
print -u2 "    <atelier>/skills/kurmann-atelier-pflege/scripts/claude-einrichten.sh"
print -u2 "  oder KURMANN_ATELIER=<pfad-zum-atelier> setzen. Keine Kopie ins App-Repo legen."
exit 1
