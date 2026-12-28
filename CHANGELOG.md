# Änderungen

Neueste zuerst. Datenformat und Datenbank bleiben abwärtskompatibel, solange hier nichts anderes steht.

## Unveröffentlicht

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
