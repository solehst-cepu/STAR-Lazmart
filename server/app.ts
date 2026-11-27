import cookieParser from 'cookie-parser';
import express, { Request, Response } from 'express';
import { generateRequestId } from './auth/crypto';
import { csrfProtection } from './auth/middleware';
import { apiRouter } from './routes/api';
import { authRouter } from './routes/auth';
import { financeAdminRouter } from './routes/financeAdmin';
import { runWithGoogleOAuthContext } from './sheets/googleClient';

export function createStarApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  // Attach opaque request ID for troubleshooting without exposing secrets
  app.use((_req, res, next) => {
    res.setHeader('X-STAR-Request-Id', generateRequestId());
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'STAR Lazuardi API', timestamp: new Date().toISOString() });
  });

  // Bind optional Google Workspace OAuth Bearer token per request (never persisted on disk)
  app.use('/api', (req, _res, next) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const oauthToken = match ? match[1].trim() : undefined;
    runWithGoogleOAuthContext({ oauthToken }, next);
  });

  app.use('/api', csrfProtection);
  app.use('/api/auth', authRouter);
  app.use('/api', apiRouter);
  app.use('/api', financeAdminRouter);

  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: `Endpoint API tidak ditemukan: ${req.method} ${req.originalUrl || req.url}`,
    });
  });

  // Final JSON error handler so API errors never leak raw HTML 500
  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server.';
    if (!res.headersSent) {
      res.status(500).json({ error: message });
    }
  });

  return app;
}
