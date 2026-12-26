import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import release from './src/release.json' with { type: 'json' };

/** Shared links show these. Link previews don't run the app, so each page gets its own HTML. */
const PREVIEWS = [
  {
    path: 'features',
    title: 'Features · Finance Tracker',
    description:
      'Everything Finance Tracker does for your family: money, investments, loans and privacy.',
  },
  {
    path: 'privacy',
    title: 'Privacy · Finance Tracker',
    description: 'How Finance Tracker keeps your records encrypted, and what it can and can’t see.',
  },
];

/**
 * Large libraries an install doesn't carry: the PDF reader, wanted only when a statement PDF is
 * chosen, and three helpers jsPDF offers that this app never uses. They get their own folder, so
 * leaving them out by name can't also leave out one of the app's own files.
 */
const ON_DEMAND = /node_modules\/(pdfjs-dist|html2canvas|dompurify|canvg)\//;

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

export default defineConfig(({ command }) => ({
  // Firestore's pattern matching for queries this app never makes. See the stub.
  ...(command === 'build'
    ? {
        resolve: {
          alias: { re2js: fileURLToPath(new URL('./src/data/re2jsStub.ts', import.meta.url)) },
        },
      }
    : {}),
  build: {
    // The site's security policy refuses fonts written into the stylesheet.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
    rolldownOptions: {
      output: {
        chunkFileNames: ({ facadeModuleId }) =>
          ON_DEMAND.test(facadeModuleId ?? '')
            ? 'assets/on-demand/[name]-[hash].js'
            : 'assets/[name]-[hash].js',
      },
    },
  },
  plugins: [
    react(),
    {
      // Lets a running app read what a newer version includes.
      name: 'release-notes',
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'version.json',
          source: JSON.stringify(release),
        });
      },
    },
    {
      // The sign-in screen waits on Firebase sign-in, which loads after the app starts. Asking
      // for it up front lets it download alongside the app instead of after it.
      name: 'preload-sign-in',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html, context) {
          const chunks = Object.values(context.bundle ?? {}).filter(
            (file) => file.type === 'chunk',
          );
          const signIn = chunks.find((chunk) => chunk.name === 'firebaseAuth');
          if (!signIn) throw new Error('The sign-in chunk to preload is missing.');
          const links = [signIn.fileName, ...signIn.imports]
            .filter((file) => !html.includes(file))
            .map((file) => `  <link rel="modulepreload" crossorigin href="/${file}">\n`);
          return html.replace('</head>', `${links.join('')}  </head>`);
        },
      },
    },
    {
      name: 'page-previews',
      apply: 'build',
      closeBundle() {
        const html = readFileSync('dist/index.html', 'utf8');
        for (const { path, title, description } of PREVIEWS) {
          const page = html
            .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
            .replace(/(name="description" content=")[^"]*/, `$1${escape(description)}`)
            .replace(/(property="og:title" content=")[^"]*/, `$1${escape(title)}`)
            .replace(/(property="og:description" content=")[^"]*/, `$1${escape(description)}`)
            .replace(
              /(property="og:url" content=")[^"]*/,
              `$1https://finance-trackerp.web.app/${path}`,
            );
          mkdirSync(`dist/${path}`, { recursive: true });
          writeFileSync(`dist/${path}/index.html`, page);
        }
      },
    },
    VitePWA({
      // Updates wait for the person to accept them, so unsaved work is never lost.
      registerType: 'prompt',
      injectRegister: false,
      // The phone fetches these itself when it installs the app.
      includeManifestIcons: false,
      manifest: {
        name: 'Finance Tracker',
        short_name: 'Finance Tracker',
        description:
          'Track your family’s income, expenses, investments and loans in one place. Free, and encrypted on your phone.',
        id: '/',
        start_url: '/',
        display: 'standalone',
        background_color: '#0b1f1d',
        theme_color: '#0b1f1d',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon-monochrome-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'monochrome',
          },
        ],
        // Shown in Android's install pop-up. Sample data only.
        screenshots: [
          ...['dashboard', 'investments', 'debts', 'privacy'].map((name) => ({
            src: `/screenshots/${name}.png`,
            sizes: '1170x2532',
            type: 'image/png',
            form_factor: 'narrow' as const,
          })),
          {
            src: '/screenshots/desktop.png',
            sizes: '1280x800',
            type: 'image/png',
            form_factor: 'wide' as const,
          },
        ],
        // A long press on the app icon offers these.
        shortcuts: [
          {
            name: 'Add expense',
            url: '/cash-flow?add=expense',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Add income',
            url: '/cash-flow?add=income',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Investments',
            url: '/investments',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
          {
            name: 'Loans',
            url: '/debts',
            icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }],
          },
        ],
      },
      workbox: {
        // App files only. Financial records stay in Firestore's own cache.
        globPatterns: ['**/*.{js,css,html,png,webp,woff2}'],
        // Only needed by link previews, installing and iPhone launch, never offline. Other
        // alphabets download when a name uses them. For `on-demand`, see above.
        globIgnores: [
          'og-image.png',
          'screenshots/**',
          'splash/**',
          'icons/icon-512.png',
          'icons/icon-maskable-512.png',
          'icons/icon-monochrome-512.png',
          'assets/inter-{cyrillic,greek,vietnamese,latin-ext}*.woff2',
          'assets/on-demand/**',
          'assets/pdf.worker*',
        ],
        runtimeCaching: [],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3_000_000,
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    globals: true,
  },
}));
