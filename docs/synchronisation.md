# Synchronisation zwischen Geräten

Lotlinie hat keinen eigenen Server. Damit Laptop und Handy trotzdem dieselben Daten zeigen,
tauschen sie Dateien über einen Ordner aus, den du ohnehin synchronisierst, zum Beispiel mit
Nextcloud.

## So funktioniert es

- Jedes Gerät legt im **Sync-Ordner** seine eigene Datei ab, zum Beispiel
  `lotlinie-sync-laptop-1a2b3c4d.json` und `lotlinie-sync-handy-9f8e7d6c.json`.
  Ein Gerät beschreibt nie die Datei eines anderen; so kommt sich beim Hochladen nichts in die Quere.
- Beim Abgleich liest ein Gerät die Dateien der anderen und übernimmt, was dort **neuer** ist.
- Wurde etwas auf beiden Geräten geändert, gewinnt pro Eintrag die **jüngere Änderung**.
- **Löschen wird mit übertragen.** Gelöschtes taucht nicht wieder auf.
- Würde ein Abgleich **mehr als 10 Einträge löschen**, fragt die App vorher nach.
- „Alle Daten löschen“ setzt nur das eigene Gerät zurück; beim nächsten Abgleich kommen die
  Daten von den anderen Geräten zurück.

## Backups und Sync sind getrennt

| | Backup | Sync |
|---|---|---|
| Zweck | Sicherung, um Daten wiederherzustellen | Gleicher Stand auf allen Geräten |
| Ordner | Speicherort (Einstellungen → *Speicherort*) | eigener Sync-Ordner (Einstellungen → *Synchronisation*) |
| Dateien | `lotlinie-JJJJ-MM-TT.json`, `lotlinie-auto-…json` | `lotlinie-sync-<gerät>-<kennung>.json` |
| Einlesen | Einstellungen → *Importieren* | Einstellungen → *Synchronisation* |

Die App lässt nicht zu, dass beide denselben Ordner nutzen.

## Einrichten mit Nextcloud

1. In Nextcloud einen Ordner anlegen, z. B. **Lotlinie-Sync**. Getrennt davon für Backups z. B.
   **Lotlinie-Backups**.
2. **Laptop** (Chrome, Edge oder Brave, Nextcloud-Client installiert):
   Einstellungen → *Synchronisation* → Namen prüfen (z. B. „Laptop“) → **Sync-Ordner wählen** →
   den Ordner `Nextcloud/Lotlinie-Sync` auswählen. Ab jetzt gleicht die App automatisch ab,
   solange sie geöffnet ist.
3. **Handy** (iPhone oder Android, Nextcloud-App installiert):
   Einstellungen → *Synchronisation* → Namen prüfen (z. B. „Handy“). Dann zum Abgleichen:
   1. **Sync-Datei eines anderen Geräts einlesen** → in der Dateiauswahl Nextcloud →
      Lotlinie-Sync → die Datei des Laptops wählen → *Übernehmen*.
   2. **Eigene Sync-Datei speichern** → im Teilen-Menü Nextcloud (bzw. „In Dateien sichern“)
      → Ordner Lotlinie-Sync. Eine ältere Datei des Handys dort ersetzen.

Am Laptop läuft alles von selbst. Am Handy sind es die zwei Schritte oben, zum Beispiel einmal
am Tag oder nach dem Eintragen. Der Grund: Handy-Browser erlauben einer Web-App keinen
dauerhaften Zugriff auf einen Ordner.

## Gut zu wissen

- Sync-Dateien sind **unverschlüsselt**. Mit Nextcloud liegen sie auf deinem eigenen Server.
- Ein Abgleich ist jederzeit wiederholbar; zweimal dieselbe Datei einzulesen ändert nichts.
- Legen zwei Geräte unabhängig voneinander einen gleichnamigen Tag an, wird daraus kein doppelter Tag.
- Am Laptop zeigt die Liste *Andere Geräte*, von welchem Gerät welcher Stand zuletzt eingelesen wurde.
