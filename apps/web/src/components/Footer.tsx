import { APP_VERSION } from '../version';

export function Footer() {
  return <footer className="text-sm text-muted-foreground">v{APP_VERSION}</footer>;
}
