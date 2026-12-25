import { defineConfig } from 'vite';
import { handlePhotoApi } from './server/photoApi.js';

function photoSyncApiPlugin() {
  return {
    name: 'photo-sync-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/photos')) {
          next();
          return;
        }
        handlePhotoApi(req, res).catch((err) => {
          console.error('Dev photo API error:', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: 'Internal API error' }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [photoSyncApiPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    open: false,
  },
});
