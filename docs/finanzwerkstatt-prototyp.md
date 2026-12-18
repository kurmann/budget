# Finanzwerkstatt: erster vollständiger Ablauf

Auftrag `FW-DATEISYNC-20261218`, Modus Prototyp/Testbau, kein Produktrelease.
Architektur: Atelier ADR-0127. Fachformat und Prüfungen gehören in dieses Repo.

## Bestand und bestätigter Umfang

Die App ist `kurmann/budget` (0.4.0). Der Zweig `codex/kassetten-sync` ist ein ZIP-Pilot.
Eine separate lokale Finanzwerkstatt-App gab es vor diesem Auftrag nicht. Der Ordner
`~/Finanzwerkstatt` enthält persönliche Dokumente, keinen Quellcode; diese Dokumente
werden nicht als Testdaten verwendet.

Patrick bestätigt am 18.12.: **eine gemeinsame Haushaltskassette mit mehreren Töpfen**.
Mac-App und Web zuerst, MCP danach. Die spätere Adresse ist `finanzen.kurmann.swiss`;
für die Probe genügt `pages.dev`. Cloudflare-Konto und Supabase-Projekt sind angelegt.

## Fachmodell und gemeinsame Oberfläche

Eine Arbeit ist ein Haushalt, identifiziert durch `doc.id` / `Process-Identifier`.
Töpfe (z.B. Haushalt, Velo, Anschaffungen) sind Teile dieses einen Dokuments, keine
separaten Cloud-Projekte. Alle Projektmitglieder dürfen den ganzen freigegebenen Haushalt
lesen und bearbeiten. Feinere Rollen und Freigaben einzelner Töpfe sind nicht Teil des Prototyps.

Die vorhandene Budgetlogik (`model`, `schema`, `pots`, `budget`) gilt unverändert.
Beträge sind Rappen. Planung, Wunsch und gebuchte Ausgabe sind unterschiedliche Einträge.
Eine Offerte wird an Planung oder Wunsch angehängt und erzeugt keine tatsächliche Ausgabe.

Die Swift-Mac-App bettet die vorhandene Budget-Oberfläche mit WebKit ein. Es gibt keinen
Node- oder Webserver als Laufzeitvoraussetzung. Die Mac-Speicherung nutzt den vorhandenen
Swift-Baustein `Cassette` zur Prüfung; der bestehende Budget-Serializer liefert die Dateien.
Es ist ein nativer Mac-Rahmen mit gemeinsamer Web-Oberfläche, noch keine vollständige SwiftUI-Neugestaltung.

## Drei Speicherorte

- **Mac:** vollständige echte BagIt-Ordner unter dem bewusst gewählten Arbeitsordner.
  Jede Speicherung baut zunächst einen neuen vollständigen Stand unter `Stände/<UUID>/Haushalt.budget`.
  Erst nach Prüfsummenprüfung wird `.finanzwerkstatt/working.json` atomar ersetzt.
  Ein Prozessabbruch vor diesem Schritt lässt den bisherigen Stand gültig. Alte Generationen
  bleiben erhalten, keine automatische Löschung. Wiederherstellung liest die Dateien des BagIt-Ordners.
  Eine lokale Dateisperre und Generationserwartung verhindern stilles Überschreiben durch einen zweiten Schreiber.
- **Web:** Beim Einstieg prüft die App erst Supabase Auth und die Projektfreigabe.
  Danach öffnet sie den gemeinsamen Haushalt. Die Sitzung liegt im sessionStorage des Tabs.
  IndexedDB speichert ein geprüftes Verzeichnis, einzelne Inhalte nach SHA-256 und die
  ausstehende Vorgangskennung je Konto und Projekt. ZIP entsteht vorübergehend für den
  vorhandenen Fachprüfer und den Austausch. Die Daten bleiben unverschlüsselt im Browserprofil.
  Abmelden schliesst die Ansicht und entfernt die Sitzung in diesem Tab. Alte Pilotdaten werden
  weder automatisch übernommen noch gelöscht. Website-Daten löschen verwirft auch ungesendete Änderungen.
  Bei einem Netzunterbruch bleibt die laufende Ansicht bearbeitbar. Nach Neustart benötigt der
  Web-Einstieg wieder eine Verbindung. Für unabhängigen Offline-Start dient der Mac.
- **Cloud:** private, projektweise getrennte Dateien in Supabase Storage und vollständige
  Dateiverzeichnisse in PostgreSQL. Die Cloud enthält keine öffentliche Finanzseite.
  Cloudflare liefert öffentlichen Programmcode; Finanzdaten werden erst nach Authentifizierung und Mitgliedschaft gelesen.

Die Mac-App sichert jede bestätigte Änderung am Haushalt automatisch im Arbeitsordner.
Offene Formulare sind noch keine bestätigten Änderungen. Im leeren Ordner startet die erste
Änderung den Haushalt. Bei vorhandenem Haushalt bleiben andere Kassetten in einer separaten
Vorschau. Über das native Menü sind Export, Abgleich und Darstellung erreichbar.
Auch die Web-App sichert bestätigte Änderungen automatisch und startet den Abgleich.
Im leeren Projekt kann man einen Haushalt anlegen oder eine geprüfte lokale Budgetdatei
direkt importieren. Bei bestehendem Haushalt braucht es dieselbe Dokumentkennung, einen
aktuellen Stand ohne ausstehende Änderungen und eine ausdrückliche Ersetzungsbestätigung.
Der vollständige Export ist unter «Haushalt und Konto» verfügbar. Die Anzeige meldet Ungespeichertes, lokale Sicherung und ausstehenden
Abgleich getrennt. Neustart erhält erfolgreich gespeicherte Änderungen; ungespeicherte Eingaben
werden nicht als gesichert behauptet. Im Browser hält ein Service Worker nur die statische Oberfläche
für einen späteren Offline-Start, niemals Supabase-Antworten oder Anmeldedaten.

## Datei- und Revisionsvertrag

`budget-files/1` besteht aus einer vollständigen Liste `{path, sha256, size}`.
Relative NFC-Pfade sind eindeutig; absolute Pfade, `..`, Steuerzeichen und doppelte Pfade werden abgewiesen.
Jede Datei einschliesslich BagIt-Etikett und Manifesten besitzt einen vollständigen SHA-256.
Storage-Schlüssel: `<Projekt-UUID>/<SHA-256>`. Gleicher Hash in einem anderen Projekt erteilt keine Rechte.

Der Client fragt vorhandene geprüfte Hashes ab und lädt nur fehlende Inhalte hoch.
Der Server hasht den Upload, speichert unveränderlich, liest zurück, prüft und registriert erst dann
seine Verfügbarkeit. Ein Abbruch zwischen Storage und Registrierung wird durch Wiederholung repariert.
Das frühere 4-MiB-ZIP-Limit entfällt. Die Probe verwendet 50 MiB je einzelner Datei als explizite
Server-/Bucket-Grenze; kein Gesamtlimit von 4 MiB. Grössere Dateien benötigen später Streaming/TUS.

Vor Freigabe rekonstruiert der Server die ganze Kassette und verwendet die bestehende Budgetvalidierung
und BagIt-Prüfung. Der Prototyp liest hierfür serverintern noch alle Dateien; zwischen Client und Cloud
werden unveränderte Belege nicht neu hochgeladen. Eine spätere Optimierung der serverinternen Lesemenge
ändert den Vertrag nicht.

Die SQL-Funktion sperrt die Projektzeile, prüft die erwartete Revision und die registrierten Dateien
und veröffentlicht die neue Revision in derselben Transaktion. Die Dokumentkennung bleibt gebunden.
Eine Vorgangs-UUID bindet Ausgangsrevision und Dateiverzeichnis: Wiederholung liefert dasselbe Ergebnis,
eine andere Nutzlast mit derselben UUID wird abgewiesen, auch nach weiter fortgeschrittener Cloud-Revision.

Ein Konflikt wird als eigene Operation mit vollständigem Dateiverzeichnis serverseitig aufbewahrt;
aktuelle und abgelehnte Fassung bleiben abrufbar. Die Oberfläche bietet zusätzlich beide Exporte
und eine lokale Sicherung vor der menschlichen Entscheidung. Kein automatisches Zusammenführen.
Keine automatische Bereinigung von alten Revisionen, Konflikten oder unreferenzierten Uploads in der Probe.
Speicherverbrauch ist deshalb zu beobachten, bevor echte Bestände folgen.

## Zugriff

Am 18.12.2026 hat Patrick Passkeys ohne E-Mail-Code gewählt. Die erste Registrierung
braucht eine bestätigte Sitzung (siehe Einrichtung). Danach authentifiziert sich jeder Client
eigenständig. Die Mac-App öffnet eine System-Websitzung auf finanzen.kurmann.swiss und
prüft den Rückruf mit einem zufälligen Statuswert. Die Challenge-ID bleibt in der App,
die signierte Antwort wird bei Supabase gegen diese ID geprüft. Keine Sitzungstoken in URLs.
Offline-Arbeit im lokalen BagIt-Ordner bleibt unabhängig von der Gültigkeit der Cloud-Sitzung.

Die Edge Function prüft jede Sitzung über Auth und für jede Aktion die Projektmitgliedschaft.
Die privaten Tabellen und die privilegierte RPC sind für `anon` und `authenticated` nicht zugänglich.
Der private Storage-Bucket hat keine Browser-Lese-/Schreibpolicy; Dateien werden über den authentifizierten
Serverzugang ausgeliefert. Service-Role-Schlüssel bleibt ausschliesslich in der Edge-Umgebung.
Die Build-Variablen enthalten nur URL, Publishable-/anon-Key und Projekt-UUID.

## Kompatibilität und Archivierung

`.budget` bleibt ZIP-Verpackung desselben BagIt-Ordners, `.budgetkassette` bleibt lesbar.
Die Form `budget/1` wird nicht gebrochen; alte 0.2.1-Probe bleibt im Test.
Die Erweiterung ist minor; keine Release-Version wird im Feature vorweg hochgezählt.
Cloud-Synchronisation ist keine Archivquittung. Vollständiger Export und Manifestprüfung
sind vorhanden; eine operative Archivar-Übergabe, Versiegelungsoberfläche und Aufbewahrungsregeln
für reguläre Archivierung bleiben gesondert zu ergänzen. Es wird kein echtes Archivmedium beschrieben.

## Späterer Chat-Zugang

Lokal bleibt CLI-Interop die Grundlage. Im Web folgt ein eigener MCP-Adapter mit persönlichen
Projektberechtigungen, nicht Supabases Entwickler-MCP. Geplante Fachaktion: Anschaffung/Planung
mit Beleg erfassen, feste Herkunftskennung gegen doppelte Übermittlung, fachliche Prüfung und
klare Quittung. Kein automatischer Chat-Zugriff, kein MCP und keine App-interne KI in dieser Etappe.

## Entwicklung

`npm ci`, `npm test`, `npm run build` bauen/prüfen das Web. `xcodegen generate` erzeugt das
Mac-Projekt aus `project.yml`; `scripts/testbau.sh` übernimmt Build, eingebettete Ressourcen,
CLI und stabile Signatur. `scripts/testbau.sh --keep` baut ohne Öffnen.
`DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer swift test` prüft lokale Speichertransaktionen.
Die CLI im Bundle bietet `list <Arbeitsordner>` und `check <Kassettenordner>` (JSON, nur lesend).

Aktuelle Prüfungsebenen und offene Live-Prüfungen: `docs/pruefbericht-FW-DATEISYNC-20261218.md`.

## Belege öffnen

Ein Klick auf einen Bild- oder PDF-Beleg in Journal, Planung oder Wunschliste öffnet
im Web einen eigenen Browser-Tab über eine lokale Blob-URL ohne Zugriff auf das
Ursprungsfenster. Die Browser-Einstellungen bestimmen die Darstellung. Der Pfeil
daneben speichert eine Kopie. Andere Dateitypen werden nur zum Download angeboten.

Auf dem Mac erhält die für den Dateityp eingestellte Standard-App eine schreibgeschützte
temporäre Kopie. Der Dateiname wird bereinigt, die Endung aus einer festen Liste gewählt.
Beim normalen Beenden entfernt die Finanzwerkstatt diese Kopien. Nach einem Absturz
können Kopien im temporären Ordner verbleiben. Externe Änderungen fliessen nicht in
das Archiv zurück. Es wird kein öffentlicher Storage-Link benötigt.

Das Motiv für Mac und Web stammt aus der Bildwerkstatt (Interop image.generate v2,
openai/flare-2.6). Original in Artwork/Finanzwerkstatt.png, SHA-256
`0879d263111cdb3e2bc2a23e36b5a795b66ac97ef5002a667935f0a50863ee65`.
