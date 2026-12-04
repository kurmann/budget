---
package: budget
bump: minor
---

### Hinzugefügt

- **Entwurf** (wahlweise, standardmässig aus, Knopf «Entwurf: aus» in der Kopfzeile): Solange etwas ungespeichert ist, hält
  die App die Kassette im Browser bereit (IndexedDB). Nach einem Neuladen, einem Absturz oder einem verworfenen Tab bietet
  die Startansicht «Wiederherstellen» an. Der Entwurf wird beim Speichern, beim Verwerfen und beim Ausschalten gelöscht;
  er ist nicht verschlüsselt und ersetzt das Speichern nicht.
- **Cmd-S** (Ctrl-S) speichert, mit Umschalt «Speichern unter».
- Neben dem Titel steht, **seit wann** etwas ungespeichert ist («ungespeichert seit 14:32») und ob der Entwurf gesichert ist.
- Wo der Browser nicht in die Datei zurückschreiben kann (Safari, Firefox), steht bei ungespeicherten Änderungen ein
  Hinweis, dass «Speichern» eine neue Kopie herunterlädt.

### Geändert

- Im Browser bleibt weiterhin nichts zurück, ausser drei Einstellungen ohne Inhalt (Ansicht, hell oder dunkel, Entwurf an
  oder aus) und, nur bei eingeschaltetem Entwurf, der Entwurf selbst. Der Text im Fuss und auf der Startseite sagt es.
