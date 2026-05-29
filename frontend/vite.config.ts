import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 507,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://localhost:508',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  test: {
    exclude: ['node_modules/**', 'dist/**', 'e2e/**'],
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        render: path.resolve(__dirname, 'render.html'),
      },
      output: {
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/')
          if (normalizedId.includes('/src/lib/pineLanguage.ts')) return 'pine-language'
          if (normalizedId.includes('/src/components/chartCanvas/')) return 'chart-app'
          if (
            normalizedId.includes('/src/components/ChartCanvas.tsx') ||
            normalizedId.includes('/src/components/ChartPanel.tsx') ||
            normalizedId.includes('/src/components/BotChartPanel.tsx') ||
            normalizedId.includes('/src/components/EquityCurveChart.tsx') ||
            normalizedId.includes('/src/render/RenderApp.tsx')
          ) {
            return 'chart-app'
          }
          if (
            normalizedId.includes('/src/components/EditorPanel.tsx') ||
            normalizedId.includes('/src/lib/monacoTheme.ts')
          ) {
            return 'editor-app'
          }
          if (!normalizedId.includes('node_modules')) return
          if (
            normalizedId.includes('@monaco-editor') ||
            normalizedId.includes('monaco-editor')
          ) {
            return 'monaco-vendor'
          }
          if (normalizedId.includes('lightweight-charts')) return 'chart-vendor'
          if (normalizedId.includes('@xterm/')) return 'terminal-vendor'
          if (normalizedId.includes('zustand')) return 'state-vendor'
          if (
            normalizedId.includes('/react/') ||
            normalizedId.includes('/react-dom/') ||
            normalizedId.includes('/scheduler/')
          ) {
            return 'react-vendor'
          }
          if (normalizedId.includes('/three/')) return 'three-vendor'
          return 'vendor'
        },
      },
    },
  },
})
