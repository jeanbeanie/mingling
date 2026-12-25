import { API_PREFIX } from '@mingling/shared';

// `||` on purpose: a blank variable counts as unset
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

export function healthUrl(base: string): string {
  return `${base.replace(/\/+$/, '')}${API_PREFIX}/health`;
}
