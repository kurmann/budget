id: FW-DATEISYNC-20261218
backlog_id: FW-DATEISYNC-20261218
manager: codex-macbook
machine: macbook
topic: Finanzwerkstatt lokal und Web nach ADR-0127
branch: codex/dateiabgleich
base_commit: 8ec6226
base_version: 0.4.0
bump: minor
mode: release
status: released
updated_at: 2026-12-18

Dateiweiser Abgleich, echte lokale BagIt-Ablage, Einrichtung und Beispieldatenprüfungen.
Ursprünglich als Testbau beauftragt. Cloudflare-Konto und Supabase-Projekt eingerichtet.

candidate_commit: 1c2f2bd54fc0cff98d087b33c3ec4996e4b52b86
review: https://github.com/kurmann/budget/pull/1

Patrick bestätigt eine Haushaltskassette mit mehreren Töpfen, Mac/Web vor MCP;
später finanzen.kurmann.swiss. Mac-Prototyp: native Swift/WebKit-App mit echtem BagIt-Arbeitsordner.
50 JS-/SQL-Tests, 4 Swift-Tests, Deno-Typecheck, stabil signierter App/CLI-Bau bestanden.
Mac-Neustart und manuelle Planung 18.50 CHF, vollständiger ZIP-Export mit shasum,
sowie echte IndexedDB und Browser-Neuladen bei abgeschaltetem Server tatsächlich geprüft.
Mac-Folgeprobe mit automatischer Sicherung, nativem Menü und Export einer separaten Vorschau geprüft.
Supabase-Schema, privater Bucket und Funktion eingerichtet. Pages-Probe 7904c3d auf https://finanzwerkstatt.pages.dev, Startseite und JS bytegleich geprüft.
Genau ein Mitglied. Legacy-JWT nur für budget-files aus. Ohne Sitzung und mit ungültigem Token jeweils 401.
Offen sind SMTP, OTP-Anmeldung, zweites Konto und Live-Abgleich. Kein Cloud-Abnahmestand.
Technische Übergabe: docs/pruefbericht-FW-DATEISYNC-20261218.md und docs/einrichtung.md.
Kein Produktrelease, keine Release-Zuständigkeit beansprucht, keine persönlichen Dokumente übernommen.


Web-Folgeprobe mit verpflichtender Anmeldung, automatischem Öffnen und Sichern,
Dateien in IndexedDB pro Benutzer, geprüftem Import und optionalem Export.
52 Tests grün. E-Mail-Code lokal simuliert, Sitzung, Neuaufruf und Logout im Browser geprüft.
Cloudflare-Weiterleitung von index.html im Service Worker berücksichtigt.
Entscheid für Passkeys auf finanzen.kurmann.swiss in docs/finanzwerkstatt-prototyp.md.

Passkey-Probe auf finanzen.kurmann.swiss live. App ohne OTP. Ersteinrichtung in Safari
bis zur Gerätebestätigung geprüft. 56 JS-/SQL- und 4 Swift-Tests grün, Mac signiert.
Persönliche Bestätigung, Mac-Rückruf und authentifizierter Live-Abgleich ausstehend.

Nachtrag zur Probe 406b892 · Safari zeigt nach Anmeldung den leeren Haushalt. Supabase bestätigt die Sitzung mit der Methode passkey. Passwortwechsel im Ablauf vorausgesetzt, kein separater Auditnachweis. Mac-Testbau 1218.1947 mit leerem Probeordner geöffnet. Mac-Rückruf und Live-Abgleich noch offen.

Mac-Rückruf erfolgreich. Supabase bestätigt zwei Passkey-Sitzungen für dasselbe Konto. Der Mac konnte den leeren Bestand abrufen. Keine Beispieldaten an das gemeinsame Projekt gebunden. Live-Dateitransfer und zweites Konto bleiben offen.


## FW-DATEISYNC-20261218 · Live-Probe mit erfundenen Daten

Testbau 1218.1947, Stand 406b892, zwei Passkey-Sitzungen desselben Mitglieds.
Vorher Revision 0 und freie Dokumentkennung. Der erste Commit bindet das Probeprojekt
an das Beispieldokument. Für einen anderen echten Haushalt ein separates Projekt
mit eigener Kennung vorsehen. Keine persönlichen Dokumente verwendet.

| Revision | Aktion | Dateien | Neue SHA-256-Werte | Neue Belege |
|---|---|---:|---:|---:|
| 1 | Mac-Beispiel mit Waschmaschinenbeleg in Safari empfangen | 15 | 15 | 1 |
| 2 | Safari, Anschaffungen, Ofenrohr CHF 18.50 mit PDF auf Mac empfangen | 16 | 6 | 1 |
| 3 | Nur Buchungstext offline auf Mac geändert, danach in Safari empfangen | 16 | 4 | 0 |

Eine separat signierte Kopie mit connect-src 'none' sperrte nur die Netzaufrufe
der App. Nach Beenden und erneutem Offline-Start blieb die Änderung ausstehend.
Der normale Testbau übernahm sie beim Neustart mit gleichem Arbeitsordner automatisch.
Das Verzeichnis der ausstehenden Fassung entspricht dem bestätigten Stand.
SQL-Vergleich der drei freigegebenen Verzeichnisse und Storage ergibt 25 eindeutige
Objekte, das PDF einmal. Keine Mitschrift einzelner Netzwerkaufrufe.
PDF bytegleich zum Original. Native CLI-Prüfung ohne Fehler. Vollständiger ZIP-Export
über materialize aus dem lokalen BagIt-Ordner und Wiederimport über cassetteFiles
mit identischen Pfaden, Grössen und Hashes, beiden Belegen und Buchung über 1850 Rappen.
Keine Live-Probe mit zweitem Konto, konkurrierenden Änderungen oder Abbruch mitten im Upload.


## FW-DATEISYNC-20261218 · Belegansicht und Symbol

Auf Patricks Auftrag im Prototyp 1c2f2bd, Mac-Testbau 1218.2007. Symbol über Bildwerkstatt
Interop erzeugt. PDF und PNG aus dem Testhaushalt öffneten sich mit der Standard-App
Vorschau, Revision 3 blieb erhalten. 58 JS-/SQL- und 6 Swift-Tests bestanden.
Live-Skripte, Service Worker und drei Web-Icons bytegleich zum Build. Neuer Tab im
Modultest geprüft. Browsersteuerung blockierte die isolierte Blob-Navigation.
Keine Bestätigung des echten Tab-Wechsels in Safari. Stand vor Release.

## Auslieferung 18.12.2026
Patrick beauftragte den gemeinsamen Release 0.5.0, Build 2. Commit 599670a,
main und Tag auf GitHub und SSD, Mac im Apphouse einschliesslich Manifest und
auf dem MacBook installiert. 61 JS- und 6 Swift-Tests, Deno, lokale HTTP-Probe
mit Test-PDF, Signatur und Rückleseprüfung bestanden. GitHub Pages und
Cloudflare-Produktion mit 0.5.0 im Browser geprüft. Kein erneuter persönlicher
Login. API und MCP als lokal geprüfter Quellcode enthalten. Keine neue
Supabase-Funktion aktiviert. OAuth, zweites Konto und Live-Konflikttest offen.
