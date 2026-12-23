import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import { msw } from 'msw/vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const isRealMode = env.VITE_API_MODE === 'real'
  const proxyTarget = env.API_PROXY_TARGET

  return {
    plugins: [vue(), vueDevTools(), msw()],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: isRealMode ? 5174 : 5173,
      proxy:
        isRealMode && proxyTarget
          ? { '/api/v1': { target: proxyTarget, changeOrigin: true } }
          : undefined,
    },
  }
})
