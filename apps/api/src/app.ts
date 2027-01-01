import express from 'express';
import cors from 'cors';
import { API_PREFIX } from '@mingling/shared';
import { notFound, onError } from './errors.js';
import { healthRouter } from './health/routes.js';

export function createApp(options: { webOrigin: string }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [options.webOrigin] }));
  app.use(express.json());

  // Every route is mounted under the versioned prefix
  const v1 = express.Router();
  v1.use(healthRouter);
  app.use(API_PREFIX, v1);

  app.use(notFound);
  app.use(onError);
  return app;
}
