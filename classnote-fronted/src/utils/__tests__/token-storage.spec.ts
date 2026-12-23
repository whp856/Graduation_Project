import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
  updateAccessToken,
} from '../token-storage'

describe('tokenStorage', () => {
  beforeEach(() => {
    clearTokens()
  })

  it('tokenStorage_未记住我_仅写入sessionStorage', () => {
    saveTokens('access-1', 'refresh-1', false)
    expect(getAccessToken()).toBe('access-1')
    expect(getRefreshToken()).toBe('refresh-1')
    expect(localStorage.getItem('classnote.access_token')).toBeNull()
    expect(sessionStorage.getItem('classnote.access_token')).toBe('access-1')
  })

  it('tokenStorage_记住我_写入localStorage', () => {
    saveTokens('access-2', 'refresh-2', true)
    expect(localStorage.getItem('classnote.access_token')).toBe('access-2')
    expect(localStorage.getItem('classnote.refresh_token')).toBe('refresh-2')
    expect(sessionStorage.getItem('classnote.access_token')).toBeNull()
  })

  it('tokenStorage_刷新访问令牌_更新原存储位置', () => {
    saveTokens('access-old', 'refresh-3', true)
    updateAccessToken('access-new')
    expect(localStorage.getItem('classnote.access_token')).toBe('access-new')
    expect(getAccessToken()).toBe('access-new')
  })

  it('tokenStorage_清理令牌_两种存储均被移除', () => {
    saveTokens('access-a', 'refresh-a', true)
    saveTokens('access-b', 'refresh-b', false)
    clearTokens()
    expect(getAccessToken()).toBeNull()
    expect(getRefreshToken()).toBeNull()
  })
})
