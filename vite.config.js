import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';

/**
 * A dev-only endpoint that accepts a PNG and writes it to disk.
 *
 * The web renders the same frame the .blend is rendered from, and the two are
 * compared pixel by pixel.  Getting the browser's frame out of the browser is
 * the awkward part: a screenshot round-trip through a temp file is a race, and
 * the file can be cleaned up before it is copied.  Letting the page post its
 * own canvas removes the race entirely — one request, one file, no race.
 *
 * POST /__snap?name=web_shot.png   (body: the PNG bytes)
 */
function snapshotEndpoint() {
  return {
    name: 'snap-endpoint',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__snap', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('POST only');
          return;
        }
        const name = (new URL(req.url, 'http://x').searchParams.get('name') || 'web_shot.png');
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          const dir = path.resolve(process.cwd(), 'blender');
          fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, path.basename(name));
          fs.writeFileSync(file, Buffer.concat(chunks));
          console.log('[snap] wrote', file);
          res.setHeader('content-type', 'text/plain');
          res.end('ok');
        });
      });
    },
  };
}

export default defineConfig({
  // relative base so the build works from any deploy path
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: { three: ['three'] },
      },
    },
  },
  plugins: [snapshotEndpoint()],
  server: { host: '127.0.0.1' },
});
