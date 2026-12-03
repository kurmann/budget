# Budget

Eine kleine Web-App für das Haushaltsbudget: Einnahmen und Budgetposten, dazu beliebig viele **Töpfe** mit Journal,
Vorausplanung, Wunschliste und Jahresübersicht. Sie läuft ganz im Browser.

**Die App:** <https://kurmann.github.io/budget/> · mit Beispiel: <https://kurmann.github.io/budget/#beispiel>

Die Logik ist öffentlich, die Daten sind es nicht: Der ganze Bestand ist **eine Datei auf dem eigenen Gerät**, die
Budgetkassette (`.budget`). Man öffnet sie in der App, arbeitet und speichert sie wieder. Es gibt keinen
Server, kein Konto und keine Analyse; die App lädt nichts nach und schickt nichts weg. Im Browser bleibt nichts zurück
ausser zwei Einstellungen ohne Inhalt (gewählte Ansicht, hell oder dunkel).

Dieses Repo enthält keine echten Daten. Das Beispiel ist frei erfunden.

## Was die App kann

- **Budget:** Einnahmen und Budgetposten mit Gruppe, Betrag, Rhythmus (pro Woche, Monat, Jahr) und Notiz. Jeder Posten
  wird pro Woche, Monat und Jahr gezeigt, mit Zwischentotal je Gruppe, Total und «Nicht verplant». Posten und Gruppen
  lassen sich anlegen, ändern, löschen und umsortieren.
- **Töpfe:** je Topf monatliche Einzahlung, Saldoziel, Journal (Datum, Was, Bereich, Ein, Aus, laufender Saldo, Beleg,
  Notiz) und Vorausplanung (Monat, Was, Ein, Aus, Prognose ab Journalsaldo, Kennzeichen «offen, Annahme»). Die
  monatlichen Einzahlungen lassen sich vorschlagen; ein geplanter Eintrag geht mit «bezahlt» ins Journal. Die App sagt,
  in welchem Monat das Saldoziel erreicht ist, und markiert einen negativen Saldo. Dazu Wunschliste und Jahresübersicht.
- **Belege:** Bild oder PDF an eine Buchung hängen, in der App ansehen und herunterladen. Die Datei liegt in der Kassette.
- **Kassette:** Neu, Öffnen (Dateiauswahl oder Hineinziehen), Speichern, Speichern unter. Beim Öffnen wird jede Datei
  gegen das Manifest geprüft; Abweichungen werden gemeldet. Ungespeichertes ist sichtbar, und vor dem Schliessen warnt
  der Browser.
- **Bericht:** druckfertig auf A4 im Schreibmaschinen-Satz mit gezeichneten Abbildungen; als PDF über den Druckdialog
  («Als PDF sichern»). Wählbar: alles, nur das Budget oder ein Topf; jeder Teil auf Wunsch auf neuer Seite.
- **CSV:** Budgetposten und das Journal je Topf, mit Semikolon und UTF-8-BOM für Excel und Numbers.
- **Beispiel laden:** ein neutraler, erfundener Bestand zum Ausprobieren.

### Speichern je nach Browser

- **Chrome, Edge:** «Speichern» schreibt nach einmaliger Erlaubnis in dieselbe Datei zurück (File System Access API).
- **Safari, Firefox, Handy:** «Speichern» lädt die Datei neu herunter; man legt sie selbst an ihren Ort.

Verlauf und Abgleich macht der Ort der Datei (ein git-Ordner, iCloud Drive, OneDrive), nicht die App.

### Rechenregeln

- Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12. 50.00 pro Woche sind 2'600.00 pro Jahr und 216.67 pro Monat.
- Totale werden aus den genauen Jahresbeträgen gerechnet und erst dann gerundet. Ein Total pro Monat kann darum um
  einen Rappen von der Summe der gerundeten Zeilen abweichen.
- Das Saldoziel gilt als erreicht im ersten Monat, an dessen Ende die Prognose das Ziel erreicht. Reicht die Planung
  nicht so weit, rechnet die App mit der monatlichen Einzahlung weiter und sagt das dazu.
- «Einzahlungen vorschlagen» überspringt Monate, in denen die Einzahlung schon geplant ist oder im Journal eine Buchung
  mit dem Bereich «Einzahlung» steht.

## Bauart

Die App folgt ADR-0122 des Ateliers («Web-Apps auf GitHub Pages: öffentliche Logik, die Daten kommen als lokale Datei»)
und für das Dateiformat ADR-0090 (die Kassette). Kurz:

- statisches HTML, CSS und JavaScript (ES-Module), **kein Build-Schritt**, keine Abhängigkeiten, keine Schrift und
  keine Bibliothek von aussen. Eine Content-Security-Policy in `index.html` verbietet jede Verbindung nach aussen.
- Die Datei ist die Wahrheit; die App hält ihr Modell nur im Arbeitsspeicher.
- ZIP und Prüfsummen sind selbst geschrieben (`js/core/zip.js`, SHA-256 über WebCrypto).

```text
index.html, css/app.css     die Seite
js/app.js                   die Oberfläche (einzige Datei mit DOM)
js/core/                    reine Logik ohne DOM, mit Tests
  money.js  budget.js  pots.js      Beträge, Rhythmus, Saldo und Prognose
  schema.js  model.js               Form budget/1, kanonische Form, Prüfung
  zip.js  cassette.js               ZIP und Kassette lesen und schreiben
  csv.js  report.js  figures.js     CSV, Bericht, Abbildungen
  example.js                        das erfundene Beispiel
tools/                      Kassette aus JSON erzeugen, Kassette prüfen (Node)
test/                       Tests für node --test
```

## Datenformat: die Budgetkassette

Eine Budgetkassette ist eine Kassette nach BagIt (RFC 8493), als ZIP verpackt, mit der Endung `.budget`. Gepackt (eine Datei, für diese App) und ausgepackt (ein Ordner, etwa fürs Archiv) trägt sie dieselbe Endung; die Endung nennt die Art. Bis 0.1.2 hiess die Endung `.budgetkassette`; solche Dateien öffnet die App weiterhin und speichert sie unter «Speichern unter» mit der neuen Endung.
Sie lässt sich mit jedem ZIP-Programm auspacken und ohne die App lesen.

```text
budget/                            der eine Oberordner im ZIP
├── bagit.txt                      BagIt-Version 1.0, UTF-8
├── bag-info.txt                   Etikett: Process-Identifier, Sort, Kind, Kind-Name, Form, Title, Producer,
│                                  Payload-Oxum, Bag-Size; Producer nennt die Version der App
├── manifest-sha256.txt            SHA-256 jeder Datei unter data/
├── tagmanifest-sha256.txt         SHA-256 von bagit.txt, bag-info.txt, manifest-sha256.txt, README.md
├── README.md                      erklärt die Kassette für Menschen
└── data/
    ├── budget.json                Kopf: form, id, title, currency
    ├── budget.schema.json         JSON Schema 2020-12 für alles unter data/; es gilt
    ├── income.jsonl               Einnahmen
    ├── items.jsonl                Budgetposten
    ├── pots.jsonl                 Töpfe
    ├── journal.jsonl              Buchungen aller Töpfe
    ├── plan.jsonl                 Vorausplanung aller Töpfe
    ├── wishes.jsonl               Wunschlisten aller Töpfe
    └── attachments/<sha256>.<ext> Belege, benannt nach der Prüfsumme ihres Inhalts
```

**Schemaversion (Form):** `budget/1`, in `data/budget.json` unter `form` und in `bag-info.txt` unter `Form`. Eine
Kassette mit anderer Form öffnet die App nicht und schreibt nicht hinein; sie sagt, warum.

**Beträge:** immer ganze Zahlen in **Rappen** (170000 heisst 1'700.00), nie negativ. Ob Geld kommt oder geht, sagt der
Schlüssel (`in`, `out`). Ein Saldo steht nirgends in den Daten; er wird gerechnet.

**Zeilen:** In den Dateien auf `.jsonl` steht ein Eintrag pro Zeile (JSON Lines), Schlüssel in fester Reihenfolge,
Zeilenende `\n`. Jeder Eintrag hat eine feste Kennung `id` (Kleinbuchstaben, Ziffern, Bindestrich; 2 bis 64 Zeichen;
über alle Dateien eindeutig).

| Datei | Schlüssel in dieser Reihenfolge |
|---|---|
| `budget.json` | `form` (`"budget/1"`), `id` (ULID der Kassette), `title`, `currency` (`"CHF"`) |
| `income.jsonl` | `id`, `name`, `amount`, `rhythm` (`week`, `month`, `year`), `note` |
| `items.jsonl` | `id`, `group`, `name`, `amount`, `rhythm`, `note` |
| `pots.jsonl` | `id`, `name`, `monthlyDeposit`, `goal` (Rappen oder `null`), `note` |
| `journal.jsonl` | `id`, `pot`, `date` (`JJJJ-MM-TT`), `what`, `area`, `in`, `out`, `note`, `attachments`, wahlweise `origin` |
| `plan.jsonl` | `id`, `pot`, `month` (`JJJJ-MM`), `what`, `in`, `out`, `open`, `deposit`, `note` |
| `wishes.jsonl` | `id`, `pot`, `what`, `estimate` (Rappen oder `null`), `status`, `note` |

- `attachments` ist eine Liste aus `{ "sha256", "ext", "name" }`; die Datei liegt unter
  `data/attachments/<sha256>.<ext>`. `name` ist der ursprüngliche Dateiname, nur zur Anzeige.
- `area` ist frei; der Wert `Einzahlung` kennzeichnet die Einzahlung aus dem Budget.
- `open: true` heisst «noch offen oder eine Annahme», `deposit: true` «die geplante Einzahlung aus dem Budget».
- `origin` ist die feste Kennung der Herkunft, falls eine andere App die Buchung eingetragen hat (ADR-0122 Nr. 14).
  Die App zeigt und erhält den Wert; sie schreibt ihn selbst nicht.
- Unbekannte Schlüssel sind nicht erlaubt: Die App öffnet eine solche Kassette nicht, statt beim Speichern etwas zu verlieren.

**Sortierung:** `income`, `pots` und `wishes` in der Reihenfolge der App; `items` nach Gruppe (Gruppen in der
Reihenfolge ihres ersten Postens); `journal` nach Topf, dann Datum; `plan` nach Topf, dann Monat. Bei Gleichstand gilt
die Reihenfolge der Zeilen.

**Gleiche Daten, gleiche Bytes:** Nichts in der Kassette hängt vom Zeitpunkt des Speicherns ab (kein «zuletzt
gespeichert»). Im ZIP sind alle Einträge ungepackt (stored), in fester Reihenfolge, mit festem Zeitstempel
(1.1.1980), Namen in UTF-8 (Kennzeichen gesetzt) und NFC. Öffnen und ohne Änderung speichern ergibt dieselbe Datei.
Gelesen werden auch gepackte Einträge (deflate) und Kassetten ohne Oberordner, damit eine von Hand neu verpackte
Kassette aufgeht.

**Von Hand prüfen:**

```sh
unzip -t haushalt.budget
unzip haushalt.budget && cd budget
shasum -a 256 -c manifest-sha256.txt
shasum -a 256 -c tagmanifest-sha256.txt
```

### Eine Kassette aus JSON erzeugen

```sh
node tools/make-cassette.mjs tools/beispiel-eingabe.json haushalt.budget
node tools/check-cassette.mjs haushalt.budget        # still bei Erfolg, sonst Abweichungen und Exit-Code 1
node tools/check-cassette.mjs --json haushalt.budget  # die Daten als JSON
```

Die Eingabe ist ein JSON-Objekt mit `title`, `id` und den Listen `income`, `items`, `pots`, `journal`, `plan`,
`wishes`, in den Schlüsseln der Tabelle oben. Erleichterungen:

- Beträge: eine **ganze Zahl gilt als Rappen** (`170000`), ein **Text als Franken** (`"1'700.00"`, `"1700"`).
- Fehlt die `id` eines Eintrags, wird sie aus der Stelle abgeleitet (`journal-0007`). Töpfe brauchen eine eigene `id`,
  weil Journal, Planung und Wunschliste darauf verweisen.
- Fehlende Werte bekommen ihren Standard (`note` leer, `in`/`out` 0, `goal` und `estimate` `null`, `open` und
  `deposit` `false`, `attachments` leer).
- Belege: `"attachments": [{ "path": "belege/quittung.pdf" }]`, Pfad relativ zur JSON-Datei; Prüfsumme, Endung und
  Name kommen aus der Datei.
- Fehlt die `id` der Kassette, wird eine neue ULID erzeugt; mit fester `id` ergibt derselbe Aufruf dieselben Bytes.

Als Modul: `import { buildCassette } from './tools/make-cassette.mjs'` (`buildCassette(eingabe, ordner)` liefert die
Bytes), oder direkt `writeCassette(doc, attachments)` und `readCassette(bytes)` aus `js/core/cassette.js`.

## Lokal starten

```sh
python3 -m http.server 8000     # im Ordner des Repos
# dann http://localhost:8000/ öffnen
```

Ein Webserver ist nötig, weil Browser ES-Module nicht von `file://` laden.

## Tests

```sh
node --test
```

Geprüft werden unter anderem: Kassette schreiben und lesen ergibt dieselben Daten; zweimal speichern ergibt dieselben
Bytes; eine veränderte Datei wird gemeldet; eine unbekannte Form wird abgewiesen; Woche zu Monat; Prognose und Saldoziel.

## Abweichungen und Entscheide

- **Alles ungepackt im ZIP**, nicht nur JPG und PDF: So ergibt dieselbe Kassette in jedem Browser dieselben Bytes.
  Die Textdateien sind klein.
- **Ein Oberordner `budget/` im ZIP**, wie es BagIt für verpackte Bags verlangt.
- **`bag-info.txt` ohne `Audience` und `Period`:** Beides gehört zum Archiv; hier wird nichts versiegelt.
- **Schrift:** Der Bericht nimmt «Courier Prime», wenn sie auf dem Gerät installiert ist, sonst die Courier des
  Systems. Geladen wird keine Schrift.
- **Seitenzahlen** («Seite n von m») setzt der Browser über CSS; das können Chrome und Edge. Safari und Firefox
  drucken den Bericht ohne diese Fusszeile.

## Bedienung

Die Tabellen haben keine Knöpfe in den Zeilen. Ein Klick oder Tipp auf eine Zeile (mit der Tastatur: Tab, dann Enter
oder Leertaste) öffnet ihre Detailansicht; dort wird geändert, gelöscht und nach oben oder unten verschoben, und ein
geplanter Eintrag wird als «bezahlt» ins Journal übernommen. Ebenso der Kopf einer Gruppe (umbenennen, verschieben)
und der Kopf eines Topfs.

## Release

Entwickelt wird auf GitHub. Ein Release ist der Push von `main` und Tag auf GitHub; GitHub Pages liefert den Stand
danach an alle aus. Ein Artefakt wird nicht gebaut.

1. Änderungen bringen je eine Datei unter `.changes/` mit (Versionstyp `major`, `minor`, `patch` oder `none`).
2. Beim Release: Version aus den Änderungsdateien bestimmen, nachführen (`node tools/set-version.mjs X.Y.Z` schreibt sie nach
   `js/core/version.js`, `package.json`, `index.html` und an jeden Import; ein Test prüft die Übereinstimmung), CHANGELOG schreiben, verbrauchte
   Änderungsdateien entfernen, `node --test`.
3. Commit auf `main`, Tag `vMAJOR.MINOR.PATCH`, beides nach GitHub pushen. Kein veröffentlichter Tag wird verschoben.
4. Warten, bis die Live-Seite die neue Version im Kopf zeigt, und sie einmal laden. Erst dann ist die Version released.

«beta» im Kopf der App ist ein Kennzeichen, solange die Version unter 1.0 liegt; es gehört nicht zur Version.

## Lizenz

[MIT](LICENSE), Copyright (c) 2026 Patrick Kurmann. Die App ist frei verwendbar, mit Namensnennung und Quellenangabe
(Link auf <https://github.com/kurmann/budget>).

## Backlog

Nicht in 0.1.0:

- Vergleich zweier Dateien (Entwurf gegen Basis)
- Live-Abgleich mit einer anderen App und Einträge fremder Herkunft schreiben (ADR-0122 Nr. 14)
- installierbare Web-App (PWA), Arbeiten ohne Netz
- Import von Kontoauszügen
- Ordner-Modus (ausgepackte Kassette, ein Bestand über mehrere Dateien)
- Belege an geplanten Einträgen und Wünschen
- gemeinsames Gerüst für weitere Apps herauslösen (ADR-0122 Nr. 12)
