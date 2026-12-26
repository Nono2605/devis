import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // le moteur PDF (~1,3 Mo) est chargé à la demande, seulement à la génération
  build: { chunkSizeWarningLimit: 1500 },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // la mise à jour est pilotée par src/components/UpdateBanner.tsx (vérification au retour dans l'app)
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icone.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Devis Ginier & Co',
        short_name: 'Devis Ginier',
        description: 'Devis, relances et suivi clients — Ginier & Co Sàrl',
        lang: 'fr-CH',
        theme_color: '#01432E',
        background_color: '#FBF8F3',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // lecture des tickets : chargée seulement quand on scanne (plusieurs Mo)
        globIgnores: ['ocr/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // notifications push (réception et ouverture de l'app au toucher)
        importScripts: ['push-sw.js'],
      },
    }),
  ],
})
