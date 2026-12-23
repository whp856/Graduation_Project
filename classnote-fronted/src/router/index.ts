import { createRouter, createWebHistory } from 'vue-router'

import { useAuthStore } from '@/stores/auth'
import type { UserRole } from '@/types/auth'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/login' },
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/AuthView.vue'),
      meta: { guestOnly: true, title: '登录与注册' },
    },
    {
      path: '/admin/login',
      name: 'admin-login',
      component: () => import('@/views/AuthView.vue'),
      meta: { guestOnly: true, adminLogin: true, title: '管理端登录' },
    },
    {
      path: '/courses',
      name: 'courses',
      component: () => import('@/views/ComingSoonView.vue'),
      meta: { requiresAuth: true, title: '我的课程' },
    },
    {
      path: '/admin/ops',
      name: 'admin-ops',
      component: () => import('@/views/ComingSoonView.vue'),
      meta: { requiresAuth: true, role: 'ADMIN', title: '运维总览' },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const authStore = useAuthStore()
  if (!authStore.initialized) await authStore.restoreSession()
  if (to.meta.requiresAuth && !authStore.isAuthenticated) {
    const loginName = to.path.startsWith('/admin') ? 'admin-login' : 'login'
    return { name: loginName, query: { redirect: to.fullPath } }
  }
  const requiredRole = to.meta.role as UserRole | undefined
  if (requiredRole && authStore.role !== requiredRole) {
    return authStore.homePath
  }
  if (to.meta.guestOnly && authStore.isAuthenticated) {
    return authStore.homePath
  }
  return true
})

export default router
