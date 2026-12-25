import type { ApiHealth } from '../health/useApiHealth';
import { Badge } from './ui/badge';

const LABELS: Record<ApiHealth, string> = {
  loading: 'Checking the API',
  healthy: 'API is healthy',
  unreachable: 'API is unreachable',
};

export function HealthBadge({ state }: { state: ApiHealth }) {
  return (
    <span role="status">
      {state === 'healthy' ? (
        <Badge className="border-transparent bg-green-700 text-white">{LABELS[state]}</Badge>
      ) : state === 'unreachable' ? (
        <Badge className="border-transparent bg-red-700 text-white">{LABELS[state]}</Badge>
      ) : (
        <Badge variant="secondary">{LABELS[state]}</Badge>
      )}
    </span>
  );
}
