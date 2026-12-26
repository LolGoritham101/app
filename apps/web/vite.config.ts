import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  envDir: resolve(process.cwd(), '../..'),
  plugins: [react(), tailwindcss()],
  server: { port: 5173, strictPort: true },
});
