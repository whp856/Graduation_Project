import { http } from 'msw'

import { fail } from '../response'
import { authHandlers } from './auth'

// 未注册的 /api/v1 请求直接阻断并报错，避免静默落到真实网络。
const unregisteredHandler = http.all(
  ({ request }) => new URL(request.url).pathname.startsWith('/api/v1/'),
  ({ request }) => {
    const { pathname } = new URL(request.url)
    const detail = `${request.method} ${pathname}`
    console.error(`[MSW] 未注册的模拟接口：${detail}`)
    return fail(500, 50000, `未注册的模拟接口：${detail}`, {
      method: request.method,
      path: pathname,
    })
  },
)

export const handlers = [...authHandlers, unregisteredHandler]
