# Lotlinie

Gewicht, Bauchumfang und weitere Messgrößen von Hand erfassen und den Verlauf auswerten.
Installierbare Web-App (PWA) für Handy und Laptop. Alle Daten bleiben im Browser des Geräts;
sie verlassen es nur über einen Export, den du selbst auslöst. Kein Server, kein Konto, kein Tracking.

## Funktionen

- Tageseingabe mit Tags und Notiz, letzten Wert mit einem Tipp übernehmen, Verlauf als Liste oder Messkalender, mit Filter, Bearbeiten und Rückgängig
- Diagramm mit 7-Tage-Durchschnitt, Trend (mit 95-%-Intervall), Ziel und Tag-Markierungen;
  Vergleich zweier Messgrößen, eigener Zeitraum, Vorjahresvergleich, Diagramm als Bild teilen
- Eigene Messgrößen, Ziele, Verhältnis Bauchumfang zu Körpergröße
- Automatisches Backup (täglich, wöchentlich, monatlich) in einen frei wählbaren Ordner
- Synchronisation zwischen Geräten über einen gemeinsamen Ordner, z. B. Nextcloud
  (siehe [docs/synchronisation.md](docs/synchronisation.md))
- Export als JSON (auch verschlüsselt) und CSV; Import eigener Dateien, fremder CSV-Tabellen
  und aus Apple Health (`export.xml`), jeweils mit Vorschau
- Kalendererinnerung (.ics), Bericht zum Drucken oder als PDF
- Offline nutzbar, Updates erst nach Bestätigung

## Speicherort und automatisches Backup

Einstellungen → *Speicherort*: Ordner über den Ordnerdialog wählen. Danach landen alle Exporte
(JSON, verschlüsselt, CSV, Kalenderdatei, Bericht, Bild) und die automatischen Backups dort;
gleichnamige Dateien werden nicht überschrieben, sondern bekommen „(2)“ angehängt.
Browser zeigen einer Web-App aus Sicherheitsgründen nur den Ordnernamen, nie den vollständigen
Pfad, und erlauben keinen getippten Pfad.

Einstellungen → *Automatisches Backup*. Häufigkeit: täglich, wöchentlich (Standard) oder monatlich.
Ein Backup entsteht nur, wenn sich seit dem letzten Backup etwas geändert hat.

| Browser | Verhalten |
|---|---|
| Chrome, Edge, Brave am Desktop | Speicherort wählbar. Die App schreibt bei Fälligkeit selbst `lotlinie-auto-JJJJ-MM-TT.json` hinein, solange sie geöffnet ist, und behält die letzten 5, 10, 20 oder alle automatischen Backups. Nach einem Browser-Neustart fragt der Browser manchmal einmal nach der Freigabe; die Startseite zeigt dann einen Hinweis. |
| iPhone, Android, Firefox, Safari | Kein fester Ordner möglich; Exporte gehen in den Download-Ordner bzw. ins Teilen-Menü. Bei Fälligkeit erscheint auf der Startseite ein Hinweis; „Jetzt sichern“ speichert per Download bzw. Teilen-Menü (dort z. B. „In Dateien sichern“). |

Automatische Backups sind unverschlüsselt, weil das Passwort nirgends gespeichert wird.
Die Ordner-Freigabe liegt in einer eigenen Geräte-Datenbank (`lotlinie-geraet`), nicht in Exporten.

## Synchronisation

Kurz: Jedes Gerät legt seine eigene Sync-Datei in einen gemeinsamen Ordner (z. B. Nextcloud)
und liest die der anderen; pro Eintrag gewinnt die jüngere Änderung, Löschungen werden
übertragen. Am Laptop (Chromium) automatisch, am Handy mit zwei Tipps. Backups und Sync nutzen
getrennte Ordner und Dateien. Anleitung: [docs/synchronisation.md](docs/synchronisation.md).

Technisch: Datenbank-Version 2 speichert Änderungszeiten und Löschvermerke; die Logik zum
Zusammenführen steht als reine Funktionen in `src/lib/sync.ts`.

## Entwicklung

Voraussetzung: Node 26 (siehe `.nvmrc`).

```sh
npm install
npx playwright install chromium   # einmalig, für die Ende-zu-Ende-Tests
npm run dev                       # Entwicklungsserver (ohne Service Worker)
npm run build && npm run preview  # gebaute App mit Service Worker und strenger CSP
npm run verify                    # Typprüfung, Tests, Build, Ende-zu-Ende-Tests
node scripts/icons.mjs            # PNG-Symbole aus public/*.svg neu erzeugen
```

Name, technischer Name und Pfad auf GitHub Pages stehen nur in `app.config.ts`.
Nach der ersten echten Nutzung Repository-Namen und Adresse nicht mehr ändern: Die Daten gehören
zur Adresse. Vorher exportieren.

Aufbau: `src/lib` enthält reine Funktionen (Berechnungen, Import, Export, Verschlüsselung),
`src/db` den Datenbankzugriff (Dexie), `src/ui` die Oberfläche (Svelte).

## Lizenz

GPL-3.0, siehe `LICENSE`.
