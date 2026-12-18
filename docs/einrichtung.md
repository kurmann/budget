# Cloudflare und Supabase einrichten

Stand 18.12.2026, `FW-DATEISYNC-20261218`. Cloudflare-Konto und Supabase-Projekt bestehen.
Schema, privater Bucket, Probehaushalt und Edge Function sind eingerichtet.
Abschnitte 1 und 2 bei dieser Installation nicht wiederholen. Für den Auslieferungsstand siehe [Release-Vermerk](../RELEASE.md).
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

Site URL und einzige Passkey-Origin auf `https://finanzen.kurmann.swiss` setzen.
RP ID ist `finanzen.kurmann.swiss`, Anzeigename Finanzwerkstatt. Offene Registrierung abschalten.
Pro Person ein bestätigtes Konto mit eigenem zufälligem Startpasswort anlegen.
Das Startpasswort vertraulich behandeln. Es hat keine eigene Ablaufzeit und muss bei
abgebrochener Einrichtung administrativ ersetzt werden. Keine Zugangsdaten in Git oder Chat.

Auf einem persönlichen Gerät «Ersten Passkey einrichten» wählen, E-Mail und Startpasswort
eingeben, Gerätemeldung bestätigen. Nach Registrierung ersetzt die App das Startpasswort
durch einen unbekannten Zufallswert. Bei Fehler erneut abschliessen und den Wechsel prüfen.
Anschliessend mit dem Passkey anmelden und möglichst einen unabhängigen Ersatzschlüssel
hinterlegen. Bei Verlust aller Schlüssel ist eine erneute administrative Freischaltung nötig.
Die App fordert keine Mailcodes an. Der Passwortanbieter bleibt für die Einrichtung aktiv.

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
Die bisherige Funktion läuft bereits. Die neue Fassung mit Passkey-Prüfung erst nach dem unten beschriebenen Anmeldetest bereitstellen.

## 5. Cloudflare Pages

Aktueller Cloudflare-Ablauf: Workers & Pages → Create application → unten **Continue to Pages**
(oder Get started) → **Import an existing Git repository**. Cloudflare bewirbt oben auch Workers;
für diesen ADR wird ausdrücklich Pages verwendet.

- Repository: `kurmann/budget`; Zugriff auf dieses Repo begrenzen.
- Produktionszweig für Cloudflare Pages: `codex/dateiabgleich`. Beim Release auf den geprüften Stand vorspulen.
- Framework: None.
- Build command: `npm run build`.
- Build output directory: `dist`.
- Node.js: mindestens 22 für die Entwicklungs-/Prüfwerkzeuge; lokal geprüft mit 26.
- Build-Variablen für die gewählte Umgebung:
  - `BUDGET_SUPABASE_URL=https://<PROJEKTREF>.supabase.co`
  - `BUDGET_SUPABASE_PUBLIC_KEY=sb_publishable_...` (oder älterer anon-Key)
  - `BUDGET_PROJECT_ID=<UUID AUS SCHRITT 2>`

Nach dem Build die zugeteilte `https://<name>.pages.dev`-Adresse notieren. Die eigene Domain in Pages zuordnen und den CNAME beim DNS-Anbieter setzen. Der Code wird öffentlich ausgeliefert; private Dateien liegen nur im
privaten Supabase-Projekt. Echte Daten gehören weder ins Git-Repo noch in Pages-Assets.

## 6. Dieselbe Verbindung in die Mac-Ausgabe einbauen

Für die signierte Release-Ausgabe mit den drei unten genannten Variablen `scripts/build-release.sh` verwenden. Das Skript erzeugt das Xcode-Projekt mit XcodeGen und prüft Bundle, Version und Signatur. Die Testbauten sind getrennt von der Release-Ausgabe.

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
`build/native/Build/Products/Debug/Finanzwerkstatt.app`. Für die Probe nur einen Ordner mit erfundenen Daten wählen.
Beide Bauten verwenden dieselbe App-Kennung. Immer nur einen davon öffnen.

## Web-Einstieg

Die Pages-Probe unter https://finanzwerkstatt.pages.dev verweist zur Anmeldung auf die eigene Domain.
Die statische Oberfläche ist öffentlich. Nur die angemeldete und freigeschaltete Person
kann den gemeinsamen Haushalt laden. Das mit der Projektverwaltung verbundene GitHub-Konto
ist kein Login für den Haushalt. Die erste persönliche Mitgliedschaft ist eingerichtet.
Passkeys sind für die eigene Domain aktiviert. Das zweite Konto steht aus.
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
[Supabase Passkeys](https://supabase.com/docs/guides/auth/passkeys),
[Edge-Authentifizierung](https://supabase.com/docs/guides/functions/auth).

## Unabhängiger Ersatzschlüssel und Umstellung des Dateidiensts (FW-API-20261218)

1. Im Web mit dem bisherigen Passkey anmelden. Unter «Haushalt und Konto» auf «Weiteren Passkey hinzufügen» klicken. Im Systemdialog einen FIDO2-Sicherheitsschlüssel mit PIN und Unterstützung für auffindbare Anmeldedaten auswählen. Ein zweites Gerät mit demselben synchronisierten Passkey ist keine unabhängige Reserve.
2. Die erste Sitzung offen lassen. In einem privaten Fenster die Anmeldung mit dem neuen Sicherheitsschlüssel wählen und das Öffnen des Haushalts prüfen. Den bisherigen Schlüssel separat testen. Den Ersatzschlüssel getrennt aufbewahren.
3. Vor der Freigabe in einer Testumgebung frische und erneuerte Web- und Mac-Sitzungen prüfen. budget-files und budget-api verlangen eine durch Supabase geprüfte persönliche Sitzung mit passkey in amr und Projektmitgliedschaft. Auch mit gültiger Mitgliedschaft müssen reine Passwort-, E-Mail- und Recovery-Sitzungen am Datenzugang scheitern.
4. Die Prüfung am Dateidienst schützt die Registrierung neuer Passkeys bei Supabase selbst nicht. Vor der Umstellung die E-Mail-Anmeldung, Wiederherstellung, bestehende Sitzungen und Registrierung weiterer Schlüssel gesondert prüfen. Bei Abschalten des E-Mail-Anbieters braucht die bisherige Ersteinrichtung per Startpasswort einen Ersatz für neue Konten und den Verlust aller Schlüssel. Kein Zugriff auf den Haushalt allein durch die Ersteinrichtung.
