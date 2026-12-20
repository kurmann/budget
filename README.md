# Budget

**Mac lokal** · [MCP einrichten, buchen und prüfen](docs/mac-mcp.md) · [Änderungsverlauf](CHANGELOG.md)

**Finanzwerkstatt auf Cloudflare Pages** öffnet den gemeinsamen Haushalt nach Anmeldung.
Sie sichert Änderungen automatisch. [Einrichtung und aktueller Stand](docs/einrichtung.md)
und [Arbeitsweise](docs/finanzwerkstatt-prototyp.md) beschreiben diese Ausgabe.

## Anleitung für Töpfe und Abrechnungen

**Ein Topf führt einen eigenen Saldo. Eine Abrechnung zeigt die Kosten eines Vorhabens.**
Für regelmässiges Sparen und die Frage «Wie viel ist noch da?» einen Topf anlegen.
Einzelne Ausgaben dürfen direkt im Topf bleiben. Gehören mehrere Buchungen,
Planungen oder Belege zusammen, eignet sich eine Abrechnung. So kann der Topf
«Ferien» mehrere Reisen enthalten. Innerhalb einer Reise kann «Anreise» als
Unterabrechnung Mietwagen, Treibstoff und Fähre bündeln. Ein Bereich wie
«Treibstoff» dient dagegen der Auswertung über mehrere Reisen hinweg.

1. Unter **Töpfe** den Topf wählen. Mit **+ Abrechnung** einen Titel vergeben
   und vorhandene Positionen markieren. Bei einer einzelnen Buchung im
   Bearbeitungsdialog **In Abrechnung umwandeln** wählen. Vorher Änderungen speichern.
2. Den Abrechnungsnamen anklicken. In der Detailansicht Buchungen, Planungen,
   Dokumente und Unterabrechnungen ergänzen. Die Werte der Unterabrechnungen
   sind im Gesamtbetrag enthalten. Bei **Ins Journal buchen** bleibt die
   Zuordnung bestehen. Die Finanzierung separat nachführen.
3. Mit **Als Planung kopieren** den neuen Titel und Planungsmonat wählen.
   Für eine Auswahl zuerst alle abwählen, dann etwa Unterkunft und Fahrzeug
   markieren. Alle ausgewählten Ausgaben landen als offene Planung im selben
   Monat. Einnahmen, Belege, alte Zahlungstermine und Finanzierung bleiben
   beim Original. Erstattungen oder Abzüge bei Bedarf neu planen.
4. **Drucken / PDF** öffnet den Einzelbericht mit Unterabrechnungen.
   Ohne Beilagen, mit Verzeichnis oder mit ausgewählten PDFs und Bildern
   drucken. Andere Dateitypen lassen sich im Verzeichnis auflisten.
5. **Bearbeiten** erlaubt Abschliessen und Ausblenden. **Gruppierung aufheben**
   erhält die Positionen. Sie fallen an die übergeordnete Abrechnung oder
   direkt an den Topf zurück. Texte und Belege bleiben erhalten.

Bei älteren Importen zeigt die App Texte mit eindeutiger Quellenangabe zu
einer abgeschlossenen Reise direkt bei der Abrechnung. Unter **Bearbeiten**
die Auswahl prüfen und speichern, um sie fest zu verknüpfen. Allgemeine
Dokumente sind weiterhin im Topf erreichbar.

## Lokale Dateiausgabe

Eine kleine Web-App für das Haushaltsbudget: Einnahmen und Budgetposten, dazu beliebig viele **Töpfe** mit Journal,
Vorausplanung, Wunschliste und Jahresübersicht. Sie läuft ganz im Browser.

**Die App:** <https://kurmann.github.io/budget/> · mit Beispiel: <https://kurmann.github.io/budget/#beispiel>

Die Logik ist öffentlich, die Daten sind es nicht: Der ganze Bestand ist **eine Datei auf dem eigenen Gerät**, die
Budgetkassette (`.budget`). Man öffnet sie in der App, arbeitet und speichert sie wieder. Es gibt keinen
Server, kein Konto und keine Analyse; die App lädt nichts nach und schickt nichts weg. Im Browser bleibt nichts zurück
ausser drei Einstellungen ohne Inhalt (gewählte Ansicht, hell oder dunkel, Entwurf an oder aus) und, nur wenn man den
Entwurf einschaltet, einem Entwurf der Kassette, solange etwas ungespeichert ist.

Dieses Repo enthält keine echten Daten. Das Beispiel ist frei erfunden.

**Kein Anspruch auf Vollständigkeit.** Das Budget ist eine Planung, keine Buchhaltung: Es führt nicht alle Ein- und
Ausgaben nach. Nachgeführt werden nur die Töpfe, die man im Auge behalten will. Wie verlässlich der Saldo eines Topfs
ist, zeigt sein letzter Abgleich mit dem tatsächlichen Bestand. Das steht auch im Bericht.

## Was die App kann

- **Budget:** Einnahmen und Budgetposten mit Gruppe, Betrag, Rhythmus (pro Woche, Monat, Jahr) und Notiz. Jeder Posten
  wird pro Woche, Monat und Jahr gezeigt, mit Zwischentotal je Gruppe, Total und «Nicht verplant». Posten und Gruppen
  lassen sich anlegen, ändern, löschen und umsortieren.
- **Töpfe:** je Topf Serienbuchungen, optionales Saldoziel, Journal (Datum, Was, Bereich, Ein, Aus, laufender Saldo, Beleg,
  Notiz, weitere Daten) und Vorausplanung (Monat, Was, Ein, Aus, Prognose ab Journalsaldo, Kennzeichen «offen, Annahme»).
  Ein geplanter Eintrag geht mit «bezahlt» ins Journal und nimmt
  Bereich, Daten und Belege mit. Die App sagt, in welchem Monat das Saldoziel erreicht ist, und markiert einen negativen
  Saldo. Dazu Wunschliste und Jahresübersicht.
- **Abgleich:** «Abgleichen» im Journal fragt, wie viel jetzt wirklich im Topf ist (etwa «220.35 in der Kasse»), rechnet
  die Differenz zum Journal aus und schlägt eine Buchung vor, die man noch beschreiben kann (Was, Notiz). Danach stimmt
  der Saldo. Stimmt er schon, wird nur vermerkt, dass abgeglichen wurde. Der Topf zeigt den letzten Abgleich mit Datum
  und Saldo; der Bericht ebenso. Wie bei YNAB.
- **Bereiche:** Jede Buchung, jeder geplante Eintrag und jeder Wunsch hat einen frei gewählten Bereich («Möbel»,
  «Geräte», «Unterkunft»). Der Topf zeigt dazu eine Übersicht (eingegangen, ausgegeben, Saldo, geplant); ein Klick auf
  einen Bereich zeigt nur dessen Einträge. So bleibt der Überblick, ohne für jede Gruppe einen eigenen Topf zu führen.
- **Notizen und Schätzungen** lassen sich beim Bearbeiten erfassen. Eine Notiz wie «Bar bezahlt,
  Quittung fehlt» genügt. Bei Buchungen und Planungen setzt **Betrag geschätzt** das sichtbare
  Kennzeichen `[Geschätzt]` an den Anfang der Notiz. Es bleibt beim Übernehmen ins Journal erhalten.
  Bestehende Erklärungen und Quellen lassen sich unter **Notizen** aufklappen.
- **Belege** direkt beim Topf, der Abrechnung, der Buchung, der Planung oder dem Wunsch anhängen.
  Unter **Vorhandene Belege** nach Dateiname oder Herkunft suchen und mehrere Dateien auswählen.
  Ein Beleg kann zu mehreren Buchungen gehören. **Belege im Topf** führt ihn einmal mit seinen Zuordnungen.
- **Töpfe → Archiv anzeigen** öffnet das Originalarchiv des gesamten Haushalts. Unter
  **Nicht zugeordnete Dokumente** stehen importierte Originale ohne aktuellen Verweis.
  Nach dem Lösen der letzten Zuordnung erscheinen sie dort wieder. Das gilt für die gesicherten
  Importe aus dem Altordner. Ein neu hochgeladener Beleg ohne weitere Verknüpfung wird beim
  Entfernen aus der Kassette gelöst. Das Importverzeichnis selbst gehört nicht zum Ausdruck.
- **Weitere Daten:** Neben dem Datum der Buchung beliebig viele benannte Daten («Bestellt», «Geliefert», «Garantie bis»).
- **Kassette:** Neu, Öffnen (Dateiauswahl oder Hineinziehen), Speichern, Speichern unter. Beim Öffnen wird jede Datei
  gegen das Manifest geprüft; Abweichungen werden gemeldet. Ungespeichertes ist sichtbar, und vor dem Schliessen warnt
  der Browser.
- **Bericht:** druckfertig auf A4 im Schreibmaschinen-Satz mit gezeichneten Abbildungen; als PDF über den Druckdialog
  («Als PDF sichern»). Wählbar: alles, nur das Budget oder ein Topf; jeder Teil auf Wunsch auf neuer Seite.
- **CSV:** Budgetposten und das Journal je Topf, mit Semikolon und UTF-8-BOM für Excel und Numbers.
- **Beispiel laden:** ein neutraler, erfundener Bestand zum Ausprobieren.

### Optionaler Kassettenabgleich

Der [getrennte Pilot-Build](docs/kassetten-abgleich.md) verbindet eine lokale Arbeitsfassung mit einer privaten, gemeinsamen Kassette. Die hier beschriebene Standardausgabe arbeitet weiterhin ohne Netzverbindung.

### Speichern je nach Browser

- **Chrome, Edge:** «Speichern» schreibt nach einmaliger Erlaubnis in dieselbe Datei zurück (File System Access API).
- **Safari, Firefox, Handy:** «Speichern» lädt die Datei neu herunter; man legt sie selbst an ihren Ort.

Cmd-S (Ctrl-S) speichert, mit Umschalt «Speichern unter». Wo der Browser nicht zurückschreiben kann, steht bei
ungespeicherten Änderungen ein Hinweis, und neben dem Titel steht, seit wann etwas ungespeichert ist.

### Entwurf (wahlweise)

Der Knopf «Entwurf: aus» in der Kopfzeile schaltet einen Notnagel ein: Solange etwas ungespeichert ist, hält die App
dieselben Bytes, die «Speichern» schreiben würde, im Browser bereit (IndexedDB, eine Kassette ein Entwurf, nach einer
kurzen Pause nach der letzten Änderung und sofort, wenn der Tab in den Hintergrund geht). Lädt man die Seite neu oder
stürzt der Browser ab, bietet die Startansicht «Wiederherstellen» an. Beim Speichern, beim Verwerfen und beim
Ausschalten wird der Entwurf gelöscht. Nichts geht ins Netz.

Grenzen: Der Entwurf ist nicht verschlüsselt; er liegt unter der Adresse der App (`kurmann.github.io`), die sich
alle Seiten dieses Kontos teilen. Safari löscht nach unserem Kenntnisstand den Speicher einer Seite, die man sieben Tage
nicht besucht hat. Ein wiederhergestellter Entwurf ist nicht mit der Datei verbunden; «Speichern» fragt nach dem Ort.
Der Entwurf ersetzt das Speichern nicht.

Verlauf und Abgleich macht der Ort der Datei (ein git-Ordner, iCloud Drive, OneDrive), nicht die App.

### Rechenregeln

- Umgerechnet wird über das Jahr: Woche mal 52, Monat mal 12. 50.00 pro Woche sind 2'600.00 pro Jahr und 216.67 pro Monat.
- Jede Zeile wird auf den Rappen gerundet. Zwischentotale und Totale sind die Summe der gerundeten Zeilen, damit jede
  Spalte aufgeht und «Nicht verplant» genau Einnahmen minus Budget ist. Die Jahresspalte ist genau; ein Monatswert mal
  12 kann daher um ein paar Rappen vom Jahreswert abweichen, wie schon in jeder einzelnen Zeile. (Bis 0.2.1 wurden die
  Totale aus den genauen Jahresbeträgen gerundet und konnten um einen Rappen von der Summe der Zeilen abweichen.)
- Der Abgleich vergleicht mit dem Saldo laut Journal am gewählten Tag (alles, was bis dahin gebucht ist). Spätere
  Buchungen bleiben unberührt.
- Das optionale Saldoziel wird anhand der geplanten Monatsendsalden beurteilt. Eine Hochrechnung mit dem alten Monatswert gibt es nur bei Töpfen ohne Serie.

### Serienbuchungen

1. Unter **Töpfe** den Topf wählen und im Journal oder in der Vorausplanung auf **+ Serie** klicken.
2. Bezeichnung, Einzahlung oder Ausgabe, Betrag und Wiederholung wählen. Für wöchentliches Haushaltsgeld beispielsweise 390 CHF und als ersten Termin den gewünschten Wochentag wählen. Das Enddatum kann leer bleiben. Die Vorschau zeigt die nächsten Termine und die Zahl der fälligen Buchungen.
3. **Zur Bestätigung vorlegen** lässt einen Termin in der Vorausplanung. Am Fälligkeitstag oder später den Termin öffnen und **Ins Journal buchen** wählen. **Automatisch** übernimmt fällige Beträge beim Anlegen und bei aktiver App. Nach einer Pause holt die App verpasste Termine beim Öffnen nach. Es werden keine Bankaufträge ausgelöst.
4. In der Vorausplanung den gewünschten Termin anklicken. Nur ihn verschieben, den Betrag ändern, ihn auslassen oder ab diesem Termin bzw. für alle offenen Termine Betrag und Betriebsart ändern. **Beenden** gilt bis einschliesslich zum gewählten Tag. Für einen anderen Rhythmus die alte Serie beenden und die neue ab dem gewünschten Tag anlegen. Gebuchte Einträge bleiben erhalten.
5. Die Vorschau zeigt offene Termine für zwölf Monate und überfällige Termine. Bei Monatsende zählt der ursprüngliche Kalendertag, im Februar bei Bedarf der letzte Tag. Der Kalender verwendet Schweizer Zeit. In archivierten Töpfen pausiert die Automatik. Beim Reaktivieren werden Fälligkeiten nachgeholt.

**Altbestand** Bei einem früheren Monatsvorschlag öffnet **Übernahme prüfen** die Vorschau. Bestehende Planungen und Buchungen bleiben erhalten. Monate mit geplanter Budgeteinzahlung oder Journalbereich «Einzahlung» werden bei der Übernahme ausgelassen. Ohne Übernahme entsteht keine neue Serie. Alle Geräte vor dem ersten Speichern einer Serie auf mindestens 0.10.0 aktualisieren.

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
  dates.js                          weitere Daten einer Buchung («Bestellt: 03.05.2026»)
  draft.js                          der wahlweise Entwurf (Datensatz und Speicher, ohne DOM)
  csv.js  report.js  figures.js     CSV, Bericht, Abbildungen
  example.js                        das erfundene Beispiel
tools/                      Kassette aus JSON erzeugen, Kassette prüfen (Node)
test/                       Tests für node --test (fixtures/: eine Kassette von 0.2.1 als Prüfling)
docs/                       Konzepte, noch nicht umgesetzt (KI-Assistent)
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
    ├── texts.jsonl                freie Texte: Grundsätze, Zitate, Erklärungen, Hinweise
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
| `pots.jsonl` | `id`, `name`, `monthlyDeposit` (Altbestand), optional `series`, `goal` (Rappen oder `null`), `note` |
| `journal.jsonl` | `id`, `pot`, `date` (`JJJJ-MM-TT`), `what`, `area`, `in`, `out`, `note`, `attachments`, wahlweise `origin`, `dates` |
| `plan.jsonl` | `id`, `pot`, `month` (`JJJJ-MM`), `what`, `in`, `out`, `open`, `deposit`, `note`, wahlweise `area`, `dates`, `attachments` |
| `wishes.jsonl` | `id`, `pot`, `what`, `estimate` (Rappen oder `null`), `status`, `note`, wahlweise `area`, `dates`, `attachments` |
| `texts.jsonl` | `id`, `pot` (Kennung des Topfs, leer für das ganze Budget), `kind` (`principle`, `quote`, `explanation`, `note`), `title`, `text`, `source` |

- `attachments` ist eine Liste aus `{ "sha256", "ext", "name" }`; die Datei liegt unter
  `data/attachments/<sha256>.<ext>`. `name` ist der ursprüngliche Dateiname, nur zur Anzeige. An Buchungen, geplanten
  Einträgen und Wünschen möglich.
- `dates` ist eine Liste aus `{ "label", "date" }` für weitere Daten («Bestellt», «Geliefert»); das Datum der Buchung
  bleibt `date`. Leere Werte von `origin`, `dates`, und bei Plan und Wunsch von `area` und `attachments`, stehen nicht in
  der Zeile; Daten, die sie nicht brauchen, behalten ihre Bytes.
- `text` in `texts.jsonl` trennt Absätze mit einer Leerzeile.
- `area` ist frei; der Wert `Einzahlung` kennzeichnet die Einzahlung aus dem Budget, `Abgleich` eine Buchung aus dem
  Abgleich.
- `open: true` heisst «noch offen oder eine Annahme», `deposit: true` «die geplante Einzahlung aus dem Budget».
- `origin` ist die feste Kennung der Herkunft, falls eine andere App die Buchung eingetragen hat (ADR-0122 Nr. 14).
  Die App zeigt und erhält den Wert; sie schreibt ihn selbst nicht.
- Unbekannte Schlüssel sind nicht erlaubt: Die App öffnet eine solche Kassette nicht, statt beim Speichern etwas zu verlieren.
- **Verträglichkeit:** Die Form bleibt `budget/1`. Neu in 0.3 sind nur wahlweise Schlüssel und die Datei `texts.jsonl`;
  eine ältere Kassette (ohne `texts.jsonl`) öffnet ohne Meldung. Umgekehrt öffnet eine App bis 0.2.1 eine Kassette nicht,
  die neue Schlüssel benutzt (unbekannter Schlüssel), und würde die Datei `texts.jsonl` beim Speichern weglassen:
  Kassetten mit Texten gehören darum nur noch in die neue App.

**Sortierung:** `income`, `pots` und `wishes` in der Reihenfolge der App; `texts` zuerst die des Budgets, dann nach Topf; `items` nach Gruppe (Gruppen in der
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
`wishes`, `texts`, in den Schlüsseln der Tabelle oben. Erleichterungen:

- Beträge: eine **ganze Zahl gilt als Rappen** (`170000`), ein **Text als Franken** (`"1'700.00"`, `"1700"`).
- Fehlt die `id` eines Eintrags, wird sie aus der Stelle abgeleitet (`journal-0007`). Töpfe brauchen eine eigene `id`,
  weil Journal, Planung und Wunschliste darauf verweisen.
- Fehlende Werte bekommen ihren Standard (`note` leer, `in`/`out` 0, `goal` und `estimate` `null`, `open` und
  `deposit` `false`, `attachments` leer; bei Texten `pot` leer, `kind` `note`).
- Belege (Buchung, geplanter Eintrag, Wunsch): `"attachments": [{ "path": "belege/quittung.pdf" }]`, Pfad relativ zur
  JSON-Datei; Prüfsumme, Endung und Name kommen aus der Datei.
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
Bytes; eine Kassette von 0.2.1 (`test/fixtures/v0.2.1.budget`) öffnet ohne Meldung; eine veränderte Datei wird gemeldet;
eine unbekannte Form wird abgewiesen; Woche zu Monat; jede Spalte geht auf; Prognose und Saldoziel; Abgleich; Bereiche.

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
der Dateiausgabe aus. Cloudflare Pages und die native Mac-Ausgabe sind im [Release-Vermerk](RELEASE.md) beschrieben.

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
- KI-Assistent: ein Textfeld, in dem man sagt, was sich ändern soll, und die App schlägt die Schritte vor
  (Konzept in [docs/ki-konzept.md](docs/ki-konzept.md), nicht umgesetzt)
- gemeinsames Gerüst für weitere Apps herauslösen (ADR-0122 Nr. 12)


## Finanzwerkstatt-Prototyp nach ADR-0127

Der Zweig `codex/dateiabgleich` ergänzt die bestehende Budget-App um eine signierte Mac-Probe
mit echtem BagIt-Arbeitsordner und dateiweiser privater Cloud-Synchronisation. Eine gemeinsame
Haushaltskassette trägt mehrere Töpfe. Die Mac-Probe verwendet die vorhandene Oberfläche in WebKit.
Pages und Supabase sind eingerichtet. Die erfolgreiche persönliche Anmeldung und der Live-Abgleich stehen aus.

- [Fachvertrag und Grenzen](docs/finanzwerkstatt-prototyp.md)
- [Cloudflare-/Supabase-Einrichtung](docs/einrichtung.md)
- [Prüfbericht](docs/pruefbericht-FW-DATEISYNC-20261218.md)

Mac: `scripts/testbau.sh` (erst `npm ci`; Xcode und XcodeGen erforderlich). Das Skript führt
`xcodegen generate` aus und öffnet den Testbau in `.local/probe`, ohne persönliche Dokumente.
Web: `npm run build`, Ausgabe `dist`. Die Entwicklerprüfung läuft mit `npm test` und `swift test`.
Der frühere [ZIP-Pilot](docs/kassetten-abgleich.md) ist separat dokumentiert und nicht derselbe Cloud-Vertrag.

## Abrechnungen und Unterlagen

Unter Töpfe eine Abrechnung anlegen und die zugehörigen Kostenzeilen auswählen. Die Sammelzeile öffnet die Originale. Sparmittel und Reservevorschüsse nur einmal zuordnen. Übergreifende Belege direkt am Topf oder an der Abrechnung ablegen. Der Bericht bietet Zeitraum, Kurzfassung, Belegauswahl und Vorschau. PDFs werden lokal mit PDF.js 5.4.624 (Apache-2.0, Lizenz in js/pdf/LICENSE) gerendert. Der Ausdruck enthält gerasterte Seiten. Die Originale bleiben unverändert.

Die lokale Probe mit `node tools/rehearse.mjs <Kassette> <Altordner>` arbeitet im Speicher. Sie prüft Dateiinhalte und Salden beim Übergang zur Webübersicht und zurück. Verknüpfungen und Sonderdateien zunächst prüfen. Vor einer echten Übernahme beide Bestände sichern, den aktuellen Webstand vergleichen und alle privaten Dokumente und Konflikte separat entscheiden. Für die ersten neuen Abrechnungen alle schreibenden Clients aktualisieren.
