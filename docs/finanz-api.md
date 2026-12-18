# Finanzwerkstatt · FW-API-20261218

Lokaler Prototyp auf Basis von ADR-0127. Die laufende Web- und Mac-App verwenden weiterhin den Dateiabgleich. Beide neuen Zugänge rufen dieselben Fachfunktionen in `js/server/finance.js` auf. MCP braucht keinen zweiten HTTP-Aufruf mit weitergereichten Nutzerrechten.

## Wer darf was?

Supabase Auth bestätigt die Identität. Die Finanzwerkstatt definiert Mitgliedschaft und Fachaktionen in ihren Migrationen und im Servercode. PostgreSQL prüft bei jedem Dateioperation-Aufruf die Mitgliedschaft in `budget_files.members`. Der Browser setzt keine Rollen. Im Prototyp können alle Mitglieder des jeweiligen Haushalts lesen und schreiben. Ein Topf ist Teil des Haushalts. Eine eigene Kassette als weiteres Projekt braucht eigene Mitgliedschaften.

Eine KI-Freigabe gilt für genau ein Mitglied, einen Client, ein Projekt und eine Aktion bis zum Ablauf. Beim Entfernen des Mitglieds entfallen dessen Freigaben automatisch. Entzug einer einzelnen KI-Freigabe wirkt ab der nächsten Anfrage. Für eine zweite App sind Identitätsprüfung und das Prinzip der Projektfreigabe wiederverwendbar. Eigene Projekte, Mitgliedschaften, Aktionen, Validierungen und Daten bleiben Sache der jeweiligen App.

## Persönliche API

Pfad relativ zum Supabase-Projekt ist `/functions/v1/budget-api/v1/projects/{uuid}`. Alle Aufrufe benötigen eine bei Supabase geprüfte persönliche Bearer-Sitzung mit Passkey-Nachweis. Keine OAuth-Client-Tokens. Keine freie Registrierung durch diese API.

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
2. Persönliche API separat bereitstellen. Vor produktiver Nutzung den Passkey-Nachweis mit einer echten Sitzung prüfen. Service-Schlüssel ausschliesslich in der Edge Function verwenden.
3. Vor Aktivierung von OAuth zuerst budget-files mit der Client-Sperre aktualisieren und alle weiteren Dateipfade prüfen. Erst nach file-sync.sql die Migration finance-grants.sql anwenden. Sie erteilt keine Freigabe.
4. Für den Fernzugriff fehlen die persönliche Zustimmung und Widerrufsoberfläche, OAuth-Discovery und ein geprüfter Aussteller mit exakt passender Zielgruppe. BUDGET_MCP_PROJECT und BUDGET_MCP_RESOURCE nur serverseitig konfigurieren. Der Adapter verweigert gewöhnliche App-Tokens. Vor Freigabe den gesamten Tokenfluss einschliesslich Prüfung durch Supabase Auth und Gateway verifizieren. Keine externen KI-Clients im lokalen Test.
