import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(() => {
  return {
    server: {
      port: 5173,
      host: '0.0.0.0',
    },
    plugins: [react()],
    envDir: process.env.QC_ACCESS_BUILD === '1' ? false : undefined,
    define: {
      'process.env.API_KEY': JSON.stringify(''),
      'process.env.GEMINI_API_KEY': JSON.stringify('')
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    },
    build: {
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-supabase': ['@supabase/supabase-js'],
            'vendor-echarts': ['echarts', 'echarts-for-react'],
            'vendor-tanstack': ['@tanstack/react-table', '@tanstack/react-router', '@tanstack/react-query'],
            'vendor-utils': ['jspdf', 'html2canvas', 'exceljs', 'clsx', 'tailwind-merge', 'lucide-react', 'zustand'],
          }
        }
      }
    }
  };
});
