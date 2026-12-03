# Changelog

Alle nennenswerten Änderungen an diesem Projekt stehen in dieser Datei.

Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/),
die Versionen folgen [Semantic Versioning](https://semver.org/lang/de/).

## [0.2.1] - 2026-12-03

### Behoben

- Nach einem Release startete die App bis zu zehn Minuten lang nicht, wenn der Browser noch Module der vorigen Fassung
  hielt (neue `app.js`, altes Modul). Jeder Import trägt jetzt die Version; `tools/set-version.mjs` schreibt sie an
  alle Stellen.

## [0.2.0] - 2026-12-03

### Geändert

- Die Kassette trägt die Endung `.budget` statt `.budgetkassette` (Beispiel: `Familie.budget`). Gepackt und ausgepackt
  ist es dieselbe Endung; sie nennt die Art.

### Kompatibilität und Daten

- Dateien auf `.budgetkassette` werden weiterhin geöffnet; der Inhalt ist unverändert, Umbenennen genügt.

## [0.1.2] - 2026-12-03

### Geändert

- Die Version heisst ohne Zusatz, in Tag, CHANGELOG und Kassette gleich. «beta» ist nur noch ein Kennzeichen im Kopf
  der App, solange die Version unter 1.0 liegt.
- Änderungen laufen ab jetzt über Änderungsdateien unter `.changes/`; ein Release ist der Push von `main` und Tag
  auf GitHub, danach die Prüfung der Live-Seite (siehe README, «Release»).

## [0.1.1] - 2026-12-03

Ausgeliefert mit der Anzeige «0.1.1-beta».

### Geändert

- Keine Knöpfe mehr in den Tabellenzeilen: Ein Klick oder Tipp auf die Zeile (Enter oder Leertaste) öffnet die
  Detailansicht mit Ändern, Löschen, Verschieben und «bezahlt». Das gilt auch für den Kopf einer Gruppe und eines Topfs.
- `Producer` in `bag-info.txt` nennt die Version der App.

### Hinzugefügt

- Die Version steht im Kopf neben dem Titel; sie kommt aus einer Quelle (`js/core/version.js`).
- Lizenz MIT.

## [0.1.0] - 2026-12-03

### Hinzugefügt

- Budget: Einnahmen und Budgetposten mit Gruppe, Betrag, Rhythmus (Woche, Monat, Jahr) und Notiz; Anzeige pro Woche,
  Monat und Jahr, Zwischentotale je Gruppe, Total, «Nicht verplant»; anlegen, ändern, löschen, umsortieren.
- Töpfe: monatliche Einzahlung, Saldoziel, Journal mit laufendem Saldo, Vorausplanung mit Prognose, Einzahlungen
  vorschlagen, «bezahlt» übernimmt einen geplanten Eintrag ins Journal, Monat des Saldoziels, Wunschliste,
  Jahresübersicht.
- Belege an Buchungen: anhängen, ansehen, herunterladen.
- Budgetkassette (`.budgetkassette`, Form `budget/1`): BagIt als ZIP mit Manifest, Payload-Oxum, README, JSON Lines
  und Schema; Neu, Öffnen (auch durch Hineinziehen), Speichern, Speichern unter; Prüfung gegen das Manifest beim
  Öffnen; gleiche Daten ergeben gleiche Bytes.
- Speichern in dieselbe Datei in Chrome und Edge (File System Access API), sonst als Download; Warnung bei
  Ungespeichertem.
- Bericht zum Drucken und als PDF: A4, Schreibmaschinen-Satz, gezeichnete Säulendiagramme (Budget nach Gruppen, Saldo
  und Prognose je Topf mit Saldoziel), Seitenzahlen, wiederholte Tabellenköpfe; Umfang wählbar.
- CSV-Export der Budgetposten und des Journals je Topf (Semikolon, UTF-8 mit BOM).
- Beispiel mit erfundenem Bestand; hell und dunkel.
- Werkzeuge für Node: Kassette aus JSON erzeugen (`tools/make-cassette.mjs`), Kassette prüfen
  (`tools/check-cassette.mjs`).

[0.2.1]: https://github.com/kurmann/budget/releases/tag/v0.2.1
[0.2.0]: https://github.com/kurmann/budget/releases/tag/v0.2.0
[0.1.2]: https://github.com/kurmann/budget/releases/tag/v0.1.2
[0.1.1]: https://github.com/kurmann/budget/releases/tag/v0.1.1
[0.1.0]: https://github.com/kurmann/budget/releases/tag/v0.1.0
