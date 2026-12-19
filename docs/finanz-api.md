# Finanzwerkstatt · FW-API-20261218

Stand 0.7.0 auf Basis von ADR-0127. Die laufende Web- und Mac-App verwenden weiterhin den Dateiabgleich. Beide neuen Zugänge rufen dieselben Fachfunktionen in `js/server/finance.js` auf. MCP braucht keinen zweiten HTTP-Aufruf mit weitergereichten Nutzerrechten.

## Wer darf was?

Supabase Auth bestätigt die Identität. Die Finanzwerkstatt definiert Mitgliedschaft und Fachaktionen in ihren Migrationen und im Servercode. PostgreSQL prüft bei jedem Dateioperation-Aufruf die Mitgliedschaft in `budget_files.members`. Der Browser setzt keine Rollen. Im Prototyp können alle Mitglieder des jeweiligen Haushalts lesen und schreiben. Ein Topf ist Teil des Haushalts. Eine eigene Kassette als weiteres Projekt braucht eigene Mitgliedschaften.

Eine KI-Freigabe gilt für ein Mitglied, eine Clientart, ein Projekt und die bestätigten Aktionen bis zum Ablauf. Beim Entfernen des Mitglieds entfallen dessen Freigaben automatisch. Entzug einer einzelnen KI-Freigabe wirkt ab der nächsten Anfrage. Für eine zweite App sind Identitätsprüfung und das Prinzip der Projektfreigabe wiederverwendbar. Eigene Projekte, Mitgliedschaften, Aktionen, Validierungen und Daten bleiben Sache der jeweiligen App.

## Persönliche API

Öffentlicher Pfad ist `https://finanzen.kurmann.swiss/api/v1/projects/{uuid}`. Alle Aufrufe benötigen eine bei Supabase geprüfte persönliche Bearer-Sitzung mit Passkey-Nachweis. Keine OAuth-Client-Tokens. Keine freie Registrierung durch diese API.

- GET `/pots` liefert Revision, Währung, Topf-IDs, Namen und gebuchte Salden in Rappen.
- GET `/plans` liefert geplante Ausgaben mit Offen-Status und Beleganzahl.
- POST `/plans` benötigt `If-Match` mit dem ETag der gelesenen Revision (z. B. `"1"`) und `Idempotency-Key` mit einer neuen UUID je Absicht. Beispiel mit erfundenen Angaben

```json
{"pot":"pot-anschaffungen","month":"2027-01","currency":"CHF","amountMinor":1850,"what":"Ofenrohr – Test"}
```

Optional sind area und note. Für eine PDF-Offerte multipart/form-data mit plan als JSON-Text und receipt als PDF-Datei senden. Pilotgrenze 8 MiB je neuer Offerte. Dateiname, Typ und PDF-Kennzeichen werden geprüft. Es findet keine Malware-Analyse statt. Eine Planung ändert das Journal und den gebuchten Saldo nicht.

201 bestätigt die Revision. Bei Verbindungsabbruch mit identischem Schlüssel, Inhalt und Ausgangsrevision wiederholen. 409 bei abweichender Wiederverwendung oder Versionskonflikt. Bei bereits veraltetem Stand bleibt der Vorschlag beim Aufrufer. Bei einem Rennen am Commit bewahrt der Dateiabgleich die Konfliktfassung auf. Vor erneutem Einplanen entscheidet der Mensch. 401 ohne Sitzung, 403 ohne Berechtigung, 428 ohne gültige Versionsbedingung. Der Server materialisiert die vollständige Kassette zur Prüfung, überträgt beim Schreiben nur fehlende Inhalte und durchsucht für Wiederholungen die Vorgangsliste. Für grosse Bestände sind Speicherverbrauch und Laufzeit noch zu messen.

## MCP und Betrieb

### Zusätzliche Rechte im bestehenden Plugin

Nach «Tools aktualisieren» mit «Zeige meine Serien im Topf Haushalt» testen. Der authentifizierte Katalog enthält alle Werkzeugbeschreibungen, unabhängig vom Umfang der Freigabe. Die Angaben in `securitySchemes` und `_meta.securitySchemes` enthalten die Basisrechte und die Voraussetzungen je Werkzeug. Bei optionalen Dateien wird das Belegrecht erst bei einer Datei verlangt.

Bei fehlenden Rechten liefert der Server vor der Ausführung `isError` mit `_meta["mcp/www_authenticate"]`, `insufficient_scope` und dem öffentlichen Verweis auf die Ressourcenmetadaten. Die Anforderung umfasst auch die bisher erteilten Rechte. Der Client bestimmt, welche Rechte er tatsächlich anfordert. Auf der Freigabeseite bisher gewünschte Rechte und Verlängerung erneut auswählen. Wenn eine erforderliche Option fehlt, abbrechen. Bei Erfolg zuerst über einen Leseaufruf prüfen. Schreibaufrufe nur mit unveränderter Wiederholungskennung und Revision wiederholen.

### Betrieb

`server/mcp.js` verarbeitet zustandslose Streamable-HTTP-POSTs. list_pots, list_plans und plan_purchase benötigen jeweils pots.read, plans.read bzw. plans.create. Der Schreibaufruf ergänzt die fünf Pflichtfelder des Beispiels um requestId und expectedRevision. Diese drei bisherigen Werkzeuge buchen keine Zahlungen. Die zusätzlichen Werkzeuge sind unten beschrieben.

1. Lokal mit npm ci, npm test, npm run build und `deno check --no-lock supabase/functions/budget-{api,files,mcp}/index.ts` prüfen. `node tools/probe-api.mjs /Pfad/Test.pdf` nutzt Loopback, temporäres PostgreSQL (PGlite), simulierte Identitäten und Speicher im Arbeitsspeicher.
2. Einmalig nach file-sync.sql die Migration chat.sql ausführen. Die frühere Testmigration finance-grants.sql ist für diesen Weg entbehrlich. Der Dienst prüft vor jeder Anfrage die auf 15 Minuten begrenzte Sitzung und für jeden Dateizugriff erneut die Mitgliedschaft. Danach einmalig chat-refresh.sql einspielen. Mit ausdrücklicher Zustimmung erhält der Dienst ein rotierendes Refresh-Token. Jede Verlängerung ersetzt auch das Zugriffstoken. Wiederverwendung eines verbrauchten Refresh-Tokens beendet die Freigabe. Nach 90 Tagen ohne Verlängerung, bei Entzug der Mitgliedschaft oder Widerruf ist eine neue Anmeldung erforderlich. Für zusätzliche Rechte erneut per Passkey zustimmen. Der Client erhält ein zufälliges, ausschliesslich für budget-mcp gültiges Token. Nur der Hash wird gespeichert. Die alten Supabase-Sitzungen der Dateisynchronisation bleiben getrennt.
3. Für den Dashboard-Editor mit BUDGET_PROJECT_ID und tools/prepare-edge.sh beide Texte lokal erzeugen. Bei direktem Deployment stattdessen BUDGET_MCP_PROJECT als Funktionsvariable setzen. Beide Funktionen prüfen ihren eigenen Zugang. Die Supabase-Gateway-Prüfung mit dem alten JWT-Secret ist für diese beiden Funktionen ausgeschaltet. Die bestehende budget-files-Funktion bleibt unangetastet.
4. Der Web-Build erzeugt mit den Cloudflare-Produktionsvariablen die OAuth-Metadaten und /connect. Nur auf dem freigegebenen Ursprung wird der Passkey abgefragt. Die Zustimmung erlaubt Töpfe und Planungen zu lesen. Schreiben erfordert eine eigene Auswahl. /connect ohne Parameter widerruft alle Chat-Freigaben der Person. Ein neuer Zugriff derselben Clientart ersetzt deren vorigen Zugriff.
5. Die MCP-Adresse ist `https://finanzen.kurmann.swiss/mcp`. Verbindungen mit alter Supabase-Adresse neu autorisieren. Der Pages Worker bildet die öffentliche OAuth-Ressource beim Freigeben und beim Code-Tausch auf den bisherigen Dienst ab. GET auf /mcp liefert 405, POST ohne Token 401 mit Verweis auf /.well-known/oauth-protected-resource/mcp. Für den geschlossenen Pilot gelten zwei öffentliche Clientprofile mit PKCE S256. Erlaubt sind ausschliesslich der stabile ChatGPT-Rücksprung mit Ausstellerkennung und ein lokaler Rücksprung auf 127.0.0.1 mit Port und Pfad /callback. Keine frei wählbaren fremden Zielseiten. Die Registrierung gibt je Profil eine feste Kennung zurück. Die ChatGPT-Verknüpfung muss im betreffenden Benutzerkonto eingerichtet und separat überprüft werden.

## FW-AUSGABEN-20261218 · Ausgaben und Belege

Mac und Web verwenden weiterhin budget/1. Eine Ausgabe gehört über die Topf-ID zu einem frei benannten Topf. Geplante Ausgaben wirken nur auf die Vorschau. Erst die Journalbuchung verändert den gebuchten Saldo. Bei einer Übernahme wird der Plan in derselben Revision entfernt, einschliesslich seiner Belege und weiteren Daten ins Journal übertragen und dort mit eigener ID geführt. Löschen entfernt den Eintrag aus der aktuellen Revision. Frühere Revisionen und anderweitig referenzierte Belege bleiben erhalten. Beim Löschen einer Buchung ändert sich der Saldo. Die Topfverwaltung bleibt separat.

GET und POST auf `/api/v1/projects/{uuid}/expenses` nutzen dieselben Sitzungs- und Revisionsbedingungen wie /plans. GET liefert revision, currency und expenses mit kind, id, pot, what, amountMinor, area, note, receipts und mit Belegrecht attachments. Reine Ausgänge ohne Einzahlung oder Abgleich sind bearbeitbar. POST erwartet JSON oder multipart/form-data mit expense als JSON-Text und receipt als Datei. Jede Aktion braucht currency CHF, If-Match mit der gelesenen Revision in Anführungszeichen und Idempotency-Key als UUID. Bei Wiederholung dieselben Eingaben und dieselbe Revision senden. Konflikte vor weiteren Änderungen prüfen.

| action | MCP-Werkzeug | Eingabe |
| --- | --- | --- |
| GET | list_expenses | Keine Parameter |
| plan | plan_expense | pot, what, amountMinor in Rappen, month JJJJ-MM, currency CHF. Standard open true |
| record | record_expense | pot, what, amountMinor, date JJJJ-MM-TT |
| edit | edit_expense | kind und id, nur geänderte Felder. Topfwechsel über pot |
| pay | pay_expense | kind planned, id, date, optional tatsächlicher amountMinor |
| delete | delete_expense | kind, id und confirm true nach Rückfrage |
| attach | attach_receipt | kind, id, Datei, optional replaceHash des bisherigen Belegs |
| detach | remove_receipt | kind, id, receiptHash und confirm true nach Rückfrage |

MCP 0.4.0 setzt action und CHF anhand des Werkzeugs, bei pay auch kind. plan_expense verlangt currency explizit. Alle Änderungen brauchen expectedRevision und requestId. kind ist planned oder booked. area und note sind bei plan, record und edit optional. plan_purchase und /plans bleiben kompatibel. Für neue Werkzeuge die Werkzeugliste des bestehenden Plugins aktualisieren und die Freigabe beim ersten Einsatz prüfen. Der öffentliche Pfad /mcp bleibt stabil. Inkompatible API-Verträge erhalten einen neuen Hauptversionspfad. Änderungen an der MCP-Ressourcenadresse erfordern angepasste Discovery und erneute Verbindung.

Zusätzlich zu pots.read, plans.read und plans.create gibt es expenses.read (inklusive Notizen), expenses.write (Buchen, Übernehmen und Bearbeiten), expenses.delete (Löschen samt Verknüpfungen), receipts.manage (Namen, Hinzufügen, Ersetzen, Entfernen). Die drei letzten setzen expenses.read voraus. Der Passkey-Dialog verlangt die ausdrückliche Auswahl. Die Bitfolge der vier Zusatzrechte ist Teil des gehashten Codes und Tokens. Laufende alte Sitzungen erhalten keine Zusatzrechte. Keine SQL-Änderung erforderlich.

Für plan, record, edit und pay ist ein Beleg optional. Je Aufruf eine Datei bis 8 MiB als PDF, JPEG oder PNG. Weitere Belege über attach. MCP verwendet das ChatGPT-Dateifeld file nach [OpenAI-Referenz](https://developers.openai.com/plugins/reference). Nur kurzlebige HTTPS-Downloads von files.openai.com und files.oaiusercontent.com bzw. Unterdomains von oaiusercontent.com ohne Weiterleitung oder eigene Zugangsdaten. Dateiendung und Kennzeichen werden geprüft. Der Chat erhält keine gespeicherten Beleginhalte. Mac und Web öffnen sie lokal. Das Entfernen einer Verknüpfung bewirkt keine physische Löschung aus der Revisionshistorie.

Folgeaufgabe Topfschutz nach Zustimmung von Patrick. Nur leere Töpfe löschen, verwendete archivieren, Journal erhalten, offene Planungen umhängen. Bis dahin kann die bisherige Oberfläche nach Bestätigung den gesamten Topf samt Inhalt entfernen.

## Budget und Abrechnungen

Unter /api/v1/projects/{project} akzeptieren /budget und /statements GET und POST mit derselben Revision, If-Match und Idempotency-Key wie /expenses. Alle Beträge in Rappen. POST als JSON mit currency CHF, confirm true und action. Die bestehende persönliche Anmeldung gilt weiterhin. Für delegierte Zugriffe braucht jedes Schreibrecht auch das zugehörige Leserecht.

| Ressource | Recht | MCP | Inhalt |
|---|---|---|---|
| budget | budget.read | get_budget | Einnahmen, Budgetposten, Gruppen und Rhythmus, Totale |
| budget | budget.write | save_budget_item | budgetItem mit name, group, amountMinor, rhythm. Mit id ersetzen, sonst anlegen |
| statements | statements.read | list_statements | Finanzierung, Status, Journal-IDs und Nettokosten |
| statements | statements.write | save_statement | statement mit title, pot, entries, target, saved, advanced, returned, closed, hidden. Mit id ersetzen |
| statements | statements.write | set_pot_archived | archive mit id und archived. Saldo und Pläne vorher prüfen |

entries ersetzt die vollständige Auswahl der Buchungen desselben Topfs. Nur tatsächliche Kosten und Kostenanteile zuordnen. Einzahlungen, Vorschüsse und Rückführungen getrennt erfassen. target null übernimmt die Nettokosten. returned null bedeutet ungeklärt. Der Finanzierungsstand ist eine manuelle Angabe. Die Werkzeuge geben keine Originaldateien aus. Alte Freigaben behalten ihren Umfang.

## Abrechnungen ab API 1.3 und MCP 0.5

GET /api/v1/projects/{project}/statements und list_statements liefern parent, entries, plans, documents, cost und planned. Die ID-Listen enthalten direkte Zuordnungen. Kosten und geplante Nettobeträge enthalten die Unterabrechnungen bereits. Finanzierung gilt jeweils für die einzelne Abrechnung. Beträge stehen in Rappen. Dokument-IDs geben keinen Zugriff auf Inhalte.

POST auf dieselbe Ressource mit action statement oder save_statement aktualisiert entries vollständig. Optionale Listen plans und documents ersetzen die entsprechende direkte Zuordnung. Weglassen erhält sie. parent ist die übergeordnete ID im selben Topf, null löst die Verbindung. Zyklen werden abgelehnt. Vor dem Umhängen bereits zugeordnete Positionen aus ihrer bisherigen Abrechnung lösen.

Für action copyStatement oder copy_statement_to_plan sind id der Quelle, title, month (JJJJ-MM), selected (Liste von journal/ID oder plan/ID) und confirm=true erforderlich. Es gelten die normalen Revisions- und Wiederholungsregeln sowie CHF. Die Freigabe benötigt statements.read, statements.write, expenses.read und plans.create. Nur ausgewählte Ausgaben des Teilbaums übernehmen. Die neue Abrechnung enthält offene Planungen ohne Anhänge, Finanzierungswerte und Zahlungsdaten.

## Serienbuchungen · FW-SERIEN-20261219

API 1.4 und MCP 0.6. GET und POST unter `/api/v1/projects/{project}/series` verwenden die Authentifizierung, Revision und Idempotenz von /expenses. GET liefert die Regeln je Topf, Änderungen, Ausnahmen und offene Termine bis zwölf Monate im Voraus. Die Vorschau bleibt getrennt von den gespeicherten Einzelplanungen. GET löst keine Buchungen aus.

Für MCP die Werkzeugliste aktualisieren und die neuen Rechte separat freigeben. `series.read` erlaubt `list_series`. Schreiben braucht zusätzlich `series.write`. Die Freigabe umfasst automatische Einzahlungen und Ausgaben. Bisherige Freigaben bleiben unverändert.

Alle POSTs enthalten pot, currency CHF und confirm true. MCP erwartet stattdessen pot, confirm true, expectedRevision und requestId (UUID). Termine sind Schweizer Kalendertage im Format JJJJ-MM-TT. Die Kennung id bezeichnet die Serie, on den ursprünglichen Termin vor einer Verschiebung.

| action | MCP | Weitere Felder |
| --- | --- | --- |
| createSeries | create_series | what, direction (in/out), amountMinor in Rappen, start, optional until inkl., unit (once/day/week/month), every (1–365), mode (auto/review) |
| updateSeries | update_series | id, on, amountMinor sowie date für eine Ausnahme oder scope (following/all) und mode für offene Termine |
| bookSeries | book_series_occurrence | id, on eines fälligen Termins |
| skipSeries | skip_series_occurrence | id, on |
| endSeries | end_series | id, until einschliesslich |

Fällige automatische Buchungen werden von der aktiven Web- oder Mac-App nachgeholt. Ohne laufende App zeigt GET die noch offenen Fälligkeiten an. Eine Serie darf bis zu zehn Jahre rückwirkend beginnen. Für Quartale, Halbjahre und Jahre unit month mit every 3, 6 bzw. 12 verwenden. Die Kassetten speichern die Regel am Topf und den Originaltermin in der Herkunft der Journalbuchung.
