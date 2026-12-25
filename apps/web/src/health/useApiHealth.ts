import { useEffect, useState } from 'react';
import { healthResponseSchema } from '@mingling/shared';
import { healthUrl } from '../config';

export type ApiHealth = 'loading' | 'healthy' | 'unreachable';

const TIMEOUT_MS = 5000;

export function useApiHealth(apiBaseUrl: string): ApiHealth {
  const [state, setState] = useState<ApiHealth>('loading');

  useEffect(() => {
    // Set false by cleanup only, so a timeout abort still reports unreachable
    let active = true;
    const controller = new AbortController();
    // A dead API must not leave the badge on "Checking" forever
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    fetch(healthUrl(apiBaseUrl), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return 'unreachable' as const;
        const parsed = healthResponseSchema.safeParse(await res.json());
        return parsed.success ? ('healthy' as const) : ('unreachable' as const);
      })
      .catch(() => 'unreachable' as const)
      .then((next) => {
        if (active) setState(next);
      })
      .finally(() => clearTimeout(timer));

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiBaseUrl]);

  return state;
}
