# Finanzwerkstatt ausliefern

Seit 0.6.0 ist main der Produktionszweig für Cloudflare Pages. Ein Push löst
den Web-Build und den GitHub-Workflow unabhängig voneinander aus. Vorschauen
sind keine Produktionsfreigabe. In der Vorschau keine echten Daten testen.

1. Alte Clients gegen die neue API testen. SQL-Erweiterungen vorab separat
   einspielen. Bei Abhängigkeiten erst das kompatible Backend, dann die neue
   Bedienung in einem zweiten Schritt aktivieren.
2. `npm ci`, `npm test`, `npm run build` und `deno check --no-lock supabase/functions/budget-{api,files,mcp}/index.ts`
   ausführen. Bei Mac-Änderungen zusätzlich Swift und den signierten Bau prüfen.
3. Nach dem Push den Testlauf und den Schritt «Deploy API and MCP» einzeln
   kontrollieren. Bei fehlendem SUPABASE_ACCESS_TOKEN wird der Schritt übersprungen.
   Dann die zwei mit tools/prepare-edge.sh erzeugten Dateien aus .local/live
   separat im Dashboard bereitstellen. Den Zugang ausschliesslich als Secret
   hinterlegen. Bei Bedarf den Workflow manuell auf main erneut starten.
4. Auf der Produktionsdomain /components.json, /connect und
   /.well-known/oauth-authorization-server prüfen. Die Komponentenliste
   beschreibt die Zielkombination der Web-Ausgabe. Den tatsächlichen
   Funktionsstand zusätzlich im Dashboard und per Lesetest prüfen.
5. Bei der Plugin-Aktualisierung ein PNG bis 10 KB wählen, Werkzeuge und
   Rechte kontrollieren, dann mit Passkey verbinden. Eine bekannte Planung
   lesen. Bei gewählter Verlängerung nach Ablauf des ersten Zugriffstokens
   nochmals lesen. Keine Ausgabe für diesen Test anlegen.

Der Mac verwendet weiterhin den Dateidienst budget-files. Das Cloud-Deployment
ersetzt weder den Arbeitsordner noch die signierte Mac-Installation.
