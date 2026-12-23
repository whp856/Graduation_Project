const ACCESS_TOKEN_KEY = 'classnote.access_token'
const REFRESH_TOKEN_KEY = 'classnote.refresh_token'

// 记住我时写入 localStorage（关闭浏览器后仍免登录），否则写入 sessionStorage。
export function saveTokens(accessToken: string, refreshToken: string, rememberMe: boolean): void {
  clearTokens()
  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem(ACCESS_TOKEN_KEY, accessToken)
  storage.setItem(REFRESH_TOKEN_KEY, refreshToken)
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY) ?? sessionStorage.getItem(ACCESS_TOKEN_KEY)
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY) ?? sessionStorage.getItem(REFRESH_TOKEN_KEY)
}

export function updateAccessToken(accessToken: string): void {
  if (localStorage.getItem(REFRESH_TOKEN_KEY)) {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
    return
  }
  if (sessionStorage.getItem(REFRESH_TOKEN_KEY)) {
    sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
  }
}

export function clearTokens(): void {
  for (const storage of [localStorage, sessionStorage]) {
    storage.removeItem(ACCESS_TOKEN_KEY)
    storage.removeItem(REFRESH_TOKEN_KEY)
  }
}
