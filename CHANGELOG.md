# Änderungen

Neueste zuerst. Datenformat und Datenbank bleiben abwärtskompatibel, solange hier nichts anderes steht.

## Unveröffentlicht

### Automatisches Backup (in Arbeit)
- Regeln für Fälligkeit und Aufräumen als reine Funktionen (`src/lib/autoBackup.ts`).
- Eigene Geräte-Datenbank `lotlinie-geraet` für gerätebezogene Einstellungen
  (`src/db/device.ts`). Die Messwert-Datenbank bleibt unverändert.

## 0.1.0

Erste vollständige Fassung: Eingabe, Verlauf, Tags, Auswertung mit Diagramm und Trend,
eigene Messgrößen, Export und Import (JSON, verschlüsselt, CSV, Apple Health),
Kalendererinnerung, Druckbericht, Offline-Betrieb.
