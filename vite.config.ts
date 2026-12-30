import { defineConfig } from 'vitest/config';
import { fetchJsonLd } from './supabase/functions/import-recipe/index';

export default defineConfig({
  base: './',
  server: { port: 5180, strictPort: true },
  plugins: [
    {
      // Lokalt läge: samma länkimport som Supabase-funktionen, men körd av utvecklingsservern
      name: 'local-import',
      configureServer(server) {
        server.middlewares.use('/api/import', (req, res) => {
          const send = (status: number, body: unknown) => {
            res.writeHead(status, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(body));
          };
          if (req.method !== 'POST' || !req.headers['content-type']?.startsWith('application/json')) {
            send(405, { error: 'Fel anrop.' });
            return;
          }
          let raw = '';
          req.on('data', (c) => { raw += c; });
          req.on('end', async () => {
            try {
              send(200, await fetchJsonLd(JSON.parse(raw).url));
            } catch (e) {
              send(400, { error: e instanceof Error ? e.message : String(e) });
            }
          });
        });
      },
    },
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
