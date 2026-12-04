---
package: budget
bump: minor
---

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

### Kompatibilität und Daten

- Form bleibt `budget/1`. Neu sind die Datei `texts.jsonl` und wahlweise die Schlüssel `dates` (Buchung, Plan, Wunsch)
  sowie `area` und `attachments` (Plan, Wunsch); leere Werte stehen nicht in der Zeile. Kassetten von 0.2.1 öffnen ohne
  Meldung und behalten ihre Zeilen.
- Eine App bis 0.2.1 öffnet eine Kassette nicht, die die neuen Schlüssel benutzt, und lässt `texts.jsonl` beim Speichern
  weg. Kassetten mit Texten bitte nur noch mit der neuen App speichern.
