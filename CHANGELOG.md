# Changelog

Alle nennenswerten Änderungen an diesem Projekt stehen in dieser Datei.

Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/),
die Versionen folgen [Semantic Versioning](https://semver.org/lang/de/).

## Mac 0.11.0 (7) - 2026-12-20

### Hinzugefügt
- Lokaler MCP 1.0.0 im signierten Helfer mit Lesemodus für Budget, Salden und Ausgaben. Keine Node-Installation erforderlich.
- Optionaler Schreibmodus mit Bestätigungskarte, Planung, Korrekturen, JPEG- und PNG-Belegen, Prüfung auf Doppelungen und Konfliktschutz.

### Geändert
- Die Mac-Ausgabe arbeitet ohne Cloud-Abgleich und lädt den lokalen Stand bei erneutem Fokus nach, wenn keine Bearbeitung offen ist. Vor dem Umstieg den vollständigen bisherigen Haushalt sichern. Kassettenformat budget/1 unverändert.
- Gemeinsame Clientquellen 0.11.0. Keine neue Online-Ausgabe in diesem Release.

## MCP 0.7.0 - 2026-12-19

### Hinzugefügt
- Alle 23 Werkzeuge für angemeldete Clients mit OAuth-Rechten beschreiben und fehlende Rechte vor dem Aufruf anfordern. Bestehende Freigaben erhalten keine zusätzlichen Rechte.

## Web und Mac 0.10.0 - 2026-12-19

### Hinzugefügt

- Kalendergenaue Serien für Einzahlungen und Ausgaben. Einzeln bestätigen oder bei aktiver App automatisch buchen. Verpasste Termine werden nachgeholt.
- Einzeltermine ändern, verschieben oder auslassen. Eine Serie ab einem Termin oder für alle offenen Termine ändern und mit Enddatum abschliessen.
- API 1.4.0 und MCP 0.6.0 mit separaten Freigaben für Serien.

### Geändert

- Der globale Monatsbetrag entfällt im Topfformular. Alte Monatsvorschläge lassen sich nach Prüfung übernehmen. Bestehende Journalbuchungen bleiben erhalten.
- Mac-Build 6. Vor dem Speichern einer Serie alle Clients aktualisieren.

## Web und Mac 0.9.0 - 2026-12-19

### Hinzugefügt

- Belege direkt am Topf, an Abrechnungen, Planungen und Buchungen verwalten. Vorhandene Dokumente suchen und mehrfach zuordnen.
- Schätzungen markieren und Notizen direkt erfassen. Die Belegübersicht zeigt jede Datei einmal mit ihren Verwendungen.
- Das Archiv zeigt noch nicht zugeordnete Originale. Die importierten Dateien bleiben erhalten.

### Geändert

- Mac-Build 5 enthält auch die Abrechnungen, Icons und Versionsanzeige der Web-Ausgaben 0.7.1 bis 0.8.1. Das Kassettenformat bleibt gegenüber Web 0.8.1 unverändert.

## Web 0.8.1 - 2026-12-19

### Behoben

- Neuladen prüft die Startseite online. Bei Netzausfall bleibt die gespeicherte Oberfläche verfügbar. Versionsangaben an Modul- und CSS-Adressen werden respektiert.
- Die Webversion steht oben rechts. Eine neue Ausgabe lässt sich nach dem Abgleich laden. Offene Eingaben bleiben bis zum bewussten Wechsel erhalten.

## Web 0.8.0 - 2026-12-19

### Hinzugefügt

- Abrechnungen und Unterabrechnungen mit eigener Detailansicht, Einzelbericht und gruppierter Planungskopie.
- Einzelbuchungen umwandeln und vorhandene Buchungen, Planungen und Texte verknüpfen. Dokumente kompakt anzeigen.
- API 1.3 und MCP 0.5 mit optionalen Beziehungen und copy_statement_to_plan. Der Mac-Release folgt separat.

## Web 0.7.1 - 2026-12-19

### Behoben

- Der Dateidienst prüft das aktuelle Format mit Abrechnungen und Dokumenten. Originaldateien werden einzeln geprüft. GitHub Actions veröffentlicht die drei Dienste zusammen.
- App-Symbol in der Titelleiste, mehrstufiges Favicon und Website-Manifest. Der Mac-Build folgt separat.

## [0.7.0] - 2026-12-19

### Hinzugefügt

- Abrechnungen verknüpfen Journalzeilen ohne zusätzliche Buchung. Finanzierung, Abschluss und Sichtbarkeit sind getrennt. Verwendete Töpfe lassen sich archivieren und reaktivieren.
- Dokumente auch ohne Buchung, lokale Migrationsprobe sowie getrennte Lese- und Schreibrechte für Budget und Abrechnungen in API und MCP.

- A4-Gesprächsberichte mit Zeitraum, Kurzfassung, Notizraum, Belegverzeichnis und lokal gerenderten PDF- und Bildbeilagen. Kleine Scans lassen sich paarweise drucken.

### Geändert

- GitHub Actions bestätigt die Veröffentlichung der beiden Edge Functions für das konfigurierte Projekt mit Supabase CLI 3.7.

## [0.6.0] - 2026-12-18

### Hinzugefügt

- Geplante und bezahlte Ausgaben über die Fach-API und MCP erfassen, ändern, einem anderen Topf zuordnen und löschen. Belege hinzufügen, ersetzen oder lösen. Neue Rechte einzeln per Passkey freigeben.
- Mac und Web übernehmen Änderungen und Belege beim Buchen einer Planung im selben Formular. Löschdialoge erläutern die Auswirkung auf den Saldo.
- Persönliche Chat-Freigabe für 15 Minuten mit Passkey, optionalem Planungsrecht und Widerruf. Der externe Dienst erhält keine Supabase-Sitzung.
- Chat-Verbindungen auf Wunsch bis zu 90 Tage ohne Verlängerung behalten und je Dienst widerrufen. Der Mac übernimmt unveränderte Dateien lokal. Die Webübersicht und lesende Fachabfragen laden Belege bei Bedarf.
- Die Finanzwerkstatt bietet die Fach-API unter `/api/v1/` und MCP mit persönlicher OAuth-Freigabe unter `/mcp` auf ihrer eigenen Domain an.
- Getrennte Versionsangaben für Web, API und MCP sowie automatisierte Prüfungen auf GitHub und Cloudflare.

## [0.5.0] - 2026-12-18

### Hinzugefügt

- Finanzwerkstatt für macOS mit lokalem BagIt-Arbeitsordner, Offline-Arbeit, automatischer Sicherung und lesender Kommandozeile.
- Gemeinsamer Haushalt im Web und auf dem Mac mit persönlichen Passkeys und Projektmitgliedschaften.
- Dateiweise Übertragung mit SHA-256, Wiederaufnahme nach Abbruch und Erhalt konkurrierender Fassungen.
- Fach-API für Töpfe, Anschaffungsplanung und PDF-Offerten sowie MCP-Werkzeuge mit eigenen Freigaben als lokal geprüfter Entwicklungsstand. Hinweise zur Aktivierung im [Release-Vermerk](RELEASE.md).

### Geändert

- Der dateiweise Abgleich löst den ZIP-Piloten mit dessen 4-MiB-Grenze ab. Bestehende Budgetkassetten bleiben lesbar. Vollständiger Import und Export bleiben verfügbar. Es erfolgt keine automatische Migration alter Cloud-Bestände.
- Mac und Web verwenden ein gemeinsames Symbol. Bilder und PDFs öffnen in der Standard-App beziehungsweise in einem eigenen Tab. Die Schreibmaschinenschrift bleibt auf die Datendarstellung konzentriert.
- Der Quellcode des persönlichen Dateidiensts prüft zusätzlich den Passkey-Nachweis. Die Umstellung der laufenden Supabase-Funktion erfolgt separat.

## [0.4.0] - 2026-12-04

### Hinzugefügt

- **Entwurf** (wahlweise, standardmässig aus, Knopf «Entwurf: aus» in der Kopfzeile): Solange etwas ungespeichert ist, hält
  die App die Kassette im Browser bereit (IndexedDB). Nach einem Neuladen, einem Absturz oder einem verworfenen Tab bietet
  die Startansicht «Wiederherstellen» an. Der Entwurf wird beim Speichern, beim Verwerfen und beim Ausschalten gelöscht;
  er ist nicht verschlüsselt und ersetzt das Speichern nicht.
- **Cmd-S** (Ctrl-S) speichert, mit Umschalt «Speichern unter».
- Neben dem Titel steht, **seit wann** etwas ungespeichert ist («ungespeichert seit 14:32») und ob der Entwurf gesichert ist.
- Wo der Browser nicht in die Datei zurückschreiben kann (Safari, Firefox), steht bei ungespeicherten Änderungen ein
  Hinweis, dass «Speichern» eine neue Kopie herunterlädt.

### Geändert

- Im Browser bleibt weiterhin nichts zurück, ausser drei Einstellungen ohne Inhalt (Ansicht, hell oder dunkel, Entwurf an
  oder aus) und, nur bei eingeschaltetem Entwurf, der Entwurf selbst. Der Text im Fuss und auf der Startseite sagt es.

## [0.3.0] - 2026-12-04

### Hinzugefügt

- **Abgleich** im Journal eines Topfs, wie bei YNAB: den tatsächlichen Stand eintragen («220.35 in der Kasse»), die App
  rechnet die Differenz zum Journal aus und schlägt eine Buchung vor, die man noch beschreiben kann. Der Topf und der
  Bericht zeigen den letzten Abgleich.
- **Bereiche** in einem Topf: Übersicht der Buchungen und der Planung nach Bereich (eingegangen, ausgegeben, Saldo,
  geplant); ein Klick zeigt nur diesen Bereich. Geplante Einträge und Wünsche haben jetzt auch einen Bereich, der mit
  «bezahlt» ins Journal geht.
- **Texte** (Grundsätze, Zitate, Erklärungen, Hinweise) zum Budget und zu jedem Topf, auch im Bericht.
- **Belege** an geplanten Einträgen und Wünschen, **weitere Daten** («Bestellt», «Geliefert», «Garantie bis») an Buchungen,
  geplanten Einträgen und Wünschen. Ein Beleg und die Daten gehen mit «bezahlt» ins Journal. CSV des Journals mit der
  Spalte «Weitere Daten».
- **Bericht:** Hinweis, dass kein Anspruch auf Vollständigkeit besteht (Budget ist Planung, nachgeführt werden nur die
  genannten Töpfe), und «Letzter Abgleich» je Topf; im Budget steht der Hinweis ebenso.
- `docs/ki-konzept.md`: Konzept für einen KI-Assistenten (nicht umgesetzt).

### Geändert

- Zwischentotale und Totale im Budget sind die Summe der gerundeten Zeilen, damit jede Spalte aufgeht. Vorher wurden sie
  aus den genauen Jahresbeträgen gerundet und konnten um einen Rappen abweichen (11'073.37 statt 11'073.36); «Nicht
  verplant» ist jetzt genau Einnahmen minus Budget. Die Jahresspalte ist unverändert genau.
- Der Kopf eines Topfs hat einen sichtbaren Knopf «Topf ändern oder löschen». Bisher ging das nur über einen Klick auf den
  Kopf selbst, was man nicht sah. Nach dem Löschen eines Topfs fällt der Bericht auf «Alles» zurück, wenn er auf diesen
  Topf eingestellt war.

### Kompatibilität und Daten

- Form bleibt `budget/1`. Neu sind die Datei `texts.jsonl` und wahlweise die Schlüssel `dates` (Buchung, Plan, Wunsch)
  sowie `area` und `attachments` (Plan, Wunsch); leere Werte stehen nicht in der Zeile. Kassetten von 0.2.1 öffnen ohne
  Meldung und behalten ihre Zeilen.
- Eine App bis 0.2.1 öffnet eine Kassette nicht, die die neuen Schlüssel benutzt, und lässt `texts.jsonl` beim Speichern
  weg. Kassetten mit Texten bitte nur noch mit der neuen App speichern.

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

[0.7.0]: https://github.com/kurmann/budget/releases/tag/v0.7.0
