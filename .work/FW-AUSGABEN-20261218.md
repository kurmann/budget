id: FW-AUSGABEN-20261218
backlog_id: FW-AUSGABEN-20261218
manager: codex-macbook
machine: macbook
topic: Ausgaben und Belege in Mac, Web, Fach-API und MCP
branch: codex/ausgaben-belege
base_commit: dc5479e
base_version: 0.5.0
bump: minor
mode: direct
status: released
updated_at: 2026-12-18

Auftrag Patrick nach FW-API-20261218. Bestehende MCP-Verbindungen erhalten.
Web-Bereitstellung und Mac-Testbau, kein Tag.

18.12.2026 · Patrick autorisiert Web, Fach-API und MCP live sowie Mac als Testbau.
d96ed37 auf codex/dateiabgleich, Mac-Testbau 1218.2259 aus demselben Quellstand.
67 Node-Tests und 6 Swift-Tests bestanden, Deno-Prüfung und Signatur erfolgreich.
Mac lokal mit separatem Beispielordner geprüft, Planung ins Journal übernommen
und Löschdialog abgebrochen. Lokal im SDK alle neuen Aktionen einschliesslich
simuliertem Belegdownload getestet. Supabase budget-api und budget-mcp erneuert.
Cloudflare-Dateien und Discovery live geprüft, anonym 401 und bestehendes
list_plans nach erneuter Autorisierung live erfolgreich. Neue Werkzeuge im
ChatGPT-Konto noch nicht sichtbar. Echte Chat-Datei, neue Schreibvorgänge
im Cloud-Chat und Mac-Cloud-Rundlauf separat prüfen. Kein Release-Tag.
Nachtauftrag 18.12.2026 ersetzt die Testbau-Abnahme durch direkten Release mit FW-PLATTFORM-20261218.
18.12.2026 Direktrelease v0.6.0 (3) e8a42d3 mit FW-PLATTFORM-20261218, Plugin-Freigabe und Lesetest für die zusätzlichen Rechte separat.
