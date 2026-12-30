import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import { fetchJsonLd } from './supabase/functions/import-recipe/index';

const version = {
  commit: (process.env.GITHUB_SHA ?? execSync('git rev-parse HEAD').toString()).trim().slice(0, 7),
  time: new Date().toISOString(),
};

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  server: { port: 5180, strictPort: true },
  plugins: [
    {
      // Appen jämför sig med den här filen för att se om det finns en nyare version
      name: 'version',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify(version) });
      },
    },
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
