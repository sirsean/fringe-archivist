import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  root: path.resolve('reviewer'),
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:4310',
      '/attachments': 'http://127.0.0.1:4310'
    }
  },
  preview: {
    port: 4173
  },
  build: {
    outDir: path.resolve('reviewer/dist'),
    emptyOutDir: true
  }
});
