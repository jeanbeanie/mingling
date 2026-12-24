import { z } from 'zod';

/** Every API route is mounted under this prefix. The `v1` changes only on a breaking contract change. */
export const API_PREFIX = '/api/v1';

/** Response of `GET /api/v1/health`. `version` is the app version from the root package.json. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  version: z.string().min(1),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
