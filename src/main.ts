import { mount } from 'svelte';
import App from './ui/App.svelte';
import './ui/app.css';
import { startAutoBackup } from './ui/autoBackup.svelte';
import { initPwa } from './ui/pwa.svelte';
import { startSync } from './ui/sync.svelte';
import { checkPersist } from './ui/storage.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app fehlt');

const app = mount(App, { target });

initPwa();
// Status des dauerhaften Speichers; angefragt wird nach dem ersten Speichern.
void checkPersist();
// Automatisches Backup: beim Start, alle 30 Minuten und beim Zurückkehren zur App prüfen.
startAutoBackup();
// Synchronisation über den Sync-Ordner, falls eingerichtet.
startSync();

export default app;
