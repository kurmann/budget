# Finanzwerkstatt · FW-API-20261218

Nachtrag zum Stand 0.5.0 auf Basis von ADR-0127. Die laufende Web- und Mac-App verwenden weiterhin den Dateiabgleich. Beide neuen Zugänge rufen dieselben Fachfunktionen in `js/server/finance.js` auf. MCP braucht keinen zweiten HTTP-Aufruf mit weitergereichten Nutzerrechten.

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

`server/mcp.js` verarbeitet zustandslose Streamable-HTTP-POSTs. list_pots, list_plans und plan_purchase benötigen jeweils pots.read, plans.read bzw. plans.create. Der Schreibaufruf ergänzt die fünf Pflichtfelder des Beispiels um requestId und expectedRevision. Kein Zugriff auf Rohdateien, keine Buchung, kein PDF-Download aus fremden URLs.

1. Lokal mit npm ci, npm test, npm run build und `deno check --no-lock supabase/functions/budget-{api,files,mcp}/index.ts` prüfen. `node tools/probe-api.mjs /Pfad/Test.pdf` nutzt Loopback, temporäres PostgreSQL (PGlite), simulierte Identitäten und Speicher im Arbeitsspeicher.
2. Einmalig nach file-sync.sql die Migration chat.sql ausführen. Die frühere Testmigration finance-grants.sql ist für diesen Weg entbehrlich. Der Dienst prüft vor jeder Anfrage die auf 15 Minuten begrenzte Sitzung und für jeden Dateizugriff erneut die Mitgliedschaft. Es gibt keine Refresh-Tokens. Der Client erhält ein zufälliges, ausschliesslich für budget-mcp gültiges Token. Nur der Hash wird gespeichert. Die alten Supabase-Sitzungen der Dateisynchronisation bleiben getrennt.
3. Für den Dashboard-Editor mit BUDGET_PROJECT_ID und tools/prepare-edge.sh beide Texte lokal erzeugen. Bei direktem Deployment stattdessen BUDGET_MCP_PROJECT als Funktionsvariable setzen. Beide Funktionen prüfen ihren eigenen Zugang. Die Supabase-Gateway-Prüfung mit dem alten JWT-Secret ist für diese beiden Funktionen ausgeschaltet. Die bestehende budget-files-Funktion bleibt unangetastet.
4. Der Web-Build erzeugt mit den Cloudflare-Produktionsvariablen die OAuth-Metadaten und /connect. Nur auf dem freigegebenen Ursprung wird der Passkey abgefragt. Die Zustimmung erlaubt Töpfe und Planungen zu lesen. Schreiben erfordert eine eigene Auswahl. /connect ohne Parameter widerruft alle Chat-Freigaben der Person. Ein neuer Zugriff derselben Clientart ersetzt deren vorigen Zugriff.
5. Die MCP-Adresse ist `https://finanzen.kurmann.swiss/mcp`. Verbindungen mit alter Supabase-Adresse neu autorisieren. Der Pages Worker bildet die öffentliche OAuth-Ressource beim Freigeben und beim Code-Tausch auf den bisherigen Dienst ab. GET auf /mcp liefert 405, POST ohne Token 401 mit Verweis auf /.well-known/oauth-protected-resource/mcp. Für den geschlossenen Pilot gelten zwei öffentliche Clientprofile mit PKCE S256. Erlaubt sind ausschliesslich der stabile ChatGPT-Rücksprung mit Ausstellerkennung und ein lokaler Rücksprung auf 127.0.0.1 mit Port und Pfad /callback. Keine frei wählbaren fremden Zielseiten. Die Registrierung gibt je Profil eine feste Kennung zurück. Die ChatGPT-Verknüpfung muss im betreffenden Benutzerkonto eingerichtet und separat überprüft werden.
