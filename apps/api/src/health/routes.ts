import { Router } from 'express';
import type { HealthResponse } from '@mingling/shared';
import { APP_VERSION } from '../version.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  const body: HealthResponse = { status: 'ok', version: APP_VERSION };
  res.status(200).json(body);
});
