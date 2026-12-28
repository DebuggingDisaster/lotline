/** Übergibt die gewählte Datei an die Importseite (Dateien passen nicht in die Adresse). */
export const importState = $state<{ file: File | null }>({ file: null });
