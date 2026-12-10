import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'));
const APP_VERSION = pkg.version;
const APP_BUILD_ID = new Date().toISOString().replace(/[:.]/g, '-');

// Emite dist/version.json con la versión y un buildId único por build,
// y estampa dist/sw.js para que el navegador detecte siempre un Service Worker distinto.
function versionJsonPlugin() {
    return {
        name: 'version-json',
        apply: 'build',
        closeBundle() {
            const payload = {
                version: pkg.version,
                buildId: APP_BUILD_ID
            };
            const distDir = resolve(__dirname, 'dist');
            mkdirSync(distDir, { recursive: true });
            writeFileSync(
                resolve(distDir, 'version.json'),
                JSON.stringify(payload, null, 2)
            );
            console.log(`[version-json] dist/version.json -> v${payload.version} (${payload.buildId})`);

            const swPath = resolve(distDir, 'sw.js');
            if (existsSync(swPath)) {
                let swContent = readFileSync(swPath, 'utf8');
                swContent = swContent
                    .split('__SW_BUILD_ID__').join(APP_BUILD_ID)
                    .split('__SW_APP_VERSION__').join(pkg.version);
                const buildBanner = `/* build: v${pkg.version} (${APP_BUILD_ID}) */\n`;
                if (!swContent.startsWith('/* build:')) {
                    swContent = `${buildBanner}${swContent}`;
                }
                writeFileSync(swPath, swContent, 'utf8');
                console.log(`[version-json] dist/sw.js -> stamped v${pkg.version} (${APP_BUILD_ID})`);
            }
        }
    };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), versionJsonPlugin()],
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_BUILD_ID__: JSON.stringify(APP_BUILD_ID)
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      'react': resolve(__dirname, 'node_modules/react'),
      'react-dom': resolve(__dirname, 'node_modules/react-dom')
    }
  },
  optimizeDeps: {
    include: [
      'react',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'react-dom',
      'react-dom/client',
      'react-router-dom',
      'lucide-react',
      '@iconify/react',
      'axios',
      'socket.io-client',
      'xlsx',
      'jspdf',
      'jspdf-autotable',
      'html2canvas',
      'konva',
      'react-konva',
      'uuid'
    ]
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          if (id.includes('vite/preload-helper') || id.includes('preload-helper')) {
            return 'vendor-react';
          }
          if (id.includes('node_modules')) {
            if (id.includes('lucide-react')) {
              return 'vendor-ui';
            }
            if (id.includes('@iconify')) {
              return 'vendor-icons';
            }
            if (id.includes('socket.io-client') || id.includes('engine.io-client')) {
              return 'vendor-realtime';
            }
            if (id.includes('axios')) {
              return 'vendor-http';
            }
            if (id.includes('jspdf')) {
              return 'vendor-pdf';
            }
            if (id.includes('konva') || id.includes('react-konva')) {
              return 'vendor-canvas';
            }
            if (id.includes('xlsx')) {
              return 'vendor-xlsx';
            }
            if (
              id.includes('/react/') || 
              id.includes('\\react\\') || 
              id.includes('/react-dom/') || 
              id.includes('\\react-dom\\') || 
              id.includes('/react-router/') || 
              id.includes('\\react-router\\') || 
              id.includes('/react-router-dom/') || 
              id.includes('\\react-router-dom\\') ||
              id.includes('/scheduler/') ||
              id.includes('\\scheduler\\')
            ) {
              return 'vendor-react';
            }
          }
          if (id.includes('config/bundledIcons')) {
            return 'vendor-icons';
          }
        }
      }
    }
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true
      },
      '/socket.io': {
        target: 'http://localhost:5001',
        ws: true
      }
    }
  }
})
