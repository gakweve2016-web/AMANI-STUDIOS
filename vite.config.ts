import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const rootDir = import.meta.dirname;

  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds, and emits a static dist/sitemap.xml fallback.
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
          }
        },
      },
    ],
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
