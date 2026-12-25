import { z } from 'zod';

const DEFAULT_WEB_ORIGIN = 'http://localhost:5173';

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    NODE_ENV: z.string().optional(),
    WEB_ORIGIN: z.string().optional(),
  })
  .transform((env, ctx) => {
    // A blank WEB_ORIGIN counts as unset.
    const webOrigin = env.WEB_ORIGIN?.trim() ? env.WEB_ORIGIN : undefined;
    if (webOrigin === undefined) {
      if (env.NODE_ENV === 'production') {
        ctx.addIssue({
          code: 'custom',
          path: ['WEB_ORIGIN'],
          message: 'WEB_ORIGIN is required in production',
        });
        return z.NEVER;
      }
      return { port: env.PORT, webOrigin: DEFAULT_WEB_ORIGIN };
    }
    if (!isBareOrigin(webOrigin)) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_ORIGIN'],
        message: 'WEB_ORIGIN must be a bare origin such as https://app.mingling.social',
      });
      return z.NEVER;
    }
    return { port: env.PORT, webOrigin };
  });

export interface Config {
  port: number;
  webOrigin: string;
}

// Only the scheme, host and port. No path, query, trailing slash or credentials.
function isBareOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
}

/** Reads and validates the environment once at startup. Throws a readable error if it is wrong. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
    throw new Error(`Invalid environment: ${problems}`);
  }
  return parsed.data;
}
