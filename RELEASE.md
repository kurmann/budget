# Finanzwerkstatt Web und Mac 0.9.0 · 19. Dezember 2026

Beta für Mac und Web. Der gemeinsame Haushalt enthält mehrere Töpfe. Die Mac-App speichert Änderungen im lokalen BagIt-Arbeitsordner. Die private Web-Ausgabe öffnet den Haushalt nach der Anmeldung mit einem Passkey.

## Neu in dieser Ausgabe

Belege und Notizen direkt beim passenden Eintrag ergänzen. Unter **Vorhandene Belege** nach Dateinamen oder Herkunft suchen. **Töpfe → Archiv anzeigen** zeigt die importierten Originale ohne Zuordnung. Nach dem Lösen der letzten Verknüpfung erscheint ein importiertes Original erneut dort. **Betrag geschätzt** kennzeichnet eine Buchung oder Planung in der Notiz.

[Abrechnungen und Unterabrechnungen](README.md#anleitung-für-töpfe-und-abrechnungen) mit Einzelbericht, gruppierter Auswahl und Kopie als offene Planung. Der Mac 0.7.0 kann neue Zuordnungen an Planungen und Texten noch nicht lesen. Für die neuen optionalen Felder vor der ersten Änderung alle Geräte aktualisieren. Ältere Ausgaben können erweiterte Haushalte ablehnen. Eine Sicherung des bisherigen Stands behalten. Diese Ausgabe führt keine automatische Datenübernahme durch.

In ChatGPT bei Bedarf die Werkzeuge aktualisieren und die gewünschten Rechte für Budget und Abrechnungen erneut per Passkey bewilligen. Die Adresse bleibt gleich. Das Plugin-Symbol liegt in icons/favicon.png.

## Wechsel vom Testbau

1. Den letzten Abgleich prüfen und vor dem Wechsel eine vollständige Kassette exportieren. Den Testbau schliessen.
2. Die signierte Mac-Ausgabe (Build 5, Apple Silicon, macOS 15 oder neuer) aus dem Kurmann-Apphouse installieren. Sie verwendet eine eigene Bundle-ID. Beim ersten Start den bisherigen **Arbeitsordner** wählen und den angezeigten Haushalt prüfen. Keine automatische Verschiebung der Daten.
3. Für den Abgleich erneut mit dem persönlichen Passkey anmelden. Vor einer parallelen Bearbeitung im Web die bestätigte Revision prüfen. Bei einem Konflikt die beiden Fassungen vergleichen.

## Ausgaben

- Cloudflare Pages liefert die private Web-Oberfläche aus dem konfigurierten Produktionszweig aus. Oben rechts steht die geladene Webversion. Sobald eine neue Ausgabe bereit ist, erscheint eine Schaltfläche zum Neuladen. Bei älteren gespeicherten Ausgaben nach dem Abgleich [Aktualisierung öffnen](https://finanzen.kurmann.swiss/aktuell).
- GitHub Pages liefert weiterhin die lokale Dateiausgabe. Dort bleiben die Kassetten auf dem eigenen Gerät.
- Die Mac-Ausgabe enthält die eingebaute Web-Oberfläche und die lesende Kommandozeile. Die signierte App mit der konkreten Projektkonfiguration bleibt im privaten Apphouse.
- Die [Fach-API und der MCP-Adapter](docs/finanz-api.md) teilen sich dieselbe Fachlogik. ChatGPT-Werkzeugliste aktualisieren, benötigte Rechte und «Zugang … automatisch verlängern» beim erneuten Verbinden bestätigen. Bestehende Kurzfreigaben bleiben unverändert. Widerruf unter Haushalt und Konto oder /connect.

## Komponenten und Übergang

| Komponente | Version | Vertrag |
| --- | --- | --- |
| Mac | 0.9.0 (5) | vollständige lokale Kassette, auch offline |
| Web | 0.9.0 | Übersicht ohne Belegabruf, vollständige Daten beim Schreiben und Export |
| API | 1.3.0 | /api/v1, additive Änderungen |
| MCP | 0.5.0 | /mcp, plan_purchase bleibt verfügbar |
| Dateiabgleich | budget-files/1 | gemeinsamer Revisionsstand, neue optionale Felder erfordern einen aktuellen Client |

Web, API und MCP führen eigene Stände in server/components.json. Die App-Version im Paket und die Importkennungen versionieren den gemeinsamen Client-Build. Alte Verträge erst nach einer Übergangsfrist ablösen. Ein Wechsel der API-Hauptversion erhält einen eigenen Pfad. MCP-Werkzeuge zunächst ergänzen, Berechtigungen niemals still erweitern.

GitHub Actions prüft Änderungen. Auf main veröffentlicht der Workflow bei gesetzten Secrets SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF und BUDGET_PROJECT_ID die Funktionen budget-files, budget-api und budget-mcp. Ohne Token zeigt der Lauf einen Hinweis auf die manuelle Auslieferung. Cloudflare Pages baut unabhängig mit npm run build und eigener Testsuite. Migrationen (file-sync.sql, chat.sql, chat-refresh.sql) jeweils einmalig vor dem abhängigen Code ausführen. Die signierte Mac-Ausgabe wird separat ausgeliefert. Web 0.7.1 enthält das App-Symbol und den Dateidienst mit aktualisierter Prüfung. Mac 0.9.0 enthält diese Änderungen ebenfalls. Bei Problemen die vorherige kompatible Funktion und Pages-Version wieder bereitstellen, keine produktiven Tabellen zurücksetzen.

## Sicherheit und Wiederherstellung

Der lokal gesicherte Stand bleibt auch bei Verlust des Cloud-Zugangs verfügbar. Änderungen, die nur im Web vorliegen, fehlen lokal bis zum erfolgreichen Abgleich. Für die Wiederherstellung älterer Fassungen regelmässig eine getrennte, versionierte Sicherung anlegen. Browserprofile können nach der Abmeldung lokale Kopien enthalten.

[Änderungsverlauf](CHANGELOG.md) · [Einrichtung](docs/einrichtung.md)
