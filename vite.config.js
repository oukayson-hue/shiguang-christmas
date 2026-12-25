import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { handlePhotoApi } from './server/photoApi.js';

function photoSyncAndMediapipePlugin() {
  const wasmDir = path.resolve('node_modules/@mediapipe/tasks-vision/wasm');
  const cacheModel = path.resolve('.cache/mediapipe/hand_landmarker.task');

  return {
    name: 'photo-sync-and-mediapipe',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/photos')) {
          handlePhotoApi(req, res).catch((err) => {
            console.error('Dev photo API error:', err);
            if (!res.headersSent) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: 'Internal API error' }));
            }
          });
          return;
        }

        if (req.url === '/mediapipe/hand_landmarker.task' && fs.existsSync(cacheModel)) {
          res.setHeader('Content-Type', 'application/octet-stream');
          fs.createReadStream(cacheModel).pipe(res);
          return;
        }

        if (req.url?.startsWith('/mediapipe/wasm/')) {
          const filename = path.basename(req.url.split('?')[0]);
          const target = path.join(wasmDir, filename);
          if (fs.existsSync(target)) {
            res.setHeader(
              'Content-Type',
              filename.endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8'
            );
            fs.createReadStream(target).pipe(res);
            return;
          }
        }

        next();
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [photoSyncAndMediapipePlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    open: false,
  },
});
