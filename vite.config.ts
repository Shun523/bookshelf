/// <reference types="vitest" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// mode "artifact": claude.ai の artifact として配る版。
//   サービスワーカーは使えないので PWA を外し、相対パスで出力する。
export default defineConfig(({ mode }) => {
  const artifact = mode === 'artifact'
  return {
    base: artifact ? './' : '/',
    define: {
      __ARTIFACT__: JSON.stringify(artifact),
    },
    build: {
      outDir: artifact ? 'dist-artifact' : 'dist',
      chunkSizeWarningLimit: 1200,
    },
    plugins: [
      react(),
      !artifact &&
        VitePWA({
          registerType: 'autoUpdate',
          injectRegister: null,
          includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
          manifest: {
            name: 'わたしの本棚',
            short_name: '本棚',
            description: '読んだ本を木の本棚に並べて、読んだところの要約や気づきを残す',
            lang: 'ja',
            theme_color: '#3b2414',
            background_color: '#2a1a0f',
            display: 'standalone',
            start_url: '/',
            // アイコンの長押しから、すぐ記録の画面を開く
            shortcuts: [{ name: '記録する', short_name: '記録', url: '/?record', icons: [{ src: 'icon-192.png', sizes: '192x192' }] }],
            icons: [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ],
          },
          workbox: {
            // フォントは数百の小さな断片なので最初には全部取らず、使った分だけ取っておく
            globPatterns: ['**/*.{js,css,html,svg,png}'],
            globIgnores: ['**/fonts-*.css'],
            navigateFallback: '/index.html',
            navigateFallbackDenylist: [/^\/functions\//],
            runtimeCaching: [
              {
                urlPattern: ({ request, url }) =>
                  request.destination === 'font' || /\/assets\/fonts-.*\.css$/.test(url.pathname),
                handler: 'CacheFirst',
                options: { cacheName: 'fonts', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 } },
              },
            ],
            maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          },
        }),
    ],
    test: {
      environment: 'jsdom',
      include: ['tests/**/*.test.{ts,tsx}'],
    },
  }
})
