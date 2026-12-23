<script setup lang="ts">
import { ElInput } from 'element-plus'

defineProps<{
  modelValue: string
  captchaImage?: string
  loading?: boolean
  disabled?: boolean
  invalid?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  refresh: []
}>()
</script>

<template>
  <div class="captcha-input" :class="{ 'is-invalid': invalid }">
    <ElInput
      :model-value="modelValue"
      :disabled="disabled"
      maxlength="4"
      placeholder="请输入图形验证码"
      autocomplete="off"
      class="captcha-input__field"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <button
      type="button"
      class="captcha-input__box"
      :disabled="loading || disabled"
      aria-label="刷新图形验证码"
      title="点击刷新验证码"
      @click="emit('refresh')"
    >
      <img v-if="captchaImage" class="captcha-input__image" :src="captchaImage" alt="图形验证码" />
      <span class="captcha-input__hint">
        {{ captchaImage ? '换一张' : loading ? '加载中…' : '点击获取' }}
      </span>
    </button>
  </div>
</template>

<style scoped>
.captcha-input {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}

.captcha-input__field {
  flex: 1;
  min-width: 0;
}

.captcha-input__box {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: var(--cn-control-height);
  padding: 0 10px;
  border: 1px solid var(--cn-color-input-border-soft);
  border-radius: var(--cn-radius-sm);
  background: var(--cn-color-surface);
  cursor: pointer;
  user-select: none;
  transition:
    border-color var(--cn-transition),
    box-shadow var(--cn-transition);
}

.captcha-input__box:hover:not(:disabled) {
  border-color: var(--cn-color-input-border-hover);
}

.captcha-input__box:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.captcha-input__box:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

.captcha-input__image {
  display: block;
  height: 28px;
  width: auto;
}

.captcha-input__hint {
  color: var(--cn-color-text-muted);
  font-size: var(--cn-font-size-xs);
  white-space: nowrap;
  transition: color var(--cn-transition);
}

.captcha-input__box:hover:not(:disabled) .captcha-input__hint {
  color: var(--cn-color-primary);
}

.captcha-input.is-invalid .captcha-input__field :deep(.el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--cn-color-danger) inset;
}

.captcha-input.is-invalid .captcha-input__box {
  border-color: var(--cn-color-danger);
}
</style>
