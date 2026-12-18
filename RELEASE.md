# Finanzwerkstatt 0.5.0 · 18. Dezember 2026

Beta für Mac und Web. Der gemeinsame Haushalt enthält mehrere Töpfe. Die Mac-App speichert Änderungen im lokalen BagIt-Arbeitsordner. Die private Web-Ausgabe öffnet den Haushalt nach der Anmeldung mit einem Passkey.

## Wechsel vom Testbau

1. Den letzten Abgleich prüfen und vor dem Wechsel eine vollständige Kassette exportieren. Den Testbau schliessen.
2. Die signierte Mac-Ausgabe (Build 2, Apple Silicon, macOS 15 oder neuer) aus dem Kurmann-Apphouse installieren. Sie verwendet eine eigene Bundle-ID. Beim ersten Start den bisherigen **Arbeitsordner** wählen und den angezeigten Haushalt prüfen. Keine automatische Verschiebung der Daten.
3. Für den Abgleich erneut mit dem persönlichen Passkey anmelden. Vor einer parallelen Bearbeitung im Web die bestätigte Revision prüfen. Bei einem Konflikt die beiden Fassungen vergleichen.

## Ausgaben

- Cloudflare Pages liefert die private Web-Oberfläche über den bisherigen Produktionszweig aus. Bei einer alten Anzeige alle Tabs der Finanzwerkstatt schliessen und die Seite erneut öffnen.
- GitHub Pages liefert weiterhin die lokale Dateiausgabe. Dort bleiben die Kassetten auf dem eigenen Gerät.
- Die Mac-Ausgabe enthält die eingebaute Web-Oberfläche und die lesende Kommandozeile. Die signierte App mit der konkreten Projektkonfiguration bleibt im privaten Apphouse.
- Die [Fach-API und der MCP-Adapter](docs/finanz-api.md) sind als lokal prüfbarer Quellcode enthalten. Die neuen Endpunkte, die strengere Sitzungsprüfung und externe OAuth-Zugänge werden mit diesem Release nicht auf Supabase aktiviert. Die bestehende Cloud-Konfiguration bleibt in Betrieb.

## Sicherheit und Wiederherstellung

Der lokal gesicherte Stand bleibt auch bei Verlust des Cloud-Zugangs verfügbar. Änderungen, die nur im Web vorliegen, fehlen lokal bis zum erfolgreichen Abgleich. Für die Wiederherstellung älterer Fassungen regelmässig eine getrennte, versionierte Sicherung anlegen. Browserprofile können nach der Abmeldung lokale Kopien enthalten.

[Änderungsverlauf](CHANGELOG.md) · [Einrichtung](docs/einrichtung.md)
