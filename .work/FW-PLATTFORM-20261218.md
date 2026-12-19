id: FW-PLATTFORM-20261218
backlog_id: FW-PLATTFORM-20261218
manager: codex-macbook
machine: macbook
topic: Freigaben, Abgleich und unabhängige Releases
branch: codex/plattform
base_commit: d96ed37
base_version: 0.5.0
bump: minor
mode: direct
status: released
updated_at: 2026-12-19

Direktrelease mit FW-API und FW-AUSGABEN. v0.6.0 Build 3 e8a42d3, Betriebsanleitung f0732d5. 68 Node-, 6 Swift-Tests, drei Deno-Prüfungen. Signiertes Apphouse und Benutzerinstallation. Cloudflare Pages main live, API und MCP manuell veröffentlicht, Migration chat-refresh.sql angewendet. Anonym 401, ungültige Verlängerung 400. Actions 50402009350 grün, Edge-Schritt übersprungen. Offen: CI-Zugang für Supabase, erneute Zustimmung im Plugin und produktiver Lesetest über den Tokenwechsel. Kein Hintergrunddienst beauftragt.
19.12.2026 Codex MacBook · CI-Inbetriebnahme auf codex/ci-edge. Token hinterlegt. Lauf 50450127875 vor Upload wegen fehlender CLI-Bestätigung abgebrochen. Nur Workflow ändern und veröffentlichten Stand erneut bereitstellen.
19.12.2026 · 2d37c46 · GitHub Actions 50450343795 durch main-Push gestartet. 68 lokale Tests, verify und edge erfolgreich. CLI 3.7.0 mit --remote und --yes bestätigt Deployment von budget-api und budget-mcp mit Edge Functions Read and write. Live anonym beide 401, OAuth-Metadaten erreichbar. Offen bleibt der persönliche Verlängerungstest.
