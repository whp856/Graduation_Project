import axios, { AxiosError, type AxiosRequestConfig } from 'axios'

import type { ApiEnvelope } from '@/types/envelope'
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  updateAccessToken,
} from '@/utils/token-storage'

export const API_BASE = import.meta.env.VITE_API_BASE ?? '/api/v1'

// 认证相关接口不触发 401 自动刷新，避免递归或误刷新
const NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/captcha',
  '/auth/email/code',
  '/auth/password/reset/request',
  '/auth/password/reset/verify',
  '/auth/password/reset/confirm',
]

export class ApiError extends Error {
  readonly status: number
  readonly code: number
  readonly data: unknown
  readonly requestId?: string

  constructor(options: {
    status: number
    code: number
    message: string
    data?: unknown
    requestId?: string
  }) {
    super(options.message)
    this.name = 'ApiError'
    this.status = options.status
    this.code = options.code
    this.data = options.data
    this.requestId = options.requestId
  }
}

let unauthorizedHandler: (() => void) | null = null
let refreshPromise: Promise<string> | null = null

export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler
}

const http = axios.create({ baseURL: API_BASE, timeout: 15000 })

http.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) config.headers.set('Authorization', `Bearer ${token}`)
  return config
})

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof AxiosError) {
    const response = error.response
    if (!response) {
      return new ApiError({ status: 0, code: -1, message: '网络异常，请检查网络连接后重试' })
    }
    const envelope = response.data as Partial<ApiEnvelope<unknown>> | undefined
    if (envelope && typeof envelope.code === 'number') {
      return new ApiError({
        status: response.status,
        code: envelope.code,
        message: typeof envelope.message === 'string' ? envelope.message : '请求失败',
        data: envelope.data,
        requestId: envelope.request_id,
      })
    }
    return new ApiError({
      status: response.status,
      code: -1,
      message: `请求失败（HTTP ${response.status}）`,
    })
  }
  return new ApiError({ status: 0, code: -1, message: '请求失败，请稍后重试' })
}

async function requestNewAccessToken(): Promise<string> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) {
    clearTokens()
    unauthorizedHandler?.()
    throw new ApiError({ status: 401, code: 10001, message: '登录已过期，请重新登录' })
  }
  try {
    const response = await axios.post<ApiEnvelope<{ access_token: string }>>(
      `${API_BASE}/auth/refresh`,
      { refresh_token: refreshToken },
    )
    const envelope = response.data
    if (envelope.code !== 0) {
      throw new ApiError({
        status: response.status,
        code: envelope.code,
        message: envelope.message,
        data: envelope.data,
        requestId: envelope.request_id,
      })
    }
    updateAccessToken(envelope.data.access_token)
    return envelope.data.access_token
  } catch (error) {
    clearTokens()
    unauthorizedHandler?.()
    throw toApiError(error)
  }
}

function refreshAccessToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = requestNewAccessToken().finally(() => {
      refreshPromise = null
    })
  }
  return refreshPromise
}

function shouldRefresh(url: string | undefined): boolean {
  return Boolean(url) && !NO_REFRESH_PATHS.includes(url ?? '')
}

async function request<T>(config: AxiosRequestConfig, allowRefresh = true): Promise<T> {
  try {
    const response = await http.request<ApiEnvelope<T>>(config)
    const envelope = response.data
    if (envelope.code !== 0) {
      throw new ApiError({
        status: response.status,
        code: envelope.code,
        message: envelope.message,
        data: envelope.data,
        requestId: envelope.request_id,
      })
    }
    return envelope.data
  } catch (error) {
    const apiError = toApiError(error)
    if (allowRefresh && apiError.code === 10001 && shouldRefresh(config.url)) {
      const token = await refreshAccessToken()
      return request<T>(
        { ...config, headers: { ...config.headers, Authorization: `Bearer ${token}` } },
        false,
      )
    }
    if (apiError.code === 10001 && !allowRefresh) {
      clearTokens()
      unauthorizedHandler?.()
    }
    if (apiError.code === 10005 || apiError.code === 10007) {
      clearTokens()
      unauthorizedHandler?.()
    }
    throw apiError
  }
}

export const api = {
  get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'GET', url })
  },
  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
    return request<T>({ ...config, method: 'POST', url, data })
  },
}
