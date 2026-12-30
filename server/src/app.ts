import { randomUUID } from 'crypto';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { apiDocs, env } from './config/env';
import { logger } from './config/logger';
import { openApiDocument } from './config/openapi';
import { apiLimiter, errorHandler, notFoundHandler } from './middleware';
import { registerResources } from './resources/registry';
import { apiRouter } from './routes';

export const corsOrigins = (env.CORS_ORIGINS ?? env.APP_URL).split(',').map((o) => o.trim()).filter(Boolean);

export function createApp() {
  registerResources();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  // Flat query strings only: "?a[$ne]=1" stays a harmless literal key.
  app.set('query parser', 'simple');

  if (apiDocs) {
    const docs = openApiDocument();
    app.get('/api/docs.json', (_req, res) => { res.json(docs); });
    app.use('/api/docs', helmet({ contentSecurityPolicy: { directives: { 'script-src': ["'self'", "'unsafe-inline'"] } } }), swaggerUi.serve, swaggerUi.setup(docs));
  }

  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true, exposedHeaders: ['Content-Disposition'] }));
  app.use(pinoHttp({
    logger,
    // nginx passes its own id, so one request can be followed through both logs.
    genReqId: (req, res) => {
      const given = req.headers['x-request-id'];
      const id = typeof given === 'string' && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    customProps: (req) => ({ userId: (req as express.Request).actor?.userId }),
    autoLogging: { ignore: (req) => (req.url ?? '').startsWith('/api/v1/health') },
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },
  }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  // Answers depend on who asks, so a CDN in front of the API must never keep them.
  app.use('/api/v1', (_req, res, next) => { res.setHeader('Cache-Control', 'private, no-cache'); next(); });
  app.use('/api/v1', apiLimiter, apiRouter());
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
