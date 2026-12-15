import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// Zebra devices often run an older Android System WebView.
export default defineConfig({ plugins: [react()], build: { target: 'chrome84', cssTarget: 'chrome84' } });
