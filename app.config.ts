/**
 * Die einzige Stelle für Name und Adresse der App.
 *
 * `id` bestimmt Dateinamen der Exporte sowie die Namen von Datenbank und Cache.
 * `base` muss zum Pfad auf GitHub Pages passen (`/<repository>/`).
 * Nach der ersten echten Nutzung `id` und `base` nicht mehr ändern,
 * sonst sind vorhandene Daten nicht mehr erreichbar.
 */
export const APP = {
  name: 'Lotlinie',
  id: 'lotlinie',
  base: '/lotline/',
} as const;
