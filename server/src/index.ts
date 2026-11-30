import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { config, features } from './config.js';
import { migrate, waitForDb } from './db.js';
import { seed } from './seed.js';
import { publicRouter } from './routes/public.js';
import { adminRouter } from './routes/admin.js';
import { HttpError } from './routes/util.js';

const app = express();
app.set('trust proxy', 1);
// Map tile providers require a Referer, so do not use helmet’s default no-referrer policy.
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }));
app.use(compression());
app.use(express.json({ limit: '25mb' }));

app.use('/api/admin', adminRouter);
app.use('/api', publicRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built PWA
const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = config.staticDir || [path.resolve(here, '../../client/dist'), path.resolve(here, '../public')].find((p) => fs.existsSync(p));
if (staticDir && fs.existsSync(staticDir)) {
  app.use(express.static(staticDir, { index: false, maxAge: '1h', setHeaders: (res, p) => p.endsWith('sw.js') && res.setHeader('Cache-Control', 'no-cache') }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(staticDir, 'index.html')));
} else {
  app.get('/', (_req, res) => res.send('Swachh Sanatan API is running. Build the client (npm run build) to serve the app.'));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) return void res.status(400).json({ error: 'Invalid request', details: err.issues.slice(0, 5) });
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, code: err.code });
  const status = (err as { status?: number })?.status;
  if (status && status >= 400 && status < 500) return void res.status(status).json({ error: (err as Error).message });
  console.error('[error]', err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

async function main() {
  app.listen(config.port, () => {
    const f = features();
    console.log(`Swachh Sanatan listening on :${config.port}`);
    console.log(`  Wispr Flow STT: ${f.wispr ? 'on' : 'key not set (demo mode)'} · OpenAI: ${f.openai ? 'on' : 'key not set (demo mode)'}`);
    if (config.adminPassword === 'admin123') console.log('  Admin console password is the demo default (admin123). Set ADMIN_PASSWORD in production.');
  });
  await waitForDb();
  await migrate();
  await seed();
  console.log('[db] ready');
}

main().catch((e) => {
  console.error('Startup failed:', e);
  process.exit(1);
});
