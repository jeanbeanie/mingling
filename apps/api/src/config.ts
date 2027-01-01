import { z } from 'zod';

const DEFAULT_WEB_ORIGIN = 'http://localhost:5173';

// A bare domain only, so no scheme, leading dot or port
const COOKIE_DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

const envSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    NODE_ENV: z.string().optional(),
    WEB_ORIGIN: z.string().optional(),
    DATABASE_URL: z.string().optional(),
    COOKIE_DOMAIN: z.string().optional(),
  })
  .transform((env, ctx) => {
    // A blank DATABASE_URL counts as unset
    const databaseUrl = env.DATABASE_URL?.trim() ? env.DATABASE_URL : undefined;
    if (databaseUrl === undefined) {
      ctx.addIssue({ code: 'custom', path: ['DATABASE_URL'], message: 'DATABASE_URL is required' });
      return z.NEVER;
    }

    // A blank COOKIE_DOMAIN counts as unset, the cookie then stays on the API host
    const cookieDomain = env.COOKIE_DOMAIN?.trim() ? env.COOKIE_DOMAIN : undefined;
    if (cookieDomain !== undefined && !COOKIE_DOMAIN_PATTERN.test(cookieDomain)) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_DOMAIN'],
        message: 'COOKIE_DOMAIN must be a bare domain such as mingling.social',
      });
      return z.NEVER;
    }

    // A blank WEB_ORIGIN counts as unset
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
      return {
        port: env.PORT,
        webOrigin: DEFAULT_WEB_ORIGIN,
        databaseUrl,
        cookieDomain,
      };
    }
    if (!isBareOrigin(webOrigin)) {
      ctx.addIssue({
        code: 'custom',
        path: ['WEB_ORIGIN'],
        message: 'WEB_ORIGIN must be a bare origin such as https://app.mingling.social',
      });
      return z.NEVER;
    }
    return { port: env.PORT, webOrigin, databaseUrl, cookieDomain };
  });

export interface Config {
  port: number;
  webOrigin: string;
  databaseUrl: string;
  cookieDomain: string | undefined;
}

// Only the scheme, host and port. No path, query, trailing slash or credentials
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
