import path from 'path';
import { defineConfig } from 'vitest/config';

// Unit tests of pure modules; the app's Svelte and checker plugins are not needed.
export default defineConfig({
  resolve: {
    alias: [{ find: '~', replacement: path.resolve(__dirname, './src') }],
  },
  test: {
    dir: 'tests',
  },
});
