import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { z } from 'zod';

// Routes throw this when they know the status and code to answer with
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: 'Not found' } });
};

export function parseWith<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new ApiError(
      400,
      'validation_failed',
      'Some fields are not valid',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

// Body parser errors carry a status and a type, so read them with checks instead of casts
function httpStatusOf(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  if ('status' in err && typeof err.status === 'number') return err.status;
  if ('statusCode' in err && typeof err.statusCode === 'number') return err.statusCode;
  return undefined;
}

function errorTypeOf(err: unknown): unknown {
  if (typeof err !== 'object' || err === null || !('type' in err)) return undefined;
  return err.type;
}

// Errors always look like { error: { code, message } } and never leak the cause to the client
// Client mistakes are not logged, only 5xx gets a log line
export const onError: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (err instanceof ApiError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined && { details: err.details }),
      },
    });
    return;
  }

  const status = httpStatusOf(err);
  if (status !== undefined && status >= 400 && status <= 499) {
    const type = errorTypeOf(err);
    if (type === 'entity.parse.failed') {
      res.status(400).json({
        error: { code: 'invalid_json', message: 'The request body is not valid JSON' },
      });
    } else if (type === 'entity.too.large') {
      res.status(413).json({
        error: { code: 'payload_too_large', message: 'The request body is too large' },
      });
    } else if (type === 'encoding.unsupported' || type === 'charset.unsupported') {
      res.status(415).json({
        error: { code: 'unsupported_media_type', message: 'Send the body as UTF-8 JSON' },
      });
    } else {
      res.status(status).json({
        error: { code: 'bad_request', message: 'The request could not be read' },
      });
    }
    return;
  }

  console.error(err);
  res.status(500).json({ error: { code: 'internal', message: 'Something went wrong' } });
};
