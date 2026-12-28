import { mount } from 'svelte';
import App from './ui/App.svelte';
import './ui/app.css';
import { initPwa } from './ui/pwa.svelte';
import { checkPersist } from './ui/storage.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('#app fehlt');

const app = mount(App, { target });

initPwa();
// Status des dauerhaften Speichers; angefragt wird nach dem ersten Speichern.
void checkPersist();

export default app;
