import { defineConfig } from 'vite';

// Only index.html is built for production. rigview.html (the skeleton debug view) is served by
// `npm run dev` at /rigview.html but never shipped.
export default defineConfig({
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000, // three.js is one large chunk by design
  },
});
