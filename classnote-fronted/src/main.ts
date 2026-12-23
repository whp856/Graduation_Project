import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './App.vue'
import router from './router'

type ApiMode = 'mock' | 'real'
// 解析 API 模式，根据环境变量 VITE_API_MODE 配置 API 模式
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

// 如果是开发环境，且 API 模式为 mock，则启动模拟工作线程 用于模拟 API 响应 
async function startMockWorkerIfNeeded(mode: ApiMode): Promise<void> {
  if (!import.meta.env.DEV || mode !== 'mock') return
  const { startMockWorker } = await import('./mocks/browser')
  await startMockWorker()
}
// 应用引导函数 用于初始化应用并挂载到 DOM 中  并根据 API 模式配置模拟工作线程或代理
async function bootstrap(): Promise<void> {
  const mode = resolveApiMode()
  await startMockWorkerIfNeeded(mode)
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.mount('#app')
}

void bootstrap()
