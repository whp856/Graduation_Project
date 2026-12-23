<script setup lang="ts">
import { ElInput } from 'element-plus'

defineProps<{
  modelValue: string
  countdown: number
  sending?: boolean
  sendDisabled?: boolean
  disabled?: boolean
  invalid?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  send: []
}>()
</script>

<template>
  <div class="email-code-input" :class="{ 'is-invalid': invalid }">
    <ElInput
      :model-value="modelValue"
      :disabled="disabled"
      maxlength="6"
      inputmode="numeric"
      placeholder="请输入 6 位邮件验证码"
      autocomplete="one-time-code"
      class="email-code-input__field"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <button
      type="button"
      class="email-code-input__send"
      :disabled="sendDisabled || sending || countdown > 0 || disabled"
      @click="emit('send')"
    >
      {{ sending ? '发送中…' : countdown > 0 ? `${countdown}s 后重发` : '发送验证码' }}
    </button>
  </div>
</template>

<style scoped>
.email-code-input {
  display: flex;
  gap: 16px;
  width: 100%;
}

.email-code-input__field {
  flex: 1;
  min-width: 0;
}

.email-code-input__send {
  flex: 0 0 190px;
  height: 44px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--cn-radius-sm);
  background: var(--cn-color-primary-soft);
  color: var(--cn-color-primary-hover);
  font-size: var(--cn-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--cn-transition);
}

.email-code-input__send:hover:not(:disabled) {
  background: var(--cn-color-primary-soft-strong);
}

.email-code-input__send:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.email-code-input__send:disabled {
  background: var(--cn-color-surface-muted);
  color: #94a3b8;
  cursor: not-allowed;
}

.email-code-input.is-invalid .email-code-input__field :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--cn-color-danger) inset;
}

@media (max-width: 420px) {
  .email-code-input {
    gap: 10px;
  }

  .email-code-input__send {
    flex-basis: 132px;
  }
}
</style>
