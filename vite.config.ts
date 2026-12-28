import { defineConfig, type Plugin } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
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
  plugins: [
    svelte(),
    appHtml(command === 'serve'),
    VitePWA({
      // Neue Versionen erst nach Bestätigung im Hinweis aktivieren.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: APP.base,
        name: APP.name,
        short_name: APP.name,
        description: 'Gewicht und Bauchumfang erfassen und den Verlauf auswerten. Alle Daten bleiben auf dem Gerät.',
        lang: 'de',
        dir: 'ltr',
        start_url: APP.base,
        scope: APP.base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#f6f7f8',
        theme_color: '#0b6e72',
        categories: ['health', 'lifestyle'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // Eindeutiger Cache-Name: Alle Projektseiten unter <name>.github.io teilen sich den Speicher.
        cacheId: APP.id,
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        navigateFallback: `${APP.base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: false,
        skipWaiting: false,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
}));
