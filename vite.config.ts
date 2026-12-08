import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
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
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': ROOT_DIR,
      },
    },
    build: {
      outDir: 'dist',
      chunkSizeWarningLimit: 500,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)/,
                priority: 30,
              },
              {
                name: 'vendor-firebase',
                test: /node_modules[\\/](firebase|@firebase)/,
                priority: 25,
                maxSize: 450000,
              },
              {
                name: 'vendor-charts',
                test: /node_modules[\\/](recharts|d3-|victory-vendor)/,
                priority: 20,
              },
              {
                name: 'vendor-html2canvas',
                test: /node_modules[\\/]html2canvas/,
                priority: 18,
              },
              {
                name: 'vendor-canvg',
                test: /node_modules[\\/](canvg|dompurify|rgbcolor|stackblur-canvas|svg-pathdata)/,
                priority: 17,
              },
              {
                name: 'vendor-pdf',
                test: /node_modules[\\/](jspdf|jspdf-autotable|fflate|fast-png)/,
                priority: 15,
                maxSize: 450000,
              },
              {
                name: 'vendor-xlsx',
                test: /node_modules[\\/](xlsx|cfb)/,
                priority: 15,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react/,
                priority: 10,
              },
              {
                name: 'vendor-common',
                test: /node_modules/,
                priority: 1,
                maxSize: 450000,
              },
            ],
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
