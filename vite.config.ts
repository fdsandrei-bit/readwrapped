import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// base './' deixa o build funcionar em qualquer subcaminho (ex.: GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/test/**/*.test.ts'],
  },
});
