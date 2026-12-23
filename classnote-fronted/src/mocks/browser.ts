import { handlers } from './handlers'

// 仅在开发环境的 mock 模式调用；正式构建不得包含本模块。
export async function startMockWorker(): Promise<void> {
  if (!import.meta.env.DEV) {
    throw new Error('MSW 只允许在开发环境启动')
  }
  const { network } = await import('virtual:msw')
  network.configure({ handlers, onUnhandledFrame: 'bypass' })
  await network.enable()
  console.info('[MSW] 模拟接口已就绪')
}
