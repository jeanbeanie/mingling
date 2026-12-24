import { defineConfig } from 'tsup';

// Two entry points: the server, and the migration runner used as Railway's pre-deploy command.
// The shared workspace package is TypeScript source, so it is bundled in. Everything else stays
// external and comes from node_modules.
export default defineConfig({
  entry: ['src/server.ts', 'src/db/migrate-cli.ts'],
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: ['@mingling/shared'],
});
