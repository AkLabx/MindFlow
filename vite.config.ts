import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Vite Configuration File
 *
 * This configuration sets up the Vite build tool for the React application.
 * It handles environment variables, server settings, plugin integration (React, PWA),
 * and path aliases.
 *
 * @param {object} configEnv - The configuration environment object.
 * @param {string} configEnv.mode - The mode the app is running in (e.g., 'development', 'production').
 * @returns {import('vite').UserConfig} The Vite configuration object.
 */
export default defineConfig(({ mode }) => {
    // Load environment variables based on the current mode
    const env = loadEnv(mode, '.', '');
    const isProduction = mode === 'production';

    // Set base path: '/MindFlow/' for GitHub Pages production deploy, '/' for local development
    const base = process.env.VITE_BASE_URL || (isProduction ? '/MindFlow/' : '/');

    // Normalize optional build-time environment overrides (supports both VITE_* and legacy CI secret names).
    // Empty strings allow `src/config/environment.ts` to apply safe production fallbacks without `undefined` leaks.
    const resolvedSupabaseUrl = (
      env.VITE_SUPABASE_URL ||
      env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      ''
    ).trim();
    const resolvedSupabaseAnonKey = (
      env.VITE_SUPABASE_ANON_KEY ||
      env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      ''
    ).trim();
    const resolvedLiveProxyUrl = (
      env.VITE_LIVE_PROXY_URL ||
      env.LIVE_PROXY_URL ||
      process.env.VITE_LIVE_PROXY_URL ||
      process.env.LIVE_PROXY_URL ||
      ''
    ).trim();

    return {
      // Sets the base path for production to /MindFlow/ (Repo Name) and / for local dev
      base,
      server: {
        port: 3000,
        host: '0.0.0.0',
      },

      build: {
        chunkSizeWarningLimit: 1500,
        modulePreload: {
          resolveDependencies: (filename, deps, { hostType }) => {
            if (hostType === 'html') {
              // Prevent heavy document export, syntax highlighting, and markdown/KaTeX from being injected as initial HTML modulepreloads
              return deps.filter(
                (dep) =>
                  !dep.includes('vendor-export') &&
                  !dep.includes('vendor-syntax') &&
                  !dep.includes('vendor-markdown')
              );
            }
            return deps;
          }
        },
        rollupOptions: {
          output: {
            manualChunks: (id) => {
              if (
                id.includes('vite/preload-helper') ||
                id.includes('commonjsHelpers') ||
                id.includes('node_modules/@babel/runtime') ||
                id.includes('node_modules/tslib')
              ) {
                return 'vendor-react';
              }
              if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
              if (id.includes('node_modules/html2canvas')) return 'vendor-capture';
              if (
                id.includes('node_modules/jspdf') ||
                id.includes('node_modules/pptxgenjs') ||
                id.includes('node_modules/jszip') ||
                id.includes('node_modules/mammoth')
              ) {
                return 'vendor-export';
              }
              if (
                id.includes('node_modules/react-syntax-highlighter') ||
                id.includes('node_modules/refractor') ||
                id.includes('node_modules/prismjs') ||
                id.includes('node_modules/highlight.js') ||
                id.includes('node_modules/lowlight')
              ) {
                return 'vendor-syntax';
              }
              if (
                id.includes('node_modules/react-markdown') ||
                id.includes('node_modules/remark-gfm') ||
                id.includes('node_modules/remark-math') ||
                id.includes('node_modules/rehype-katex') ||
                id.includes('node_modules/katex')
              ) {
                return 'vendor-markdown';
              }
              if (id.includes('node_modules/framer-motion')) return 'vendor-framer';
              if (id.includes('node_modules/lucide-react') || id.includes('node_modules/react-icons') || id.includes('node_modules/@headlessui/react')) return 'vendor-ui';
              if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router-dom')) return 'vendor-react';
            }
          }
        }
      },
      plugins: [
        react(),
        VitePWA({
          registerType: 'prompt',
          includeAssets: ['mindflow-icon.svg', 'sitemap.xml', 'robots.txt', 'googlef2cc72f43f58845a.html'],
          manifest: {
            name: 'MindFlow Quiz',
            short_name: 'MindFlow',
            description: 'Master subjects with adaptive quizzes and detailed explanations.',
            theme_color: '#4f46e5', // Indigo-600
            background_color: '#f9fafb', // Gray-50
            display: 'standalone',
            scope: base,
            start_url: base,
            orientation: 'portrait',
            display_override: ['standalone', 'fullscreen', 'minimal-ui'],
            icons: [
              {
                src: 'mindflow-logo-192x192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any'
              },
              {
                src: 'mindflow-logo-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any'
              },
              {
                src: 'mindflow-logo-512x512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'maskable'
              },
              {
                src: 'mindflow-icon.svg',
                sizes: 'any',
                type: 'image/svg+xml',
                purpose: 'any'
              }
            ],
            share_target: {
              action: `${base}share-target`,
              method: 'POST',
              enctype: 'multipart/form-data',
              params: {
                title: 'title',
                text: 'text',
                url: 'url',
                files: [
                  {
                    name: 'media',
                    accept: [
                      'image/*',
                      'video/*',
                      'audio/*',
                      'application/pdf',
                      'application/msword',
                      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                      'text/plain',
                      '*/*'
                    ],
                  },
                ],
              },
            },
          },
          workbox: {
            maximumFileSizeToCacheInBytes: 15000000,
            importScripts: ['sw-custom.js'],
            globIgnores: [
              '**/vendor-export-*.js',
              '**/vendor-syntax-*.js',
              '**/AIChatPage-*.js',
              '**/AdminLayout-*.js',
              '**/AdminAnalyticsPage-*.js',
              '**/AdminContentStudio-*.js',
              '**/AdminEnrichmentControlCenter-*.js',
              '**/AdminFinancialsPage-*.js',
              '**/AdminQuestionsPage-*.js',
              '**/AdminReportsQueue-*.js',
              '**/AdminTestBuilderPage-*.js',
              '**/AdminTestSeriesDashboard-*.js',
              '**/AdminUsersPage-*.js',
              '**/AdminVocabPage-*.js',
              '**/AppConfigHub-*.js',
              '**/QuestionPreviewDrawer-*.js',
              '**/QuestionInspectorDrawer-*.js',
              '**/UniversalContentImporter-*.js',
              '**/QuestionBuilder-*.js',
              '**/TextExporter-*.js',
              '**/QuizPdfPptGenerator-*.js',
              '**/BilingualPdfMaker-*.js',
              '**/pdfGenerator-*.js',
              '**/FlashcardMaker-*.js',
              '**/Ascii*.js',
              '**/KaTeX_*.ttf',
              '**/KaTeX_*.woff',
            ],
            runtimeCaching: [
              {
                urlPattern: /\/assets\/.*\.(?:js|css|woff2)$/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'mf-runtime-assets-v1',
                  expiration: {
                    maxEntries: 150,
                    maxAgeSeconds: 60 * 60 * 24 * 30,
                  },
                },
              },
              {
                urlPattern: /^https:\/\/res\.cloudinary\.com\/.*/i,
                handler: 'CacheFirst',
                options: {
                  cacheName: 'mf-question-diagrams-v1',
                  expiration: {
                    maxEntries: 150,
                    maxAgeSeconds: 60 * 60 * 24 * 14,
                    purgeOnQuotaError: true,
                  },
                  cacheableResponse: {
                    statuses: [0, 200],
                  },
                },
              },
            ],
          }
        })
      ],
      define: {
        // Expose environment variables to the client-side code as concrete strings (never `undefined`)
        // so `src/config/environment.ts` resolves GH Pages, Capacitor APK, and local builds uniformly.
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(resolvedSupabaseUrl),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(resolvedSupabaseAnonKey),
        'import.meta.env.VITE_LIVE_PROXY_URL': JSON.stringify(resolvedLiveProxyUrl),
        'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.npm_package_version || ''),
        'process.env.SUPABASE_URL': JSON.stringify(resolvedSupabaseUrl),
        'process.env.SUPABASE_ANON_KEY': JSON.stringify(resolvedSupabaseAnonKey),
        'process.env.LIVE_PROXY_URL': JSON.stringify(resolvedLiveProxyUrl),
        'process.env.VITE_VAPID_PUBLIC_KEY': JSON.stringify(env.VITE_VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '')
      },
      resolve: {
        alias: {
          '@': path.resolve('./src'), // Maps '@' to the src directory for cleaner imports
        }
      }
    };
});
