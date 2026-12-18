---
package: budget
bump: minor
---

### Hinzugefügt
- Finanzwerkstatt-Prototyp für eine Haushaltskassette mit mehreren Töpfen: Mac-Ausgabe mit echtem lokalen BagIt-Arbeitsordner und gemeinsame Budget-Oberfläche.
- Dateiweise private Cloud-Übertragung, serverseitige Integritäts- und Fachprüfung, atomare Projektrevision, idempotente Wiederholung und Erhalt von Konfliktfassungen.
- Einrichtung für Supabase und Cloudflare Pages, Offline-Oberfläche und SQL-/Speicherprüfungen mit erfundenen Daten.

### Kompatibilität und Daten
- Bestehende Budgetkassetten bleiben lesbar, vollständiger ZIP-Export bleibt erhalten. Das 4-MiB-Pilotlimit für Gesamt-ZIPs entfällt.
- Neuer Cloud-Vertrag getrennt vom alten ZIP-Piloten. Keine automatische Datenmigration oder Löschung. Noch kein Produktrelease und keine Live-Abnahme.

### Geändert
- Die Mac-App sichert bestätigte Änderungen automatisch. Export und Abgleich stehen im nativen Menü. Tabellen und Betragsübersichten behalten die Schreibmaschinenschrift.
- Web-Einstieg mit persönlicher Anmeldung und automatischem Öffnen des gemeinsamen Haushalts. Bestätigte Änderungen und geprüfte Importe werden automatisch gesichert. Import und Export bleiben im Kontomenü verfügbar.

### Anmeldung
- Passkey auf finanzen.kurmann.swiss für Web und Mac-Systemfenster. Einmalige Einrichtung mit Startpasswort, kein OTP im Anmeldedialog.

### Belege und App-Symbol
- Bilder und PDFs direkt im Browser-Tab oder in der Standard-App auf dem Mac öffnen. Der Pfeil lädt eine Kopie herunter.
- Gemeinsames Bildwerkstatt-Symbol im Dock, im Browser und als Touch-Icon.
