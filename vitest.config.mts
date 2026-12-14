import { defineConfig } from 'vitest/config';

// Unit tests for pure logic in lib/. They run in Node; nothing here needs a DOM.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts'],
  },
});
