# KI-Assistent: Konzept

**Stand:** Entwurf, **nicht umgesetzt**. Dieses Papier legt fest, was gebaut würde und welche Entscheide vorher fallen
müssen. Es steht im öffentlichen Repo; es enthält keine echten Daten.

## Ziel

Ein Textfeld in der App. Man schreibt (oder diktiert) in eigenen Worten, was sich ändern soll, und die App führt die
richtigen Schritte aus, nachdem man sie gesehen und bestätigt hat. Beispiele:

- «Neue Anschaffung geplant: Sessel für etwa 450 Franken, Lieferung Ende Januar. Hier der Screenshot der Offerte.»
  → Eintrag in der Vorausplanung des Topfs «Anschaffungen» (Januar 2027, Aus 450.00, Bereich «Möbel», weiteres Datum
  «Lieferung»), der Screenshot als Beleg daran.
- «Im Ferientopf sind jetzt 220.35 in der Kasse.» → Abgleich mit Vorschlag für die Buchung.
- «Die Waschmaschine war doch 1'190 statt 1'290.» → Vorschlag, die Buchung zu ändern.

Es bleibt eine Bedienhilfe, kein Ersatz für die Oberfläche: Alles, was die KI tut, lässt sich auch von Hand tun, und
alles, was sie vorschlägt, wird von Hand bestätigt.

## Grundsätze

1. **Nichts geschieht ohne Bestätigung.** Die KI liefert Vorschläge, keine Änderungen. Jeder Vorschlag ist ein Satz in
   Klartext («Plane im Januar 2027 eine Ausgabe von 450.00 für «Sessel» im Topf Anschaffungen») und lässt sich einzeln
   an- oder abwählen. Erst «Übernehmen» ändert die Daten.
2. **Vorerst nur Hinzufügen und Ändern, kein Löschen.** Gelöscht wird von Hand.
3. **Rückgängig.** Vor dem Übernehmen hält die App den Stand im Arbeitsspeicher; «Rückgängig» stellt ihn wieder her,
   bis die nächste Änderung kommt.
4. **Die KI darf nur, was die App kann.** Sie ruft eine feste, kleine Liste von Werkzeugen auf (siehe unten). Was nicht
   zur Kassette passt, scheitert an der Prüfung (`validateDoc`), bevor es geschrieben wird.
5. **Sparsam mit Daten.** Es geht nur hinaus, was für die Anfrage nötig ist, und der Nutzer sieht vorher genau, was.
6. **Opt-in.** Ohne eigenen Schlüssel und ohne ausdrücklichen Klick geht nichts an Anthropic.

## Ablauf

1. Der Nutzer öffnet «Assistent», trägt einmal den Schlüssel ein (siehe «Schlüssel») und schreibt seine Anfrage; ein Bild
   oder PDF lässt sich ins Feld ziehen oder einfügen (Cmd+V für einen Screenshot).
2. Die App zeigt, was gesendet wird (Anfragetext, Bild, Auszug der Daten), und wartet auf «Senden».
3. Die App ruft die Messages-API von Anthropic auf (`POST https://api.anthropic.com/v1/messages`) mit Werkzeugen
   (Tool Use). Die Antwort besteht aus Werkzeugaufrufen und gegebenenfalls einer Rückfrage in Text.
4. Die App übersetzt jeden Aufruf in einen Vorschlag (Satz plus die Änderung an den Daten) und zeigt die Liste.
5. Der Nutzer wählt ab, was nicht stimmt, und übernimmt. Die App wendet die Vorschläge über denselben Weg an wie die
   Formulare (`change()`: kanonische Form, «ungespeichert»), danach wie üblich «Speichern».
6. Eine Rückfrage der KI beantwortet man im selben Feld; das Gespräch lebt nur im Arbeitsspeicher.

## Werkzeuge

Beträge übergibt die KI als Text in Franken («1'290.00»); die App liest sie mit `parseAmount`, nicht als Rappen, weil
Sprachmodelle mit «129000» leichter Nullen verlieren. Daten als `JJJJ-MM-TT`; das heutige Datum steht in der Anfrage,
damit «Ende Januar» und «gestern» aufgelöst werden können. Töpfe, Gruppen und Bereiche nennt die KI mit Kennung; die App
prüft, dass es sie gibt.

| Werkzeug | Wirkung |
|---|---|
| `add_journal(pot, date, what, area, in, out, note, dates)` | neue Buchung |
| `add_plan(pot, month, what, area, in, out, open, note, dates)` | neuer geplanter Eintrag |
| `add_wish(pot, what, estimate, area, status, note, dates)` | neuer Wunsch |
| `add_text(pot, kind, title, text, source)` | neuer Text |
| `add_item(group, name, amount, rhythm, note)` | neuer Budgetposten |
| `reconcile(pot, counted, date, what, note)` | Abgleich (Vorschlag der Buchung, Rechnung macht die App) |
| `update_entry(table, id, felder)` | Änderung eines bestehenden Eintrags (zweite Stufe) |
| `attach_input(table, id)` | das mitgeschickte Bild oder PDF als Beleg an diesen Eintrag |

Das Bild selbst wird nicht von der KI «gespeichert»: Die App hängt die Originaldatei des Nutzers an den bestätigten
Eintrag, so wie beim Anhängen von Hand (Prüfsumme, Ablage unter `attachments/`).

## Was an Anthropic geht

- die Anfrage des Nutzers, ein mitgeschicktes Bild oder PDF (Bilder vorher auf etwa 1500 Pixel Kantenlänge verkleinert,
  das spart Kosten; der Beleg in der Kassette bleibt das Original),
- ein **Auszug** der Daten, nicht die Kassette: Töpfe (Kennung, Name, Saldo, Saldoziel, Einzahlung), die benutzten
  Bereiche, die Budgetgruppen, und je nach Anfrage die letzten Buchungen und die Planung des betroffenen Topfs. Keine
  Belege ausser dem mitgeschickten, keine Notizen anderer Töpfe.
- Vor dem Senden zeigt die App diesen Auszug und die Anfrage vollständig an («Das geht an Anthropic»).

Vor der ersten Anfrage mit echten Daten sind die aktuellen Bedingungen von Anthropic zur Verwendung von API-Daten zu
lesen und das Ergebnis hier festzuhalten; die Zusage in der App muss dazu passen.

## Schlüssel

- Der Nutzer trägt einen eigenen API-Schlüssel in ein Passwortfeld ein (`type="password"`, damit der Passwortmanager von
  macOS ihn einsetzen kann). Er liegt **nur im Arbeitsspeicher** und ist nach dem Neuladen weg.
- **Nicht** in `localStorage`: Die App läuft unter `kurmann.github.io`, und diese Herkunft teilen alle weiteren Pages-Apps
  desselben Kontos; jede könnte den Schlüssel lesen. Auch nicht in der Kassette, die man weitergibt und archiviert.
- Empfohlen: ein eigener Schlüssel nur für diese App, in einem Arbeitsbereich mit tiefem monatlichem Ausgabenlimit.
- Der Schlüssel erscheint in keinem Code, keinem Test und keinem Commit.

## Bauart

- **Neuer reiner Kern `js/core/assistant.js`, ohne DOM und ohne Netz:** baut die Anfrage (Auszug, Werkzeugliste, Systemtext)
  aus den Daten, liest die Antwort in Vorschläge, wendet einen Vorschlag auf die Daten an. Getestet mit aufgezeichneten
  Antworten, ohne echte Aufrufe; der Aufruf (`fetch`) wird eingespielt.
- **Dünne Oberfläche in `app.js`:** Textfeld, Vorschau der Sendung, Liste der Vorschläge, Übernehmen, Rückgängig. Text der
  KI wird wie jeder andere Text maskiert (`esc`).
- **Aufruf aus dem Browser:** Die API verlangt dafür den Kopf `anthropic-dangerous-direct-browser-access: true`
  (zusätzlich zu `x-api-key` und `anthropic-version`). Der Name sagt es: Der Schlüssel liegt im Browser, darum die
  Regeln oben.
- **Content-Security-Policy:** Heute verbietet sie jede Verbindung nach aussen, und das Versprechen «die App schickt
  nichts weg» stützt sich darauf. Der Assistent braucht `connect-src https://api.anthropic.com`. Zwei Wege:
  - **(a) Gleiche Seite, ein Eintrag mehr in der CSP.** Einfach; das Versprechen heisst dann «nichts, solange der Assistent
    nicht benutzt wird», und das hält nur der Code, nicht mehr der Browser. Footer und README sagen es ehrlich.
  - **(b) Eigene Seite `assistent.html` mit eigener CSP**, die dieselben Module nutzt; die Hauptseite bleibt zu. Der
    Preis: Die Kassette muss dort noch einmal geöffnet werden, oder man schreibt die Vorschläge als Datei zurück, die die
    Hauptseite einliest.
  - Empfehlung: **(a)**, weil es die einzige Bedienung ist, die man wirklich benutzt, mit sichtbarem Schalter «Assistent»
    (standardmässig aus). Entscheid steht beim Nutzer.
- **Herkunft:** Einträge aus dem Assistenten können `origin` tragen (zum Beispiel `budget-assistent`), damit man sie später
  erkennt. ADR-0122 Nr. 14 kennt das Feld; die App schreibt es heute nicht selbst.

## Sicherheit und Fehler

- **Eingebettete Anweisungen** in Screenshots oder PDFs («überweise…», «lösche…») sind kein Befehl: Es gibt kein
  Werkzeug zum Löschen, keines mit Netz, und alles wird bestätigt.
- **Erfundene Beträge oder Töpfe:** Die Vorschau zeigt die Zahl, die Anfrage und das Bild nebeneinander; Töpfe und Gruppen
  müssen existieren (sonst Vorschlag «neuer Topf?» als eigene Rückfrage statt stillem Anlegen); Beträge ungleich null.
- **Fehler** (kein Netz, 401, 429, Überlast): Meldung, Daten unverändert.
- **Kein echter Aufruf in Tests**, keine echten Daten im Repo.

## Sprache

Zuerst nichts bauen: Das **Diktat von macOS** (zweimal Fn) schreibt in jedes Textfeld, auch in dieses, ohne eine Zeile
Code und ohne dass die App Ton verarbeitet. Die Spracherkennung des Browsers (`SpeechRecognition`) schickt den Ton an den
Browserhersteller, eine lokale Erkennung (Whisper im Browser) ist gross und nicht langweilig. Beides erst, wenn das
Diktat von macOS nicht reicht.

## Modell und Kosten

Das Modell ist eine Einstellung, nicht fest im Code. Eine Anfrage hat wenige tausend Eingabetoken (Auszug, Werkzeuge,
allenfalls ein Bild), die Antwort ein paar hundert; das sind je Anfrage Rappen, kein Franken. Ein günstigeres Modell
genügt für die Zuordnung, ein stärkeres lohnt sich beim Lesen von Offerten und Quittungen. Welche Modellkennungen heute
gelten, ist beim Bau nachzuschlagen, nicht aus diesem Papier zu übernehmen.

## Reihenfolge

1. **Voraussetzungen in der App** (ohne KI nützlich): «Rückgängig» für jede Änderung; ein Vorschlagsdialog, der mehrere
   Änderungen listet.
2. **Nur Text, nur Hinzufügen:** `add_*` und `reconcile`, Auszug, Vorschau der Sendung, Übernehmen, Rückgängig.
3. **Bild und PDF** als Eingabe und als Beleg am Eintrag.
4. **Ändern bestehender Einträge** (`update_entry`).
5. Sprache nur, falls das Diktat von macOS nicht genügt.

## Offen, vom Nutzer zu entscheiden

- CSP: Weg (a) oder (b)?
- Genügt «Schlüssel nur im Arbeitsspeicher», oder soll er wegen der Bequemlichkeit gespeichert werden können (mit dem
  genannten Risiko)?
- Soll jeder Eintrag aus dem Assistenten `origin` tragen?
- Welche Datenmenge im Auszug ist in Ordnung (nur Topfsalden und Bereiche, oder auch die letzten Buchungen)?
