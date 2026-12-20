import { defineConfig } from 'vite';

export default defineConfig({
  server: { host: true, port: 5180 },
  preview: { port: 5187 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
