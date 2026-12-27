import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import {defineConfig} from 'vite';

function writeCompressedSidecars(dirPath: string, exts: Set<string>): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, {withFileTypes: true})) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      writeCompressedSidecars(fullPath, exts);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!exts.has(ext)) continue;

    const raw = fs.readFileSync(fullPath);
    if (raw.byteLength < 1024) continue;

    const gz = zlib.gzipSync(raw, {level: 9});
    if (gz.byteLength < raw.byteLength) {
      fs.writeFileSync(`${fullPath}.gz`, gz);
    }

    const br = zlib.brotliCompressSync(raw, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.byteLength,
      },
    });
    if (br.byteLength < raw.byteLength) {
      fs.writeFileSync(`${fullPath}.br`, br);
    }
  }
}

export default defineConfig(() => {
  const rootDir = import.meta.dirname;

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/, emits static dist/sitemap.xml fallback,
      // and pre-compresses JS/CSS/GLB/XML artifacts to .br and .gz sidecars.
      {
        name: 'copy-unbundled-src-assets-and-sitemap',
        apply: 'build',
        async closeBundle(error?: Error): Promise<void> {
          if (error) {
            return;
          }
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          if (fs.existsSync(distDir)) {
            try {
              const [{getPublicCmsForSeo}, {writeStaticSitemapFile}] = await Promise.all([
                import('./src/server/seo.ts'),
                import('./src/server/sitemap.ts'),
              ]);
              const origin =
                process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
                  ? process.env.APP_URL
                  : process.env.SITE_URL || 'https://amanistudios.live';
              const {settings, services} = await getPublicCmsForSeo();
              await writeStaticSitemapFile({
                outputPath: 'dist/sitemap.xml',
                origin,
                services,
                settings,
              });
            } catch {
              // Ignore static sitemap fallback write failure during offline builds
            }

            try {
              const indexHtmlPath = path.join(distDir, 'index.html');
              if (fs.existsSync(indexHtmlPath)) {
                let html = fs.readFileSync(indexHtmlPath, 'utf-8');
                html = html.replace(
                  /<link\s+rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*\/?>/gi,
                  (fullMatch, cssHref: string) => {
                    const cssPath = path.join(distDir, cssHref.replace(/^\/+/, ''));
                    if (!fs.existsSync(cssPath)) return fullMatch;
                    const cssRaw = fs.readFileSync(cssPath, 'utf-8');
                    // Inline only reasonably sized stylesheets without relative url() paths
                    if (cssRaw.length > 150_000 || /url\(/i.test(cssRaw)) return fullMatch;
                    const safeCss = cssRaw.replace(/<\/style/gi, '<\\/style');
                    return `<style data-inlined-css="${cssHref}">${safeCss}</style>`;
                  }
                );
                fs.writeFileSync(indexHtmlPath, html, 'utf-8');
              }
            } catch {
              // Keep external stylesheet link if inlining fails
            }

            try {
              writeCompressedSidecars(
                path.join(distDir, 'assets'),
                new Set(['.js', '.css', '.json'])
              );
              writeCompressedSidecars(
                path.join(distDir, 'models'),
                new Set(['.glb', '.gltf'])
              );
              const sitemapFile = path.join(distDir, 'sitemap.xml');
              if (fs.existsSync(sitemapFile)) {
                const raw = fs.readFileSync(sitemapFile);
                fs.writeFileSync(`${sitemapFile}.gz`, zlib.gzipSync(raw, {level: 9}));
                fs.writeFileSync(
                  `${sitemapFile}.br`,
                  zlib.brotliCompressSync(raw, {
                    params: {[zlib.constants.BROTLI_PARAM_QUALITY]: 11},
                  })
                );
              }
            } catch {
              // Non-blocking precompression fallback
            }
          }
        },
      },
    ],
    build: {
      cssCodeSplit: true,
      chunkSizeWarningLimit: 600,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react-dom/') || id.includes('/react/') || id.includes('/react-router')) {
              return 'vendor-react';
            }
            if (id.includes('/@firebase/firestore') || id.includes('/firebase/firestore')) {
              return 'vendor-firebase-db';
            }
            if (id.includes('/@firebase/auth') || id.includes('/firebase/auth')) {
              return 'vendor-firebase-auth';
            }
            if (id.includes('/@firebase/storage') || id.includes('/firebase/storage')) {
              return 'vendor-firebase-storage';
            }
            if (id.includes('/firebase/') || id.includes('/@firebase/')) {
              return 'vendor-firebase-core';
            }
            if (id.includes('/motion/') || id.includes('/framer-motion/')) {
              return 'vendor-motion';
            }
            if (id.includes('/lucide-react/')) {
              return 'vendor-icons';
            }
            if (id.includes('/three/') || id.includes('/@react-three/')) {
              return 'vendor-three';
            }
            return undefined;
          },
        },
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'three',
        'three/examples/jsm/environments/RoomEnvironment.js',
        '@react-three/fiber',
        '@react-three/drei',
        'gsap',
        'gsap/ScrollTrigger',
      ],
    },
    resolve: {
      alias: {
        '@': rootDir,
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
