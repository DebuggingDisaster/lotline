import { defineConfig, type Plugin } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { APP } from './app.config.ts';

/**
 * Content Security Policy: nur eigene Adresse, keine Inline-Skripte.
 * Im Entwicklungsserver braucht Vite Inline-Styles und eine WebSocket-Verbindung,
 * deshalb gilt dort eine gelockerte Fassung.
 */
function csp(dev: boolean): string {
  const rules = [
    "default-src 'self'",
    "script-src 'self'",
    dev ? "style-src 'self' 'unsafe-inline'" : "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
  ];
  return rules.join('; ');
}

function appHtml(dev: boolean): Plugin {
  return {
    name: 'lotlinie-html',
    transformIndexHtml(html) {
      return html.replaceAll('%APP_NAME%', APP.name).replace('%CSP%', csp(dev));
    },
  };
}

export default defineConfig(({ command }) => ({
  base: APP.base,
  plugins: [svelte(), appHtml(command === 'serve')],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}));
