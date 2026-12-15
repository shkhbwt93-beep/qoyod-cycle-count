// Third design (standalone mock data). Run: npx vite --config v3/vite.config.js --port 5200
import react from '@vitejs/plugin-react';
import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root,
  plugins: [react()],
  css: { postcss: { plugins: [tailwindcss({ content: [`${root}*.{html,jsx}`] }), autoprefixer()] } },
});
