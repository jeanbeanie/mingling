import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createDb, createPool } from './db/client.js';
import { APP_VERSION } from './version.js';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const db = createDb(pool);
const server = createApp({ config, db }).listen(config.port, () => {
  console.log(`MingLing API v${APP_VERSION} listening on port ${config.port}`);
});

// Railway sends SIGTERM on deploy, stop taking new connections and let requests finish
function shutdown() {
  server.close(() => {
    // Destroying the db ends the pool too
    void db.destroy().finally(() => process.exit(0));
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
