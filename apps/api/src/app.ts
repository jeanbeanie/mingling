import express from 'express';
import cors from 'cors';
import type { Kysely } from 'kysely';
import { API_PREFIX } from '@mingling/shared';
import type { Config } from './config.js';
import type { Database } from './db/client.js';
import { notFound, onError } from './errors.js';
import { healthRouter } from './health/routes.js';

export interface AppDeps {
  config: Config;
  db: Kysely<Database>;
}

export function createApp(deps: AppDeps) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: [deps.config.webOrigin] }));
  app.use(express.json());

  // Every route is mounted under the versioned prefix
  const v1 = express.Router();
  v1.use(healthRouter);
  app.use(API_PREFIX, v1);

  app.use(notFound);
  app.use(onError);
  return app;
}
