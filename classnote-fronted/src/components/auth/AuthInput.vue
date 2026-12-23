<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElInput } from 'element-plus'

type AuthInputIcon = 'user' | 'lock' | 'email' | 'smile'

const props = withDefaults(
  defineProps<{
    modelValue: string
    type?: 'text' | 'email' | 'password'
    placeholder?: string
    autocomplete?: string
    icon?: AuthInputIcon
    showEye?: boolean
    disabled?: boolean
    maxlength?: number
    inputmode?: 'text' | 'numeric' | 'email'
  }>(),
  {
    type: 'text',
    showEye: false,
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const passwordVisible = ref(false)
const inputType = computed(() => {
  if (props.type !== 'password') return props.type
  return passwordVisible.value ? 'text' : 'password'
})
</script>

<template>
  <ElInput
    class="auth-input"
    :model-value="modelValue"
    :type="inputType"
    :placeholder="placeholder"
    :autocomplete="autocomplete"
    :disabled="disabled"
    :maxlength="maxlength"
    :inputmode="inputmode"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template v-if="icon" #prefix>
      <svg class="auth-input__icon" viewBox="0 0 24 24" aria-hidden="true">
        <template v-if="icon === 'user'">
          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </template>
        <template v-else-if="icon === 'lock'">
          <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </template>
        <template v-else-if="icon === 'email'">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </template>
        <template v-else>
          <circle cx="12" cy="12" r="10" />
          <path d="M8 14s1.5 2 4 2 4-2 4-2" />
          <line x1="9" y1="9" x2="9.01" y2="9" />
          <line x1="15" y1="9" x2="15.01" y2="9" />
        </template>
      </svg>
    </template>

    <template v-if="type === 'password' && showEye" #suffix>
      <button
        type="button"
        class="auth-input__eye"
        :aria-label="passwordVisible ? '隐藏密码' : '显示密码'"
        :title="passwordVisible ? '隐藏密码' : '显示密码'"
        @click="passwordVisible = !passwordVisible"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      </button>
    </template>
  </ElInput>
</template>

<style scoped>
.auth-input :deep(.el-input__prefix) {
  margin-right: 0;
  color: var(--cn-color-input-border-hover);
}

.auth-input__icon {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: color var(--cn-transition);
}

.auth-input:focus-within .auth-input__icon {
  color: var(--cn-color-primary);
}

.auth-input__eye {
  display: flex;
  align-items: center;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--cn-color-input-border-hover);
  cursor: pointer;
}

.auth-input__eye:hover {
  color: var(--cn-color-text-secondary);
}

.auth-input__eye svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
}

.auth-input__eye:focus-visible {
  border-radius: 4px;
  outline: none;
  box-shadow: var(--cn-focus-ring);
}
</style>
