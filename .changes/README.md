# Änderungsdateien

Jede Änderung bringt eine eigene Datei `<thema>-<eindeutige-id>.md` mit, ohne Versionsnummer:

```markdown
---
package: budget
bump: minor   # major | minor | patch | none
---

### Hinzugefügt
- …
```

Beim Release wird aus den vorhandenen Dateien die Version bestimmt, der CHANGELOG geschrieben und die verbrauchten
Dateien im selben Commit entfernt. Diese Datei bleibt.
