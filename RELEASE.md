# Finanzwerkstatt Mac 0.11.0 · Build 7 · 20. Dezember 2026

Die Mac-Ausgabe arbeitet lokal ohne Cloud-Abgleich. Die bestehende Online-Ausgabe wird separat verwaltet. Vor einem Wechsel alle Änderungen und Belege sichern, den letzten Stand prüfen und alte Schreibclients stilllegen. Die Installation startet keinen MCP-Dienst und verbindet kein ChatGPT-Konto.

[Lokalen MCP verwenden](docs/mac-mcp.md) · [Änderungen](CHANGELOG.md)

## Bisherige Ausgabe und bisheriger Cloud-Betrieb

## Finanzwerkstatt Web und Mac 0.10.0 · 19. Dezember 2026

Beta für Mac und Web. Der gemeinsame Haushalt enthält mehrere Töpfe. Die Mac-App speichert Änderungen im lokalen BagIt-Arbeitsordner. Die private Web-Ausgabe öffnet den Haushalt nach der Anmeldung mit einem Passkey.

## MCP 0.7.0 · 19. Dezember 2026

Im bestehenden ChatGPT-Plugin «Tools aktualisieren» wählen und die Serien im Haushalt abfragen. Für zusätzliche Rechte kann ChatGPT jetzt während des Aufrufs eine Freigabe anfordern. Die neue Auswahl ersetzt die bisherige. Gewünschte bisherige Rechte und automatische Verlängerung nochmals auswählen. [Anleitung und Test](docs/finanz-api.md#zusätzliche-rechte-im-bestehenden-plugin).

## Neu in dieser Ausgabe

[Serienbuchungen](README.md#serienbuchungen) für Einzahlungen und Ausgaben. Unter **Töpfe → Journal → + Serie** den ersten Termin und den Rhythmus wählen. Die App kann Fälligkeiten zur Bestätigung vorlegen oder beim Öffnen und während der Nutzung automatisch buchen. Wenn alle Apps geschlossen sind, erfolgt die Buchung beim nächsten Öffnen. Keine Banküberweisung.

Alle schreibenden Geräte vor der ersten Serie auf 0.10.0 aktualisieren. Bestehende Planungen und Journalbuchungen bleiben erhalten. Die bisherigen Monatsvorschläge lassen sich im Topf einzeln prüfen und übernehmen.

In ChatGPT die Werkzeuge aktualisieren und bei Bedarf die Verbindung mit den neuen Rechten **series.read** und **series.write** erneut freigeben. Die Serveradresse bleibt gleich. Alte Freigaben erhalten keine zusätzlichen Rechte.

## Wechsel vom Testbau

1. Den letzten Abgleich prüfen und vor dem Wechsel eine vollständige Kassette exportieren. Den Testbau schliessen.
2. Die signierte Mac-Ausgabe (Build 6, Apple Silicon, macOS 15 oder neuer) aus dem Kurmann-Apphouse installieren. Sie verwendet eine eigene Bundle-ID. Beim ersten Start den bisherigen **Arbeitsordner** wählen und den angezeigten Haushalt prüfen. Keine automatische Verschiebung der Daten.
3. Für den Abgleich erneut mit dem persönlichen Passkey anmelden. Vor einer parallelen Bearbeitung im Web die bestätigte Revision prüfen. Bei einem Konflikt die beiden Fassungen vergleichen.

## Ausgaben

- Cloudflare Pages liefert die private Web-Oberfläche aus dem konfigurierten Produktionszweig aus. Oben rechts steht die geladene Webversion. Sobald eine neue Ausgabe bereit ist, erscheint eine Schaltfläche zum Neuladen. Bei älteren gespeicherten Ausgaben nach dem Abgleich [Aktualisierung öffnen](https://finanzen.kurmann.swiss/aktuell).
- GitHub Pages liefert weiterhin die lokale Dateiausgabe. Dort bleiben die Kassetten auf dem eigenen Gerät.
- Die Mac-Ausgabe enthält die eingebaute Web-Oberfläche und die lesende Kommandozeile. Die signierte App mit der konkreten Projektkonfiguration bleibt im privaten Apphouse.
- Die [Fach-API und der MCP-Adapter](docs/finanz-api.md) teilen sich dieselbe Fachlogik. ChatGPT-Werkzeugliste aktualisieren, benötigte Rechte und «Zugang … automatisch verlängern» beim erneuten Verbinden bestätigen. Bestehende Kurzfreigaben bleiben unverändert. Widerruf unter Haushalt und Konto oder /connect.

## Komponenten und Übergang

| Komponente | Version | Vertrag |
| --- | --- | --- |
| Mac | 0.10.0 (6) | vollständige lokale Kassette, auch offline |
| Web | 0.10.0 | Übersicht ohne Belegabruf, vollständige Daten beim Schreiben und Export |
| API | 1.4.0 | /api/v1, additive Änderungen |
| MCP | 0.7.0 | /mcp, plan_purchase bleibt verfügbar |
| Dateiabgleich | budget-files/1 | gemeinsamer Revisionsstand, neue optionale Felder erfordern einen aktuellen Client |

Web, API und MCP führen eigene Stände in server/components.json. Die App-Version im Paket und die Importkennungen versionieren den gemeinsamen Client-Build. Alte Verträge erst nach einer Übergangsfrist ablösen. Ein Wechsel der API-Hauptversion erhält einen eigenen Pfad. MCP-Werkzeuge zunächst ergänzen, Berechtigungen niemals still erweitern.

GitHub Actions prüft Änderungen. Auf main veröffentlicht der Workflow bei gesetzten Secrets SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF und BUDGET_PROJECT_ID die Funktionen budget-files, budget-api und budget-mcp. Ohne Token zeigt der Lauf einen Hinweis auf die manuelle Auslieferung. Cloudflare Pages baut unabhängig mit npm run build und eigener Testsuite. Migrationen (file-sync.sql, chat.sql, chat-refresh.sql) jeweils einmalig vor dem abhängigen Code ausführen. Die signierte Mac-Ausgabe wird separat ausgeliefert. Web 0.7.1 enthält das App-Symbol und den Dateidienst mit aktualisierter Prüfung. Mac 0.9.0 enthält diese Änderungen ebenfalls. Bei Problemen die vorherige kompatible Funktion und Pages-Version wieder bereitstellen, keine produktiven Tabellen zurücksetzen.

## Sicherheit und Wiederherstellung

Der lokal gesicherte Stand bleibt auch bei Verlust des Cloud-Zugangs verfügbar. Änderungen, die nur im Web vorliegen, fehlen lokal bis zum erfolgreichen Abgleich. Für die Wiederherstellung älterer Fassungen regelmässig eine getrennte, versionierte Sicherung anlegen. Browserprofile können nach der Abmeldung lokale Kopien enthalten.

[Änderungsverlauf](CHANGELOG.md) · [Einrichtung](docs/einrichtung.md)
