import { defineConfig } from 'vitest/config';

// Pick up the repo-root .env for local runs. CI sets DATABASE_URL directly.
try {
  process.loadEnvFile(new URL('../../.env', import.meta.url));
} catch (error) {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  if (code !== 'ENOENT') throw error;
}

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // Database tests each create and drop their own database, keep files from racing each other.
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
