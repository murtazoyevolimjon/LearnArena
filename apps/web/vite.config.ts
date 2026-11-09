import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // Dev'da API ni xuddi shu originda ko'rsatamiz: cookie va CORS muammosiz ishlaydi
    proxy: { '/api': 'http://localhost:4000' },
  },
});
