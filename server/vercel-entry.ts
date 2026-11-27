import type { IncomingMessage, ServerResponse } from 'http';
import { createStarApp } from './app';

const app = createStarApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || '/';
  const qIndex = rawUrl.indexOf('?');

  if (qIndex !== -1) {
    const pathname = rawUrl.slice(0, qIndex);
    const params = new URLSearchParams(rawUrl.slice(qIndex + 1));
    const rewrittenPath = params.get('__path');

    if (rewrittenPath !== null) {
      params.delete('__path');
      const remainingQs = params.toString();
      const cleanSubpath = rewrittenPath.replace(/^\/+/, '');
      req.url = `/api/${cleanSubpath}${remainingQs ? `?${remainingQs}` : ''}`;
    } else if (
      pathname === '/api/index' ||
      pathname === '/api/index.js' ||
      pathname === '/api/index.mjs'
    ) {
      req.url = `/api${rawUrl.slice(qIndex)}`;
    }
  } else if (
    rawUrl === '/api/index' ||
    rawUrl === '/api/index.js' ||
    rawUrl === '/api/index.mjs'
  ) {
    req.url = '/api';
  }

  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
