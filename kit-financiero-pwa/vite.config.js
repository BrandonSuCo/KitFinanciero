import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = env.VITE_API_PROXY || 'http://localhost:8000';
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'iconos/apple-touch-icon.png'],
        manifest: {
          name: 'Sistema Kit Financiero 2026',
          short_name: 'Kit Financiero',
          description: 'Automatización y validación contable: balanza, papeles de trabajo, estados financieros y cédulas.',
          lang: 'es-MX',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'any',
          background_color: '#0f172a',
          theme_color: '#1e3a8a',
          icons: [
            { src: '/iconos/icono-192.png', sizes: '192x192', type: 'image/png' },
            { src: '/iconos/icono-512.png', sizes: '512x512', type: 'image/png' },
            { src: '/iconos/icono-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          importScripts: ['/sw-push.js'],
          runtimeCaching: [
            {
              // Consulta sin conexión: cédulas, empresas y periodos ya vistos
              urlPattern: ({ url, request }) =>
                request.method === 'GET' && /^\/api\/v1\/(cedulas|empresas|periodos|estados-financieros|papeles|catalogos)/.test(url.pathname) && !url.pathname.endsWith('/descarga'),
              handler: 'NetworkFirst',
              options: { cacheName: 'api-consultas', networkTimeoutSeconds: 4, expiration: { maxEntries: 300, maxAgeSeconds: 7 * 24 * 3600 } },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    server: { port: 5174, strictPort: true, proxy: { '/api': { target: api, changeOrigin: false } } },
    preview: { port: 4173, proxy: { '/api': { target: api, changeOrigin: false } } },
  };
});
