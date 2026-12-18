# Prüfbericht FW-DATEISYNC-20261218

18.12.2026 · Codex MacBook · Zweig `codex/dateiabgleich` · Prototyp/Testbau, kein Release.
Alle Proben verwenden erfundene Daten. Persönliche Finanzdokumente wurden nicht importiert.

## Implementiert

- Bestehende Fachlogik und Budgetkassetten weiterverwendet, kein neues Buchhaltungsmodell.
- Mac-App mit eingebetteter Budget-Oberfläche, nativer Dateiauswahl und ZIP-Export.
- Echter BagIt-Arbeitsordner, vollständige geprüfte Generationen und atomarer Arbeitsvermerk;
  Neustart, Sperre/Generationserwartung und Schutz bei fehlendem Arbeitsordner.
- IndexedDB-Arbeitsfassung im Browser und statische Offline-Oberfläche über Service Worker.
- Fehlende SHA-256-Dateien übertragen, serverseitig zurücklesen und prüfen; erst danach
  Projekt atomar gegen die erwartete Revision veröffentlichen. Wiederholbare Vorgänge,
  serverseitig gespeicherte Konfliktfassungen, persönliche Projektberechtigungen.
- Erneuter Versuch nach Verbindungsrückkehr/Start und alle 30 Sekunden bei eingerichteter Cloud.
  Saubere lokale Stände können einen geprüften Cloud-Stand übernehmen; offene Formulare und ungespeicherte
  Änderungen werden dabei erhalten. Bei Konflikt entscheidet der Mensch.
- SQL-Migration, Edge Function und Pages-Build vorbereitet. Cloud-Stand siehe Nachtrag.

## Lokal automatisiert geprüft

- `npm test`: 50 Tests bestanden, einschliesslich sechs SQL-/Protokoll-Unterproben.
- Das tatsächliche SQL aus `supabase/file-sync.sql` wurde in **PGlite (PostgreSQL/WASM)** ausgeführt.
  Das ist keine ersetzende SQL-Mock-Implementierung; Auth-/Storage-Tabellen und Rollen wurden
  für die lokale Prüfung minimal bereitgestellt. Die Dateiablage ist ein isolierter Speicheradapter.
- Abbruch nach Teilupload: keine Freigabe; Wiederholung nutzt registrierte Dateien weiter.
- Verlorene Freigabeantwort: gleiche Vorgangskennung ergibt dieselbe Revision, auch nach Fortschritt.
- Journaländerung: vorhandener Anhang nicht erneut hochgeladen.
- Neuer erfundener PDF-Beleg über 5 MiB: einmal gespeichert, danach vollständig exportiert.
- Zwei Fassungen derselben Ausgangsrevision: eine aktuell, eine als Konflikt samt Dateien erhalten.
- Zwei berechtigte Personen; drittes Konto, fremdes Projekt und widerrufene Mitgliedschaft abgewiesen.
- Browserrolle kann private Tabellen und privilegierte SQL-Funktion nicht direkt aufrufen.
- Pfade, doppelte Einträge, Form, Dateigrössen, SHA-256 und Wiederverwendung einer Vorgangs-ID
  mit anderer Nutzlast werden geprüft.
- Bestehende Tests einschliesslich einer Budgetkassette von 0.2.1 bestanden.
- `swift test`: 4 Tests bestanden; lokale Generationen, erneutes Öffnen, veralteter Schreiber, fehlerhafter Schreibversuch,
  manipulierte Kassette, unzulässiger Pfad und fehlender Arbeitsordner geprüft.
- `deno check supabase/functions/budget-files/index.ts`: bestanden.
- Signierter Mac-Testbau gebaut, CLI eingebettet; `codesign --verify --deep --strict` und Atelier-Fingerabdruck geprüft.

## Tatsächlich am laufenden Mac/Browser geprüft

- Mac-App mit isoliertem Ordner `.local/probe` geöffnet, erfundenen Beispielhaushalt gespeichert.
- Titel manuell geändert, gespeichert, App vollständig beendet und neu gestartet:
  «Offline-Probe Haushalt» samt Daten aus echtem BagIt-Ordner wiederhergestellt.
- Ohne KI «Probe: Ofenrohr-Anschaffung» mit 18.50 CHF im Topf Anschaffungen geplant;
  nach Speicherung steht der Eintrag in `plan.jsonl`, nicht im Journal.
- Vollständige `.budget` aus nativem Speicherdialog exportiert, mit dem bestehenden Import-/Prüfwerkzeug
  geöffnet; Manifest (10 Payload-Dateien) und Tagmanifest (4 Tag-Dateien) unabhängig mit `shasum` geprüft.
- Schliessen des nativen Fensters mit ungespeicherten Änderungen tatsächlich versucht: verständliche Sperrmeldung, Arbeitsfassung bleibt geöffnet; nach Speichern wieder gesichert.
- Lokale Browser-Probe unter `127.0.0.1`: vollständige Arbeitsfassung in echter IndexedDB gesichert,
  Seite neu geladen und Arbeitsfassung wieder geöffnet. Danach Webserver abgeschaltet, Seite erneut
  geladen: statische Oberfläche aus Service Worker, Haushalt weiterhin aus IndexedDB geöffnet.
  Das war ein Seitenneustart, kein Neustart des ganzen Browserprozesses/Betriebssystems.

## Noch nicht live geprüft / Grenzen

- **Erste Probe vor Einrichtung der Cloud.** Kein echter OTP-Versand,
  keine echte Auth-Sitzung, kein reales Storage-Objekt und kein Mac↔Web-Live-Abgleich geprüft.
- PGlite läuft über eine Verbindung; echte konkurrierende PostgreSQL-Sitzungen, RLS/Storage am Dienst,
  Netzfehler am Dienst und die Edge-Laufzeit müssen im vorbereiteten Live-Abnahmeplan folgen.
- Die Edge Function liest für ihre vollständige Fachprüfung serverintern noch alle referenzierten Dateien.
  Der Client lädt nur fehlende Inhalte hoch. 50 MiB je Datei; kein Streaming/TUS für grössere Belege.
- Aktuell nur ein gemeinsamer Haushalt pro konfiguriertem Projekt. Keine Teilfreigaben einzelner Töpfe,
  kein MCP, keine native Keychain-Sitzungsablage, kein allgemeines Framework und keine App-interne KI.
- Alte lokale Generationen, Cloud-Revisionen, Konflikte und verwaiste Uploads werden in der Probe behalten.
  Kein automatisches Speicherbudget/Bereinigung, keine operative Archivar-Übergabe oder Archivquittung.
- Mac ist ein nativer Swift/WebKit-Rahmen mit gemeinsamer Web-Bedienung. Kein separat neu implementiertes SwiftUI-Fachfrontend.

Nächster Betriebsschritt: `docs/einrichtung.md`. Erst nach dessen Live-Rundlauf echte Daten übernehmen.

## Nachtrag zur zweiten Mac-Probe und zum Start der Cloud-Einrichtung

- Testbau 1218.1852 hat die Titeländerung im Probehaushalt automatisch gesichert.
  Nach vollständigem Beenden erschien der neue Titel in 1218.1853 wieder.
  Getrennte Beispielvorschau bearbeitet, über das SwiftUI-Menü exportiert, mit
  `node tools/check-cassette.mjs` geprüft und den unveränderten Haushalt wieder geöffnet.
  50 Node- und 4 Swift-Prüfungen bestanden.
- Live im zuvor leeren Supabase-Projekt geprüft und eingerichtet. Vier Tabellen mit RLS,
  privater Bucket, Probeprojekt mit Revision 0. Anonyme und angemeldete Browserrollen können
  die privilegierte Datenbankfunktion nicht ausführen, die Serverrolle kann es.
  Die Edge Function wurde mit zehn Modulen über `deno bundle --platform deno`
  gebündelt, im Dashboard vor dem Deploy vollständig zurückgelesen und bereitgestellt.
  Diese Einrichtung allein belegt keinen erfolgreichen Abgleich.
- Auth-Einstellungen über die öffentliche API nachgeprüft. E-Mail aktiv und Registrierung
  gesperrt. Ein POST ohne Sitzung mit Publishable Key erhielt HTTP 401. Die zusätzliche
  Legacy-JWT-Prüfung war zu diesem Zeitpunkt aktiv. SMTP und OTP noch offen.

## Web-Haushalt und Anmeldeschutz

- 51 Node-/SQL-Tests bestanden. Die zusätzliche Probe prüft die Reihenfolge der
  Zugriffsprüfung vor dem Browserbestand, die Speicherung als Dateien, direkten Import,
  Wiederaufnahme, Ablehnung eines anderen Haushalts oder veralteten Imports und die
  Gegenrichtung über das vorhandene Dateiprotokoll mit PGlite.
- Lokal im Browser gegen eine simulierte Auth- und Dateischnittstelle mit erfundenen Daten
  geprüft. Auch mit #beispiel erschien nur die Anmeldung. Konto geöffnet, Haushalt erstellt,
  Titel geändert, zwei automatische Revisionen beobachtet. Nach Neuladen blieb der Titel
  erhalten. Nach Abmeldung und erneutem Laden blieb nur die Anmeldung sichtbar.
- Live vor diesem Web-Update: Supabase-Mitgliedschaft für eine Person geprüft. Nach Umstellung
  des Gateways ergibt die eigene Prüfung ohne und mit ungültigem Token jeweils HTTP 401.
  Kein echter OTP-Versand und kein erfolgreicher Live-Datenabgleich nachgewiesen.

## Passkeys · FW-DATEISYNC-20261218

- Supabase-Dashboard und öffentliche Anmeldeoptionen live geprüft. RP ID finanzen.kurmann.swiss.
- Lokal 56 JS-/SQL-Tests mit simulierten Auth-Antworten und 4 Swift-Speichertests erfolgreich.
  Signierter Mac-Testbau erstellt. Kein E-Mail-Code in der App.
- Offen sind persönliche Passkey-Erstellung, Wechsel des Startpassworts, echte Anmeldung
  in Safari und Mac-Systemfenster sowie authentifizierter Live-Abgleich mit zwei Konten.

## Nachtrag zur Live-Probe 406b892 und Belegansicht

Mac und Safari mit zwei Passkey-Sitzungen desselben Mitglieds. Drei bestätigte
Revisionen mit 15, 16 und 16 Dateien. Ofenrohr-Test über CHF 18.50 in Safari
mit PDF erfasst, bytegleich auf dem Mac angekommen. Netzwerkzugriff nur in
der Mac-Testkopie gesperrt. Textänderung über Offline-Neustart erhalten und
nach Wiederverbindung im Web angekommen. Beide Belege in Revision 3 wiederverwendet.
25 unterschiedliche Storage-Objekte. ZIP-Rundlauf und native BagIt-Prüfung fehlerfrei.
Zweites Konto, gleichzeitige Konflikte und Abbruch mitten im Upload nur lokal simuliert.

Belegansicht mit Mac-Testbau 1218.2007. 58 JS-/SQL-Tests und 6 Swift-Tests bestanden,
darunter Tab-Aufruf, Download-Fallback, schreibgeschützte Kopie und ungültige Dateitypen.
Icon im signierten Bundle bytegleich mit der ICNS-Datei.
