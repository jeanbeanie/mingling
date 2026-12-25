import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { APP_VERSION } from './version.js';

const config = loadConfig();
const server = createApp({ webOrigin: config.webOrigin }).listen(config.port, () => {
  console.log(`MingLing API v${APP_VERSION} listening on port ${config.port}`);
});

// Railway sends SIGTERM on deploy, stop taking new connections and let requests finish.
function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
