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
  align-items: center;
  gap: 10px;
  width: 100%;
}

.email-code-input__field {
  flex: 1;
  min-width: 0;
}

.email-code-input__send {
  flex: 0 0 auto;
  height: var(--cn-control-height);
  padding: 0 14px;
  border: 0;
  border-radius: var(--cn-radius-sm);
  background: linear-gradient(135deg, var(--cn-color-primary), var(--cn-color-primary-hover));
  color: var(--cn-color-surface);
  font-family: inherit;
  font-size: var(--cn-font-size-label);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition:
    opacity var(--cn-transition),
    transform 0.1s ease;
}

.email-code-input__send:hover:not(:disabled) {
  opacity: 0.92;
}

.email-code-input__send:active:not(:disabled) {
  transform: scale(0.995);
}

.email-code-input__send:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.email-code-input__send:disabled {
  background: var(--cn-color-disabled);
  color: var(--cn-color-surface);
  cursor: not-allowed;
}

.email-code-input.is-invalid .email-code-input__field :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--cn-color-danger) inset;
}
</style>
