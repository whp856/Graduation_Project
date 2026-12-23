<script setup lang="ts">
import { computed } from 'vue'

import { evaluatePassword } from '@/utils/password'

const props = defineProps<{
  password: string
}>()

const evaluation = computed(() => evaluatePassword(props.password))
const showInvalid = computed(() => props.password.length > 0 && !evaluation.value.valid)
const hint = computed(() =>
  showInvalid.value ? evaluation.value.hint : '8~64 位，大小写字母、数字、特殊字符至少三类',
)
</script>

<template>
  <p class="password-hint" :class="{ 'is-invalid': showInvalid }" aria-live="polite">{{ hint }}</p>
</template>

<style scoped>
.password-hint {
  width: 100%;
  margin-top: 10px;
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-sm);
  line-height: 1.5;
}

.password-hint.is-invalid {
  color: var(--cn-color-danger);
}
</style>
