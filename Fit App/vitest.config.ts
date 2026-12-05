import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/unit/**/*.test.ts', 'tests/component/**/*.test.tsx'],
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/storage/**', 'src/app/**'],
      exclude: ['src/app/UpdatePrompt.tsx', 'src/main.tsx'],
      thresholds: {
        'src/domain/**': { lines: 90, branches: 85 },
        'src/storage/**': { lines: 90, branches: 80 },
      },
    },
  },
});
