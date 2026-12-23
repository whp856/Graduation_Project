<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElButton, ElMessage } from 'element-plus'

import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const title = computed(() => (typeof route.meta.title === 'string' ? route.meta.title : '工作台'))
const roleLabel = computed(() => (authStore.role === 'ADMIN' ? '管理员' : '学生'))

async function handleLogout(): Promise<void> {
  await authStore.logout()
  ElMessage.success('已退出登录')
  await router.push({ name: 'login' })
}
</script>

<template>
  <div class="placeholder-page">
    <header class="placeholder-header">
      <div class="placeholder-brand">
        <span class="placeholder-brand__logo" aria-hidden="true">聆</span>
        <span class="placeholder-brand__name">聆课 ClassNote</span>
      </div>
      <div class="placeholder-user">
        <span v-if="authStore.user" class="placeholder-user__name">
          {{ authStore.user.nickname || authStore.user.username }}
          <em>{{ roleLabel }}</em>
        </span>
        <ElButton @click="handleLogout">退出登录</ElButton>
      </div>
    </header>

    <main class="placeholder-main">
      <section class="placeholder-card">
        <p class="placeholder-card__eyebrow">页面建设中</p>
        <h1>{{ title }}</h1>
        <p>登录注册与认证 Mock 已完成，该页面将在后续任务中实现。</p>
      </section>
    </main>
  </div>
</template>

<style scoped>
.placeholder-page {
  min-height: 100vh;
  background: var(--cn-color-page-bg);
}

.placeholder-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--cn-space-4);
  padding: var(--cn-space-4) var(--cn-space-8);
  border-bottom: 1px solid var(--cn-color-border);
  background: var(--cn-color-surface);
}

.placeholder-brand {
  display: flex;
  align-items: center;
  gap: var(--cn-space-3);
}

.placeholder-brand__logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: var(--cn-color-primary);
  color: #ffffff;
  font-size: 17px;
  font-weight: 700;
}

.placeholder-brand__name {
  color: var(--cn-color-text);
  font-size: var(--cn-font-size-md);
  font-weight: 600;
}

.placeholder-user {
  display: flex;
  align-items: center;
  gap: var(--cn-space-4);
}

.placeholder-user__name {
  display: inline-flex;
  align-items: center;
  gap: var(--cn-space-2);
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-sm);
}

.placeholder-user__name em {
  padding: 2px 8px;
  border-radius: var(--cn-radius-pill);
  background: var(--cn-color-primary-soft);
  color: var(--cn-color-primary);
  font-size: var(--cn-font-size-xs);
  font-style: normal;
}

.placeholder-main {
  display: flex;
  justify-content: center;
  padding: var(--cn-space-10) var(--cn-space-5);
}

.placeholder-card {
  width: min(560px, 100%);
  padding: var(--cn-space-10);
  border-radius: var(--cn-radius-lg);
  background: var(--cn-color-surface);
  box-shadow: var(--cn-shadow-soft);
  text-align: center;
}

.placeholder-card__eyebrow {
  color: var(--cn-color-primary);
  font-size: var(--cn-font-size-xs);
  font-weight: 600;
  letter-spacing: 0.08em;
}

.placeholder-card h1 {
  margin-top: var(--cn-space-2);
  color: var(--cn-color-text);
  font-size: var(--cn-font-size-xl);
  font-weight: 700;
}

.placeholder-card p {
  margin-top: var(--cn-space-3);
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-sm);
  line-height: 1.7;
}

@media (max-width: 560px) {
  .placeholder-header {
    padding: var(--cn-space-3) var(--cn-space-4);
  }

  .placeholder-user__name {
    display: none;
  }

  .placeholder-card {
    padding: var(--cn-space-8) var(--cn-space-5);
  }
}
</style>
