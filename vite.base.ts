import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { UserConfig } from 'vite';

export const baseViteConfig: UserConfig = {
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 8120,
    strictPort: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 8121,
    strictPort: true,
  },
};
