# Änderungen

Neueste zuerst. Datenformat und Datenbank bleiben abwärtskompatibel, solange hier nichts anderes steht.

## Unveröffentlicht

### Synchronisation zwischen Geräten
- Abgleich über einen gemeinsamen Ordner (z. B. Nextcloud): jedes Gerät eine eigene Sync-Datei,
  pro Eintrag gewinnt die jüngere Änderung, Löschungen werden übertragen.
- Laptop (Chromium): automatisch, solange die App offen ist. Handy: Datei einlesen und eigene
  Datei speichern, je mit einem Tipp.
- Eigener Sync-Ordner, getrennt vom Backup-Ordner; Sync-Dateien werden im Backup-Import abgelehnt.
- Rückfrage, wenn ein Abgleich mehr als 10 Einträge löschen würde.
- **Datenbank-Version 2**: Änderungszeiten für Messgrößen, Tags, Ziele und Körpergröße sowie
  Löschvermerke. Die Migration erfolgt beim ersten Start automatisch und ohne Datenverlust.
- Anleitung: `docs/synchronisation.md`.

### Speicherort für Backups und Exporte
- Einstellungen → *Speicherort*: Ordner über den Ordnerdialog wählen, ändern oder entfernen;
  der Ordnername wird angezeigt, dazu, ob der Zugriff erlaubt ist.
- Alle Exporte (JSON, verschlüsselt, CSV, Kalenderdatei, Bericht, Bild) landen dort,
  abschaltbar für manuelle Exporte. Gleichnamige Dateien werden nie überschrieben („(2)“).
- Das automatische Backup nutzt denselben Ordner.
- Grenzen: nur Chrome, Edge, Brave am Desktop. Browser zeigen nur den Ordnernamen,
  nicht den vollständigen Pfad, und erlauben keinen getippten Pfad.

### Diagramm als Bild teilen
- Auswertung → *Als Bild teilen*: PNG mit Titel, Zeitraum, sichtbaren Diagrammen
  (auch Vergleich), Legende in Worten und Fußzeile. Auf Handy und Tablet über das
  Teilen-Menü, am Desktop als Download.

### Vorjahresvergleich
- Auswertung (Einzelansicht) → *Vorjahr*: Der 7-Tage-Durchschnitt des Vorjahres liegt
  als dünne graue Linie über dem aktuellen Zeitraum; der Tooltip nennt den Vorjahreswert.

### Eigener Zeitraum
- Auswertung und Bericht: neben 30 Tagen, 90 Tagen, 1 Jahr und „Alles“ jetzt
  „Eigener“ mit Von- und Bis-Datum (höchstens bis heute).

### Letzten Wert übernehmen
- Unter jedem leeren Feld der Eingabe steht der letzte Wert vor dem gewählten Tag
  („gestern“, „vor 3 Tagen“ oder Datum). Ein Tipp übernimmt ihn und markiert ihn zum Anpassen.

### Messkalender
- Verlauf → *Kalender*: Monatsansicht (Montag zuerst), gemessene Tage hinterlegt,
  ein Punkt je Messwert, ✎ für Notizen, farbige Striche für Tags.
- Ein Tipp auf einen Tag öffnet ihn in der Eingabe; Blättern und „Heute“.
- „Gemessen an x von y Tagen“ für den angezeigten Monat. Der Tag-Filter gilt auch hier.

### Automatisches Backup
- Häufigkeit täglich, wöchentlich (Standard) oder monatlich; nur bei Änderungen.
- Speicherort frei wählbar (Chromium am Desktop): Die App schreibt selbst in den Ordner
  und räumt alte automatische Backups auf (5, 10, 20 oder alle behalten).
- Ohne Ordner-Unterstützung (iPhone, Android, Firefox, Safari): Hinweis bei Fälligkeit,
  „Jetzt sichern“ per Download bzw. Teilen-Menü.
- Backup-Hinweis auf der Startseite folgt dem gewählten Intervall.
- Eigene Geräte-Datenbank `lotlinie-geraet` für gerätebezogene Einstellungen
  (`src/db/device.ts`). Die Messwert-Datenbank bleibt unverändert.

## 0.1.0

Erste vollständige Fassung: Eingabe, Verlauf, Tags, Auswertung mit Diagramm und Trend,
eigene Messgrößen, Export und Import (JSON, verschlüsselt, CSV, Apple Health),
Kalendererinnerung, Druckbericht, Offline-Betrieb.
