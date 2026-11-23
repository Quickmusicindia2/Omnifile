import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    minify: 'esbuild',
    rollupOptions: {
      output: {
        manualChunks: {
          codemirror: ['codemirror', '@codemirror/state', '@codemirror/view'],
          pdflib: ['pdf-lib'],
          pdfjs: ['pdfjs-dist']
        }
      }
    }
  },
  optimizeDeps: {
    include: ['pdf-lib', 'pdfjs-dist']
  }
});
