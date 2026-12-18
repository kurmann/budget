# Cloudflare und Supabase einrichten

Stand 18.12.2026, `FW-DATEISYNC-20261218`. Cloudflare-Konto und Supabase-Projekt bestehen.
Schema, privater Bucket, Probehaushalt und Edge Function sind eingerichtet.
Abschnitte 1 und 2 bei dieser Installation nicht wiederholen. Die folgenden Schritte sind
für den geprüften Prototyp vorbereitet, noch keine Bestätigung einer funktionierenden Cloud-Installation.
Nur erfundene Daten verwenden, bis der Live-Rundlauf mit beiden Konten bestanden ist.

## 1. Konten

1. Bei https://dash.cloudflare.com/sign-up ein persönliches Cloudflare-Konto erstellen und E-Mail bestätigen.
   Für den Prototyp keine Domain übertragen und keine DNS-Einträge ändern.
2. Bei https://supabase.com/dashboard ein Supabase-Konto erstellen. Neues Projekt `Finanzwerkstatt`
   in einer bewusst gewählten Region anlegen. Datenbankpasswort selbst sicher aufbewahren, nicht in Chat oder Git schreiben.
3. Für den ersten Durchgang noch keinen echten Finanzbestand importieren.

Die vorhandene Domain ist **kurmann.swiss**, späterer Host **finanzen.kurmann.swiss**.
Das ist keine Voraussetzung für `pages.dev`.

## 2. Datenbank und private Dateien

Im SQL Editor des richtigen Supabase-Projekts zuerst den Iststand prüfen:

```sql
select schema_name from information_schema.schemata
where schema_name in ('budget_sync','budget_files');
select id, public from storage.buckets where id = 'budget-files';
```

Nur wenn `budget_files` noch nicht eingerichtet ist: `supabase/file-sync.sql` einmal ausführen.
Bei vorhandenem Schema nichts blind erneut ausführen; Migrationen und Funktionen vergleichen.
Das alte `budget_sync` des ZIP-Piloten wird nicht verändert oder als neue Revision weiterverwendet.

Ein Projekt für die gemeinsame Haushaltskassette anlegen und seine UUID notieren:

```sql
insert into budget_files.projects(id,title)
values (gen_random_uuid(),'Haushalt – erfundene Probe') returning id;
```

Die Cloud-Projekt-UUID ist eine technische Freigabegrenze; die Dokumentkennung der Kassette
wird beim ersten gültigen Commit fest gebunden. Alle Töpfe dieses Haushalts gehören zum selben Projekt.

## 3. Anmeldung und genau zwei freigeschaltete Konten

Das Dashboard der Probe erlaubt die Änderung der Standardvorlage erst mit eigenem SMTP.
Die Standardmail enthält lediglich einen Link. Vor dem ersten Codeversand SMTP einrichten
und die Vorlage «Magic link or OTP» auf einen sichtbaren Zahlencode umstellen.

Unter Authentication die E-Mail-Anmeldung aktivieren und öffentliche Neuregistrierung deaktivieren.
Die beiden persönlichen Nutzer unter Authentication → Users anlegen und bestätigen/einladen.
Im Magic-Link-E-Mail-Template `{{ .Token }}` als sichtbaren Einmalcode ausgeben. Die App fordert
mit `create_user:false` einen Code an und prüft ihn als E-Mail-OTP.

Für E-Mails an normale App-Nutzer eigenes SMTP konfigurieren. Supabases eingebauter Maildienst
ist zum Testen eingeschränkt und sendet nur an freigeschaltete Projekt-Teamadressen. Die Frau
muss dafür keine Entwicklerrechte auf das Supabase-Projekt bekommen: Sie erhält ein App-Konto;
eigener SMTP-Versand ist der dafür passende Weg. Bestehenden Mailanbieter prüfen, bevor ein
zusätzlicher Dienst gewählt wird. SMTP-Passwort bleibt in Supabase, nicht im Repository.

Nach Kontrolle der Nutzer-IDs gezielt die beiden Mitgliedschaften anlegen:

```sql
insert into budget_files.members(project,user_id)
select '<PROJEKT-UUID>'::uuid,id from auth.users
where email in ('patrick@example.org','partnerin@example.org');
```

Beispieladressen vor Ausführung durch die tatsächlichen Konten ersetzen. Danach prüfen,
dass genau die gewünschten beiden IDs eingetragen sind. Weitere Konten erhalten keine Mitgliedschaft.

## 4. Edge Function bereitstellen

Die Funktion `supabase/functions/budget-files/index.ts` wird **zusammen mit ihren relativen
Imports aus `js/core` und `js/server`** gebündelt. Keine einzelne TS-Datei ohne Imports ins Dashboard kopieren.

Mit verfügbarer offizieller Supabase-CLI aus dem Repo:

```sh
supabase login
supabase link --project-ref <SUPABASE-PROJEKTREF>
supabase functions deploy budget-files --no-verify-jwt
```

`--no-verify-jwt` ist bewusst: Die Funktion authentifiziert jeden einzelnen Aufruf selbst
über `/auth/v1/user`; ohne gültige Sitzung wird vor jedem Datenzugriff abgewiesen. Das unterstützt
auch moderne Publishable Keys. Die eingebauten `SUPABASE_URL` und `SUPABASE_SERVICE_ROLE_KEY`
werden ausschliesslich serverseitig verwendet. Niemals den Service Role Key als Build-Variable setzen.

Alternativ kann eine verbundene Supabase-Entwicklerverbindung Migration und Deployment übernehmen.
Dieser Zugang ist Projektverwaltung, nicht der spätere MCP-Zugang für Finanzaktionen.
Die CLI ist auf dem geprüften Mac noch nicht installiert; ein echtes Deployment wurde nicht ausgeführt.

## 5. Cloudflare Pages

Aktueller Cloudflare-Ablauf: Workers & Pages → Create application → unten **Continue to Pages**
(oder Get started) → **Import an existing Git repository**. Cloudflare bewirbt oben auch Workers;
für diesen ADR wird ausdrücklich Pages verwendet.

- Repository: `kurmann/budget`; Zugriff auf dieses Repo begrenzen.
- Prototypzweig: `codex/dateiabgleich` (kein Merge auf main nötig).
- Framework: None.
- Build command: `npm run build`.
- Build output directory: `dist`.
- Node.js: mindestens 22 für die Entwicklungs-/Prüfwerkzeuge; lokal geprüft mit 26.
- Build-Variablen für die gewählte Umgebung:
  - `BUDGET_SUPABASE_URL=https://<PROJEKTREF>.supabase.co`
  - `BUDGET_SUPABASE_PUBLIC_KEY=sb_publishable_...` (oder älterer anon-Key)
  - `BUDGET_PROJECT_ID=<UUID AUS SCHRITT 2>`

Nach dem Build die zugeteilte `https://<name>.pages.dev`-Adresse notieren. Diese als Site URL
in Supabase Auth eintragen. Der Code wird öffentlich ausgeliefert; private Dateien liegen nur im
privaten Supabase-Projekt. Echte Daten gehören weder ins Git-Repo noch in Pages-Assets.

## 6. Dieselbe Verbindung in die Mac-Probe einbauen

Mit denselben drei öffentlichen Konfigurationswerten `scripts/testbau.sh` ausführen:

```sh
BUDGET_SUPABASE_URL=https://<PROJEKTREF>.supabase.co \
BUDGET_SUPABASE_PUBLIC_KEY=sb_publishable_... \
BUDGET_PROJECT_ID=<UUID> \
scripts/testbau.sh
```

URL, Publishable Key und Projekt-UUID sind keine geheimen Administrationsschlüssel. Die Sitzung
des persönlichen Kontos bleibt im lokalen WebKit-Profil. Für den Prototyp gibt es noch keinen
separaten nativen Keychain-Adapter. Nicht durch Service Role oder persönliche Management-Tokens ersetzen.

Der Offline-Testbau arbeitet im isolierten Repo-Ordner `.local/probe`.
Der separate signierte Mac-Testbau mit Cloud-Konfiguration liegt lokal in
`.local/cloud/Finanzwerkstatt.app`. Für die Probe nur einen Ordner mit erfundenen Daten wählen.
Beide Bauten verwenden dieselbe App-Kennung. Immer nur einen davon öffnen.

## Web-Einstieg

Die Pages-Probe unter https://finanzwerkstatt.pages.dev zeigt zuerst die Anmeldung.
Die statische Oberfläche ist öffentlich. Nur die angemeldete und freigeschaltete Person
kann den gemeinsamen Haushalt laden. Das mit der Projektverwaltung verbundene GitHub-Konto
ist kein Login für den Haushalt. Die erste persönliche Mitgliedschaft ist eingerichtet.
Noch offen sind SMTP, Codeversand und das zweite Konto. Passkeys sind nicht aktiviert worden.
Verwende auf gemeinsam genutzten Geräten ein persönliches Browserprofil. Vor dem Abmelden
die Anzeige «Synchronisiert» abwarten. Lokale Kopien verbleiben im Profil.

## 7. Tatsächliche Live-Abnahme

1. Mac mit erfundener Kassette: lokal speichern, anmelden, abgleichen. Revision 1 im Backend prüfen.
2. Web in einem zweiten Browserprofil: mit dem zweiten persönlichen Konto anmelden, automatisches Öffnen desselben Haushalts prüfen.
3. Web-Journal ändern, automatische Sicherung abwarten; Uploadprotokoll: unveränderten Beleg nicht nochmals übertragen.
4. Neuen erfundenen Beleg hinzufügen; genau ein neuer Inhalt plus geänderte Projektdateien.
5. Netzwerk unterbrechen, während Dateien hochgeladen werden und nachdem die Freigabe erfolgreich war,
   aber bevor die Antwort ankommt. Wiederholen; keine halbe Revision, kein doppelter Commit.
6. Beide Geräte auf derselben Revision ändern; Konflikt sichtbar, beide vollständigen Fassungen abrufbar.
7. Drittes Konto ohne Mitgliedschaft: Revision, bekannte Datei-Hashes und Uploads verweigert.
8. Web vollständig exportieren, lokal importieren, Manifest und Tagmanifest mit `shasum -a 256 -c` prüfen.
9. Erst danach persönliche Daten übernehmen und Speicherbudget/Aufbewahrung für den Betrieb bestimmen.

Die lokale Prüfung deckt SQL-Logik, Fachmodell und Fehlerfälle ab. Sie ersetzt keine echte
Supabase-Sitzung, keine Storage-Policy-Prüfung am Dienst und keinen Cloudflare-Live-Test.

## Spätere Domain

Erst nach der erfolgreichen Probe `finanzen.kurmann.swiss` im Pages-Projekt als Custom Domain
hinzufügen. Bestehenden DNS-Anbieter und Iststand vorher prüfen; die Domainregistrierung muss dafür
nicht auf Verdacht verschoben werden. Die dann angezeigten DNS-Schritte gezielt ausführen.

Quellen: [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/),
[Supabase E-Mail-OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless),
[Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp),
[Edge-Authentifizierung](https://supabase.com/docs/guides/functions/auth).
