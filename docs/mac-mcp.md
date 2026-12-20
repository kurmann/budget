# Finanzwerkstatt mit lokalem MCP

Die Mac-App und der mitgelieferte Befehl finanzwerkstatt verwenden dieselbe lokale Arbeitsfassung. Der MCP-Server startet nur auf Wunsch. Er braucht kein offenes App-Fenster, keinen Node-Dienst, keinen Browser und keinen eingehenden Port. Er endet mit der Standardeingabe. Die signierte CLI verwendet JavaScriptCore für die eingebetteten Fachmodule und Swift für Protokoll, Dateien und Sperren.

## Vor dem Wechsel

Den letzten vollständigen Stand inklusive Belegen exportieren und probeweise öffnen. Den bisherigen Abgleich mit allen Geräten und offenen Änderungen prüfen. Die lokale Ausgabe hat keine Cloud-Verbindung. Nicht parallel dieselbe Kassette mit älteren Cloud-Clients bearbeiten. Bei Unklarheit erst mit einer getrennten Kopie arbeiten. Generationen im Arbeitsordner sind kein unabhängiges Backup.

## Start für eine Person

Nur einen privaten lokalen Arbeitsordner des angemeldeten Mac-Benutzers verwenden. Die Kennung einmal mit dem gewünschten Haushalt vergleichen und im Client fest hinterlegen. Keine automatische Auswahl des gerade offenen Haushalts.

```sh
finanzwerkstatt household-id "/absoluter/Arbeitsordner"
finanzwerkstatt mcp --workspace "/absoluter/Arbeitsordner" --household ID
```

Der MCP-Client startet den zweiten Befehl als stdio-Prozess mit getrennten Argumenten. Beim manuellen Start wartet er auf JSON-RPC. Standardmässig sind get_budget, list_pots und search_expenses verfügbar. Für Schreibzugriff zusätzlich --allow-write anhängen. Bei einem Wechsel der Kennung verweigert der Dienst die Abfrage. Nach einem App-Update den Prozess neu starten.

Die lokale Grenze ist das Benutzerkonto mit dem ausgewählten Arbeitsordner. Wer den Prozess steuert, kann die freigegebenen Werkzeuge nutzen. Die Karte ist eine Bestätigungshilfe, keine Identitätsprüfung. Keine Weitergabe an unkontrollierte Clients. In Etappe 1 ist kein produktiver Fernzugriff eingerichtet. Vor einer Freigabe echter Daten die berechtigte Person, den persönlichen Arbeitsbereich und den Widerruf prüfen. Keine Familienfreigabe über das bisherige Testplugin.

## Bedienung

- «Wie viel ist noch im Ferientopf?» liest den gebuchten Saldo. Die Beträge an der Schnittstelle sind ganze Rappen.
- «Suche die Postkarte im Dezember 2026.» liefert mit search_expenses die Kennung und Art. Seiten mit offset und limit bis 50 abrufen.
- «Postkarte CHF 12.34 für Ferien am 20.12.2026, bitte vorbereiten.» erstellt die Karte. Ein Planmonat statt des Datums erfasst eine Planung ohne Saldoänderung.
- «Korrigiere diese Postkarte auf CHF 10.» erfordert die gefundene Kennung, Art und den bisherigen Topf. Die Karte zeigt vorherige Werte. Topfwechsel und abgerechnete Einträge in der App bearbeiten.
- «Hänge dieses Foto an die Buchung an.» Eine vom Chat bereitgestellte kurzlebige OpenAI-Dateireferenz ist erforderlich. JPEG oder PNG bis 8 MiB und 50 Megapixel. Das Original einschliesslich möglicher Bildmetadaten wird mit Bestätigung gespeichert. Keine lokale Pfadangabe. Ein Foto im Chat geht an den KI-Anbieter.

Nur die neueste Vorschau pro Prozess bleibt zehn Minuten gültig. Ein anderer Schreibvorgang macht sie ungültig. Ein Klick ruft confirm_expense über die Karte auf. Die Antwort «Gespeichert» abwarten. Bei unklarem Ausgang vor jeder Wiederholung zuerst suchen. Bei erneutem Fokus lädt die lokale App Änderungen ohne offene Bearbeitung nach. Alternativ über «Lokale Fassung öffnen» prüfen.

Identische Ausgaben mit demselben Topf, Datum oder Monat, Betrag und normalisierten Text werden im Bestand blockiert. Die ursprüngliche MCP-Kennung bleibt bei Korrekturen erhalten. Ein gleiches Belegbild wird über seinen Dateiinhalt erkannt. Für zwei tatsächlich gleiche Einkäufe unterschiedliche aussagekräftige Texte verwenden. Abweichende Beschreibungen oder neu fotografierte Belege können die Erkennung umgehen. Eine Löschung in der Mac-App entfernt den Eintrag und seine Kennung.

## ChatGPT am Beispiel des Testzugangs

1. Für den Chat einen [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) mit genau dem erlaubten Arbeitsbereich einrichten. Der Client startet den stdio-Befehl. Nur den gewünschten Bestand anbinden. Schlüssel ausschliesslich am Host verwalten.
2. In ChatGPT unter Plugins einen benutzerdefinierten MCP-Server mit der passenden Tunnel-ID verbinden. Mit list_pots und einem rein fiktiven Haushalt prüfen. Auf die korrekte Verbindung achten, niemals den Webarchiv-Tunnel verwenden.
3. Für interne Korrekturen den Server neu starten. Für geänderte Werkzeuge und Metadaten die [Verbindung aktualisieren](https://developers.openai.com/plugins/deploy/connect-chatgpt) und eine neue Unterhaltung beginnen. Bei neuer Tunnel-ID die Verbindung neu zuordnen.
4. Die Karte wird als MCP-Ressource geliefert. Eine [importierte ZIP](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) ist eine eigenständige Kopie für zusätzliche Anleitungen und erhält keine automatischen Paketupdates. Sie ersetzt keine Berechtigung. Für unseren Betrieb genügt die direkte Verbindung.

## Prüfung im Repo

Mit npm ci --ignore-scripts die Bauwerkzeuge installieren. npm test und swift test ausführen. scripts/build-release.sh baut die lokale Ausgabe. scripts/check-native.sh prüft das signierte Paket mit einem temporären Haushalt, einer simulierten Chatkarte und einem lokalen Belegbild. Ein echter Upload und ein entfernter Client brauchen eigene Abnahmetests.
