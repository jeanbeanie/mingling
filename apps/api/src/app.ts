import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import cors from 'cors';
import { API_PREFIX } from '@mingling/shared';
import { healthRouter } from './health/routes.js';

const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Not found' } });
};

// Errors always look like { error: { code, message } }, and never leak the cause to the client.
const onError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong' } });
};

export function createApp(options: { webOrigin: string }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [options.webOrigin] }));
  app.use(express.json());

  // Every route is mounted under the versioned prefix.
  const v1 = express.Router();
  v1.use(healthRouter);
  app.use(API_PREFIX, v1);

  app.use(notFound);
  app.use(onError);
  return app;
}
