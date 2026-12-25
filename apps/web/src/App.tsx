import { API_BASE_URL } from './config';
import { HealthBadge } from './components/HealthBadge';
import { Footer } from './components/Footer';
import { useApiHealth } from './health/useApiHealth';

export function App({ apiBaseUrl = API_BASE_URL }: { apiBaseUrl?: string }) {
  const state = useApiHealth(apiBaseUrl);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <main className="flex flex-col items-center gap-4 text-center">
        <h1 className="text-4xl font-semibold">MingLing</h1>
        <p className="text-muted-foreground">Casual, free pop up moments close to you.</p>
        <HealthBadge state={state} />
      </main>
      <Footer />
    </div>
  );
}
