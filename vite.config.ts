import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5921, strictPort: false },
  preview: { port: 5922 },
  build: { target: 'es2022', sourcemap: true },
});
