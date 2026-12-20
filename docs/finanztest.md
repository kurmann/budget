# Kurmann Finanztest am MacBook

FW-LOKAL-20261220 · Testbau mit fiktivem Haushalt · keine Veröffentlichung

## Eine Buchung ausprobieren

1. Patrick startet `local-mcp/Finanztest.command` und gibt ID des separaten
   Finanztest-Tunnels und Runtime-Schlüssel lokal ein. Das Fenster offen lassen.
2. In ChatGPT unter Plugins einen benutzerdefinierten MCP-Server namens
   **Kurmann Finanztest** über diesen Tunnel verbinden. Keine zusätzliche
   Authentifizierung ausschliesslich für diesen isolierten Beispielbestand.
   Die Verbindung «Kurmann Finanzen» bleibt separat.
3. In einem neuen Chat gezielt «Kurmann Finanztest» auswählen. Für den Test
   andere Finanzverbindungen weglassen. «Zeige mir die Testtöpfe. Erstelle im
   Familientest eine Buchungskarte für CHF 12.34 im Topf Ferien am 20.12.2026,
   Zweck Postkarte. Verwende nur Kurmann Finanztest.»
4. Vorher CHF 500.00, danach CHF 487.66 beim ersten Versuch. Erst der Klick
   speichert. Über die Testausgaben nachsehen. Bei fehlender Karte oder
   unklarem Erfolg zuerst nachsehen, keine weitere Buchung auf Verdacht.
5. Die Mac-App liest beim Start. Testfenster schliessen und über
   `local-mcp/Haushalt.command` erneut öffnen. Die Testkassette nie mit
   echten Belegen oder produktiven Daten befüllen. Ctrl+C stoppt den Tunnel.

Für das zweite Konto den eigenen ChatGPT-Arbeitsbereich der Testperson gezielt
am Testtunnel zulassen und das Plugin dort separat verbinden, sofern freigeschaltet.
Keine Schlüssel weitergeben. Gemeinsam prüfen, ob der erste Testeintrag sichtbar
ist und eine eigene Testplanung für Februar 2027 den gebuchten Saldo unverändert
lässt. Zugriff danach bei Bedarf in den Tunneleinstellungen entziehen.
Die optionale ZIP enthält nur die Gesprächsanleitung. Sie verleiht keinen Zugriff.

## Grenzen

Alle zugelassenen Personen teilen dieselben Demorechte. Keine individuelle
Identitätsprüfung, kein Produktivbetrieb. ChatGPT sieht angefragte Finanzdaten
und die Chat-Eingaben. Ein fiktives Foto kann ChatGPT auslesen, Bilder werden
nicht an die Kassette angehängt. Die Testkarte ist für MCP-Apps vorgesehen.
Nur die Karte erhält das zufällige Einmalticket über die Werkzeugmetadaten.
Ein direkter MCP-Client sieht diese Metadaten ebenfalls. Das ist kein
Authentifizierungsnachweis. Keine Freigabe für echte Familienfinanzen.

Ein Vorschlag gilt zehn Minuten im selben Serverprozess für genau einen
Kassettenstand. Korrekturen erzeugen einen weiteren Vorschlag. Nur die
gewünschte Karte bestätigen. Nach einer Änderung verfallen ältere offene
Karten. Für ein identisches Ticket bleibt die erfolgreiche Antwort bis zum
Ablauf abrufbar. Ein neuer Vorschlag kann eine weitere Ausgabe erzeugen.
Bei mehreren Serverprozessen am selben Tunnel kann das Ticket fehlen.
Es ist nur ein Tunnel-Client vorgesehen. Der Server verwendet den vorhandenen
Kassettenprüfer und das atomare Speichern der Swift-App. Kein eigener HTTP-Port.

## Nachbauen

Im Worktree mit Node 26, Swift, Xcode, Kurmann-Signatur und Komponenten-SSD.
Der Starter erwartet Node unter /opt/homebrew/bin und den geprüften
OpenAI tunnel-client (getestet mit v0.0.23 arm64) in .local/tunnel-client.

```sh
npm ci --ignore-scripts
unset BUDGET_SUPABASE_URL BUDGET_SUPABASE_PUBLIC_KEY BUDGET_PROJECT_ID
scripts/testbau.sh --keep
mkdir -p .local
# Einmalig. Überschreibt keinen bestehenden Testordner.
node local-mcp/server.mjs --init
swift test
npm test
node local-mcp/check.mjs
node local-mcp/roundtrip.mjs
(cd local-mcp/plugin && zip -X ../../build/Kurmann-Finanztest-Hilfe.zip plugin.json skills/familientest/SKILL.md)
```

`local-mcp/server` spricht MCP über stdio. Nach Codeänderungen Server neu
starten, bei geänderten Werkzeugen die ChatGPT-Verbindung aktualisieren.
Lokaler Bestand unter `.local/Familientest`. Keine Serverdaten, Schlüssel
oder Kassettendateien in Git oder ZIP aufnehmen.
