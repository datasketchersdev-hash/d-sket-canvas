import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { visualizer } from 'rollup-plugin-visualizer';
import { VitePWA } from 'vite-plugin-pwa';
import { pwaWorkboxConfig } from './pwa.config';
import { canvasLegalDocuments } from './legal-documents.vite';
import { canvasSiteMetadata } from './site-metadata.vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    canvasLegalDocuments(),
    canvasSiteMetadata(),
    // #915: PWA — generateSW strategy (Workbox)
    VitePWA({
      registerType: 'autoUpdate',
      strategies: 'generateSW',
      injectRegister: 'auto',
      workbox: pwaWorkboxConfig,
      manifest: {
        name: 'D-SKET Canvas',
        short_name: 'D-SKET',
        description: '실시간 협업 AI 캔버스',
        theme_color: '#0088FF',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'any',
        scope: '/',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: { enabled: false },
    }),
    // Bundle analyzer - generates stats.html in build output
    process.env.ANALYZE === 'true' && visualizer({
      filename: 'dist/stats.html',
      open: true,
      gzipSize: true,
      brotliSize: true,
      template: 'treemap', // sunburst, treemap, network
    }),
  ].filter(Boolean),
  // #1277: DevDrawer production gate — terser dead-code elimination으로 0바이트
  define: {
    __DEV_DRAWER__: JSON.stringify(process.env.NODE_ENV !== 'production'),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@components': path.resolve(__dirname, './src/components'),
      '@hooks': path.resolve(__dirname, './src/hooks'),
      '@store': path.resolve(__dirname, './src/store'),
      '@pages': path.resolve(__dirname, './src/pages'),
      '@lib': path.resolve(__dirname, './src/lib'),
      '@types': path.resolve(__dirname, './src/types'),
    },
  },
  server: {
    port: 3000,
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: process.env.NODE_ENV === 'production',
        drop_debugger: true,
      },
    },
    rollupOptions: {
      output: {
        /**
         * PERF-001 2차: 최종 manualChunks
         *
         * 핵심 결정: `canvas: ['@xyflow/react']` 제거
         * 이유: @xyflow/react v12는 use-sync-external-store-shim을 pre-bundle로 포함.
         *       canvas manualChunk 지정 시 이 shim이 canvas 청크에 배치되고,
         *       zustand(index 번들)가 이를 참조 → index → canvas 정적 의존 발생 → 초기 preload.
         *       canvas manualChunk 없이 Rollup 자동 분석에 맡기면 @xyflow/react는
         *       실제 사용되는 Editor 레이지 청크에 자연스럽게 배치됨.
         */
        manualChunks: {
          // ── Core (초기 로드 필수) ──────────────────────────────────────────
          vendor: ['react', 'react-dom', 'react-router-dom'],

          // ── UI 프리미티브 ─────────────────────────────────────────────────
          'ui-radix': [
            '@radix-ui/react-alert-dialog',
            '@radix-ui/react-avatar',
            '@radix-ui/react-context-menu',
            '@radix-ui/react-dialog',
            '@radix-ui/react-dropdown-menu',
            '@radix-ui/react-label',
            '@radix-ui/react-popover',
            '@radix-ui/react-scroll-area',
            '@radix-ui/react-slot',
            '@radix-ui/react-switch',
            '@radix-ui/react-tabs',
            '@radix-ui/react-tooltip',
          ],

          // ── 아이콘 (utils에서 분리 — 독립 캐시 주기) ────────────────────
          icons: ['lucide-react'],

          // ── 경량 유틸 ─────────────────────────────────────────────────────
          utils: ['clsx', 'tailwind-merge', 'class-variance-authority'],

          // ── 상태 관리 + 국제화 통합 (circular chunk 방지) ───────────────
          // i18next가 zustand/react-query와 순환 참조를 만들어 별도 청크 시 경고 발생
          // → state + i18n을 하나의 'state' 청크로 통합
          state: [
            'zustand',
            '@tanstack/react-query',
            'i18next',
            'react-i18next',
            'i18next-browser-languagedetector',
          ],

          // ── 폼 처리 ───────────────────────────────────────────────────────
          forms: ['react-hook-form', '@hookform/resolvers', 'zod'],

          // ── DnD (에디터 전용) ─────────────────────────────────────────────
          // #895: @dnd-kit/utilities 미설치 패키지 제거
          dndkit: ['@dnd-kit/core', '@dnd-kit/sortable'],

          // ── 실시간 ────────────────────────────────────────────────────────
          realtime: ['socket.io-client'],

          // ── Markdown 렌더링 (AI 패널, Help 전용) ─────────────────────────
          markdown: ['react-markdown', 'remark-gfm'],
          // jspdf + html-to-image: manualChunk 제거
          // export-utils.ts에서 동적 import로 전환됐으므로 Rollup 자동 배치에 맡김
          // 강제 청크 지정 시 Rollup 공유 헬퍼(_)가 export-libs 청크에 묶여
          // 메인 번들이 정적으로 import하는 문제 발생
        },
        chunkFileNames: 'assets/js/[name]-[hash].js',
        entryFileNames: 'assets/js/[name]-[hash].js',
        assetFileNames: 'assets/[ext]/[name]-[hash].[ext]',
      },
    },
    chunkSizeWarningLimit: 500,
    reportCompressedSize: true,
  },
  // @xyflow/react 제거: 에디터 전용이므로 초기 dev 최적화 불필요
  optimizeDeps: {
    force: process.env.VITE_FORCE_OPTIMIZE_DEPS === 'true',
    include: [
      'react',
      'react-dom',
      'react-router-dom',
      'zustand',
      '@tanstack/react-query',
    ],
  },
  css: {
    devSourcemap: true,
    modules: {
      localsConvention: 'camelCase',
    },
  },
  esbuild: {
    drop: process.env.NODE_ENV === 'production' ? ['console', 'debugger'] : [],
    legalComments: 'none',
  },
  preview: {
    port: 3001,
    strictPort: true,
  },
});
