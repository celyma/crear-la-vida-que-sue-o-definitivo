import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

import { VitePWA } from 'vite-plugin-pwa';

const APP_MANIFEST = {
  id: '/',
  name: 'Creando la vida que sueño',
  short_name: 'VidaSueño',
  description: 'Espacio privado de acceso exclusivo.',
  theme_color: '#FBF5E6',
  background_color: '#FBF5E6',
  display: 'standalone' as const,
  display_override: ['standalone', 'minimal-ui'] as ('standalone' | 'minimal-ui')[],
  orientation: 'any' as const,
  categories: ['finance', 'productivity'],
  lang: 'es-AR',
  prefer_related_applications: false,
  start_url: '/',
  scope: '/',
  icons: [
    {
      src: '/pwa-192x192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/pwa-maskable-512x512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

function collectReferencedAistudioAssets(): string[] {
  const srcRoot = path.resolve(__dirname, 'src');
  const found = new Set<string>();
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        for (const match of text.matchAll(/assets\/aistudio\/[A-Za-z0-9_.-]+/g)) {
          const rel = match[0];
          if (fs.existsSync(path.resolve(__dirname, 'public', rel))) {
            found.add(rel);
          }
        }
      }
    }
  };
  walk(srcRoot);
  return Array.from(found).sort();
}

export default defineConfig(() => {
  const enablePwaDevSw = process.env.DISABLE_HMR !== 'true';
  const referencedAistudioAssets = collectReferencedAistudioAssets();

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [],
        manifest: APP_MANIFEST,
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          navigationPreload: false,
          importScripts: ['/sw-notifications.js'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: [
            '**/*.{js,css,html,svg,woff,woff2}',
            'apple-touch-icon.png',
            'assets/illustrations/*.png',
            ...referencedAistudioAssets,
          ],
          globIgnores: ['src/**/*', 'node_modules/**/*'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/__/, /^\/sw\.js$/, /^\/sw-notifications\.js$/, /^\/manifest\.webmanifest$/],
          ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
          runtimeCaching: [
            {
              urlPattern: /\/api\/.*/i,
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /\.(?:png|jpg|jpeg|jfif|svg|webp|ico)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'local-images-cache',
                expiration: {
                  maxEntries: 150,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: enablePwaDevSw,
          type: 'classic',
        },
      }),
      // When HMR is disabled in dev, serve manifest.webmanifest directly and replace any legacy /dev-sw.js
      // registration without injecting VitePWA's HMR-dependent entry point.
      {
        name: 'dev-pwa-cleanup-and-manifest',
        apply: 'serve',
        configureServer(server) {
          if (enablePwaDevSw) return;
          server.middlewares.use((req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath === '/manifest.webmanifest') {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end(JSON.stringify(APP_MANIFEST));
              return;
            }
            if (urlPath === '/dev-sw.js') {
              res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
              res.setHeader('Cache-Control', 'no-store');
              res.end(
                [
                  'self.addEventListener("install", () => self.skipWaiting());',
                  'self.addEventListener("activate", (event) => {',
                  '  event.waitUntil((async () => {',
                  '    try {',
                  '      const keys = await caches.keys();',
                  '      await Promise.all(keys.filter((k) => k.includes("workbox") || k.includes("precache")).map((k) => caches.delete(k)));',
                  '    } catch {}',
                  '    try { await self.registration.unregister(); } catch {}',
                  '  })());',
                  '});',
                ].join('\n')
              );
              return;
            }
            next();
          });
        },
        transformIndexHtml(html) {
          if (enablePwaDevSw) return html;
          if (html.includes('rel="manifest"')) return html;
          return html.replace('</head>', '    <link rel="manifest" href="/manifest.webmanifest" />\n  </head>');
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
      dedupe: ['react', 'react-dom'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'motion/react',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/firebase/') || id.includes('/@firebase/')) return 'firebase';
            if (id.includes('/react/') || id.includes('/react-dom/')) return 'react';
            if (id.includes('/lucide-react/') || id.includes('/motion/') || id.includes('/framer-motion/')) {
              return 'ui';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
