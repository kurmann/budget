id: FW-DATEISYNC-20261218
backlog_id: FW-DATEISYNC-20261218
manager: codex-macbook
machine: macbook
topic: Finanzwerkstatt lokal und Web nach ADR-0127
branch: codex/dateiabgleich
base_commit: 8ec6226
base_version: 0.4.0
bump: minor
mode: testbau
status: testbau-vorgelegt
updated_at: 2026-12-18

Dateiweiser Abgleich, echte lokale BagIt-Ablage, Einrichtung und Beispieldatenprüfungen.
Kein Produktrelease beauftragt. Cloudflare-Konto und Supabase-Projekt eingerichtet.

candidate_commit: 406b89201e7efe04fb39b516e80820c019e2ac3a
review: https://github.com/kurmann/budget/pull/1

Patrick bestätigt eine Haushaltskassette mit mehreren Töpfen, Mac/Web vor MCP;
später finanzen.kurmann.swiss. Mac-Prototyp: native Swift/WebKit-App mit echtem BagIt-Arbeitsordner.
50 JS-/SQL-Tests, 4 Swift-Tests, Deno-Typecheck, stabil signierter App/CLI-Bau bestanden.
Mac-Neustart und manuelle Planung 18.50 CHF, vollständiger ZIP-Export mit shasum,
sowie echte IndexedDB und Browser-Neuladen bei abgeschaltetem Server tatsächlich geprüft.
Mac-Folgeprobe mit automatischer Sicherung, nativem Menü und Export einer separaten Vorschau geprüft.
Supabase-Schema, privater Bucket und Funktion eingerichtet. Pages-Probe 7904c3d auf https://finanzwerkstatt.pages.dev, Startseite und JS bytegleich geprüft.
Genau ein Mitglied. Legacy-JWT nur für budget-files aus. Ohne Sitzung und mit ungültigem Token jeweils 401.
Offen sind SMTP, OTP-Anmeldung, zweites Konto und Live-Abgleich. Kein Cloud-Abnahmestand.
Technische Übergabe: docs/pruefbericht-FW-DATEISYNC-20261218.md und docs/einrichtung.md.
Kein Produktrelease, keine Release-Zuständigkeit beansprucht, keine persönlichen Dokumente übernommen.


Web-Folgeprobe mit verpflichtender Anmeldung, automatischem Öffnen und Sichern,
Dateien in IndexedDB pro Benutzer, geprüftem Import und optionalem Export.
52 Tests grün. E-Mail-Code lokal simuliert, Sitzung, Neuaufruf und Logout im Browser geprüft.
Cloudflare-Weiterleitung von index.html im Service Worker berücksichtigt.
Entscheid für Passkeys auf finanzen.kurmann.swiss in docs/finanzwerkstatt-prototyp.md.

Passkey-Probe auf finanzen.kurmann.swiss live. App ohne OTP. Ersteinrichtung in Safari
bis zur Gerätebestätigung geprüft. 56 JS-/SQL- und 4 Swift-Tests grün, Mac signiert.
Persönliche Bestätigung, Mac-Rückruf und authentifizierter Live-Abgleich ausstehend.

Nachtrag zur Probe 406b892 · Safari zeigt nach Anmeldung den leeren Haushalt. Supabase bestätigt die Sitzung mit der Methode passkey. Passwortwechsel im Ablauf vorausgesetzt, kein separater Auditnachweis. Mac-Testbau 1218.1947 mit leerem Probeordner geöffnet. Mac-Rückruf und Live-Abgleich noch offen.

Mac-Rückruf erfolgreich. Supabase bestätigt zwei Passkey-Sitzungen für dasselbe Konto. Der Mac konnte den leeren Bestand abrufen. Keine Beispieldaten an das gemeinsame Projekt gebunden. Live-Dateitransfer und zweites Konto bleiben offen.
