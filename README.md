# Lotlinie

Gewicht, Bauchumfang und weitere Messgrößen von Hand erfassen und den Verlauf auswerten.
Installierbare Web-App (PWA). Alle Daten bleiben im Browser des Geräts; sie verlassen es nur
über einen Export, den du selbst auslöst.

## Entwicklung

Voraussetzung: Node 26 (siehe `.nvmrc`).

```sh
npm install
npx playwright install chromium   # einmalig, für die Ende-zu-Ende-Tests
npm run dev                       # Entwicklungsserver
npm run verify                    # Typprüfung, Tests, Build, Ende-zu-Ende-Tests
```

Name, technischer Name und Pfad auf GitHub Pages stehen nur in `app.config.ts`.

## Lizenz

GPL-3.0, siehe `LICENSE`.
