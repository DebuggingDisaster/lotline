# Lotlinie

Gewicht, Bauchumfang und weitere Messgrößen von Hand erfassen und den Verlauf auswerten.
Installierbare Web-App (PWA) für Handy und Laptop. Alle Daten bleiben im Browser des Geräts;
sie verlassen es nur über einen Export, den du selbst auslöst. Kein Server, kein Konto, kein Tracking.

## Funktionen

- Tageseingabe mit Tags und Notiz, Verlauf mit Filter, Bearbeiten und Rückgängig
- Diagramm mit 7-Tage-Durchschnitt, Trend (mit 95-%-Intervall), Ziel und Tag-Markierungen;
  Vergleich zweier Messgrößen
- Eigene Messgrößen, Ziele, Verhältnis Bauchumfang zu Körpergröße
- Export als JSON (auch verschlüsselt) und CSV; Import eigener Dateien, fremder CSV-Tabellen
  und aus Apple Health (`export.xml`), jeweils mit Vorschau
- Kalendererinnerung (.ics), Bericht zum Drucken oder als PDF
- Offline nutzbar, Updates erst nach Bestätigung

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
