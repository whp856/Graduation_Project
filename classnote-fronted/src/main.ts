import 'element-plus/es/components/alert/style/css'
import 'element-plus/es/components/button/style/css'
import 'element-plus/es/components/checkbox/style/css'
import 'element-plus/es/components/form/style/css'
import 'element-plus/es/components/form-item/style/css'
import 'element-plus/es/components/input/style/css'
import 'element-plus/es/components/message/style/css'
import './styles/variables.css'
import './styles/element.css'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'
import { setUnauthorizedHandler } from './api/http'
import { useAuthStore } from './stores/auth'

type ApiMode = 'mock' | 'real'

function resolveApiMode(): ApiMode {
  const mode = import.meta.env.VITE_API_MODE
  if (mode !== 'mock' && mode !== 'real') {
    throw new Error(`VITE_API_MODE 无效：${String(mode)}，只允许 mock 或 real`)
  }
  if (!import.meta.env.DEV && mode === 'mock') {
    throw new Error('正式构建只允许 real 模式')
  }
  return mode
}

async function startMockWorkerIfNeeded(mode: ApiMode): Promise<void> {
  if (!import.meta.env.DEV || mode !== 'mock') return
  const { startMockWorker } = await import('./mocks/browser')
  await startMockWorker()
}

async function bootstrap(): Promise<void> {
  const mode = resolveApiMode()
  await startMockWorkerIfNeeded(mode)
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  setUnauthorizedHandler(() => {
    const authStore = useAuthStore()
    authStore.clearSession()
    const current = router.currentRoute.value
    if (current.name === 'login' || current.name === 'admin-login') return
    const targetName = current.path.startsWith('/admin') ? 'admin-login' : 'login'
    void router.push({
      name: targetName,
      query: { reason: 'expired', redirect: current.fullPath },
    })
  })
  app.mount('#app')
}

void bootstrap()
