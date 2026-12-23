import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { getMe, login as loginApi, logout as logoutApi } from '@/api/auth'
import type { LoginPayload, UserProfile, UserRole } from '@/types/auth'
import { clearTokens, getAccessToken, saveTokens } from '@/utils/token-storage'

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserProfile | null>(null)
  const initialized = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value) && Boolean(getAccessToken()))
  const role = computed<UserRole | null>(() => user.value?.role ?? null)
  const homePath = computed(() => (role.value === 'ADMIN' ? '/admin/ops' : '/courses'))

  async function login(payload: LoginPayload): Promise<void> {
    const data = await loginApi(payload)
    saveTokens(data.access_token, data.refresh_token, Boolean(payload.remember_me))
    user.value = await getMe()
  }

  async function fetchProfile(): Promise<void> {
    user.value = await getMe()
  }

  async function restoreSession(): Promise<void> {
    if (!getAccessToken()) {
      initialized.value = true
      return
    }
    try {
      await fetchProfile()
    } catch {
      clearSession()
    } finally {
      initialized.value = true
    }
  }

  async function logout(): Promise<void> {
    try {
      if (getAccessToken()) await logoutApi()
    } finally {
      clearSession()
    }
  }

  function clearSession(): void {
    clearTokens()
    user.value = null
  }

  return {
    user,
    initialized,
    isAuthenticated,
    role,
    homePath,
    login,
    fetchProfile,
    restoreSession,
    logout,
    clearSession,
  }
})
