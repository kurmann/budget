# Pilot für den Kassettenabgleich

> Historischer ZIP-Pilot auf `codex/kassetten-sync`. Für den neuen dateiweisen Finanzwerkstatt-Prototyp siehe [Einrichtung](einrichtung.md) und [Fachvertrag](finanzwerkstatt-prototyp.md). Die SQL-Verträge sind getrennt.

Eine gemeinsame, private Kassette pro Supabase-Projekt. «Speichern» legt die Arbeitsfassung im Browser ab, wenn sie mit dem Abgleich verbunden ist. Der Browser versucht dann den Upload. Ist er offline, bleibt die Speicherung erhalten, auch nach einem Neustart. Uploads werden beim erneuten Öffnen oder beim Wiederverbinden wieder versucht. «Jetzt abgleichen» öffnet die Arbeitsfassung oder holt den aktuellen Cloud-Stand. «Speichern unter» exportiert weiterhin eine vollständige `.budget`-Datei mit Belegen.

Die lokale Arbeitsfassung bleibt nach dem Abmelden im jeweiligen Browserprofil. Auf einem gemeinsam benutzten Rechner ist ein eigenes Browserprofil sinnvoll, dessen Website-Daten sich nach dem Export löschen lassen. Wer das Budget vollständig auf dem Mac halten möchte, kann eine exportierte Kassette mit der bisherigen lokalen Ausgabe öffnen.

## Supabase für den Pilotbetrieb

1. Ein separates Supabase-Projekt für diesen Haushalt verwenden. In dessen SQL Editor `supabase/cassette-sync.sql` einmal ausführen.
2. Im Bereich **Authentication → Users** die beiden E-Mail-Konten anlegen und bestätigen oder einladen. Anschliessend ihre Benutzer-IDs in die Mitgliedschaftstabelle eintragen:

   ```sql
   insert into budget_sync.members (user_id)
   select id from auth.users
   where email in ('erste-adresse@example.org', 'zweite-adresse@example.org');
   ```

3. E-Mail-Anmeldung aktivieren, öffentliche Registrierung ausschalten und SMTP für die beiden Adressen konfigurieren. Das für die Anmeldung verwendete **Magic Link**-Template muss den Einmalcode `{{ .Token }}` enthalten. Die App verwendet die Option `create_user: false`.
4. Die Projekt-URL und den **Publishable Key** oder älteren `anon`-Key als Build-Variablen setzen. Der Service Role Key und SMTP-Zugangsdaten gehören weder in den Build noch in dieses Repository.

## Start auf dem Mac

Node.js und Python 3 werden zum Start des lokalen Builds benötigt. Vom Projektordner aus:

```sh
BUDGET_SUPABASE_URL=https://projekt.supabase.co \
BUDGET_SUPABASE_PUBLIC_KEY=sb_publishable_... \
npm run build

python3 -m http.server 8765 --bind 127.0.0.1 --directory dist
```

Im Browser `http://localhost:8765` öffnen. Der lokale Server liefert nur die Dateien aus dem lokalen Build. Er kann ohne Internet gestartet werden. Dieselbe Adresse und dasselbe Browserprofil verwenden, damit die Arbeitsfassung wiedergefunden wird. Die normale Ausgabe im Repository lässt sich weiterhin ohne Cloud-Konfiguration starten. Eine native macOS-Paketierung ist in diesem Pilotstand nicht enthalten.

## Cloudflare Pages

Ein Pages-Projekt mit dem GitHub-Repository und dem gewünschten Pilot-Branch verbinden. Framework-Voreinstellung **None**, Build-Befehl `npm run build`, Ausgabeverzeichnis `dist`. Die beiden `BUDGET_SUPABASE_…`-Build-Variablen für die gewünschte Umgebung setzen. Der Build erlaubt Verbindungen ausschliesslich zur angegebenen Supabase-Adresse. Budgets kommen erst nach der Anmeldung und der serverseitigen Prüfung der Mitgliedschaft in den Browser.

## Konflikte und Grenzen

- Der Server akzeptiert Uploads nur auf Basis der aktuellen Revision. Jeder Upload hat eine feste ID, sodass eine verlorene Antwort beim Wiederholen keine weitere Revision erzeugt.
- Im Konflikt lassen sich beide Fassungen herunterladen. Die App fragt, welche Fassung weiterverwendet werden soll. Die lokale Fassung wird zusätzlich im Browser gesichert. Jede angenommene Cloud-Revision bleibt in der Tabelle `budget_sync.versions`; für ältere Cloud-Revisionen gibt es im Pilotstand noch keine Oberfläche.
- Die ganze Kassette wird übertragen. Der Pilot erlaubt bis zu **4 MiB pro Cloud-Kassette**. Grössere Kassetten lassen sich lokal speichern und exportieren. Es gibt keine automatische Aufbewahrungsgrenze für Cloud-Revisionen.
