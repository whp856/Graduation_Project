<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElCheckbox, ElForm, ElFormItem, type FormInstance, type FormRules } from 'element-plus'

import AuthCard from '@/components/auth/AuthCard.vue'
import AuthInput from '@/components/auth/AuthInput.vue'
import CaptchaInput from '@/components/auth/CaptchaInput.vue'
import EmailCodeInput from '@/components/auth/EmailCodeInput.vue'
import {
  confirmPasswordReset,
  getCaptcha,
  register as registerApi,
  requestPasswordReset,
  sendEmailCode,
  verifyPasswordReset,
} from '@/api/auth'
import { ApiError } from '@/api/http'
import { useAuthStore } from '@/stores/auth'
import type { CaptchaResponse, LoginPayload } from '@/types/auth'
import { evaluatePassword } from '@/utils/password'

type AuthScreen = 'login' | 'register' | 'reset'

interface ValidationResult {
  valid: boolean
  message: string
}

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const screen = ref<AuthScreen>('login')
const initialMode = route.query.mode
if (initialMode === 'register' || initialMode === 'reset') screen.value = initialMode
const isAdminLogin = computed(() => route.meta.adminLogin === true)

/* ---------- 校验工具 ---------- */

function extractFirstError(
  invalidFields: Record<string, Array<{ message?: string }>> | undefined,
): string {
  if (!invalidFields) return '请检查填写内容'
  for (const errors of Object.values(invalidFields)) {
    const first = errors[0]
    if (first?.message) return first.message
  }
  return '请检查填写内容'
}

function validateForm(form: FormInstance | undefined): Promise<ValidationResult> {
  if (!form) return Promise.resolve({ valid: false, message: '' })
  return new Promise((resolve) => {
    form.validate((valid, invalidFields) => {
      if (valid) {
        resolve({ valid: true, message: '' })
        return
      }
      resolve({ valid: false, message: extractFirstError(invalidFields) })
    })
  })
}

function validateFields(
  form: FormInstance | undefined,
  fields: string[],
): Promise<ValidationResult> {
  if (!form) return Promise.resolve({ valid: false, message: '' })
  return new Promise((resolve) => {
    form.validateField(fields, (valid, invalidFields) => {
      if (valid) {
        resolve({ valid: true, message: '' })
        return
      }
      resolve({ valid: false, message: extractFirstError(invalidFields) })
    })
  })
}

function validatePasswordRule(
  _rule: unknown,
  value: string,
  callback: (error?: Error) => void,
): void {
  if (!value) {
    callback(new Error('请输入密码'))
    return
  }
  const evaluation = evaluatePassword(value)
  if (!evaluation.lengthOk) {
    callback(new Error('密码长度需为 8~64 位'))
    return
  }
  if (evaluation.classCount < 3) {
    callback(new Error('请使用至少三类字符'))
    return
  }
  callback()
}

function createConfirmValidator(getPassword: () => string) {
  return (_rule: unknown, value: string, callback: (error?: Error) => void): void => {
    if (!value) {
      callback(new Error('请再次输入密码'))
      return
    }
    if (value !== getPassword()) {
      callback(new Error('两次密码不一致'))
      return
    }
    callback()
  }
}

function toApiError(error: unknown, fallback: string): ApiError {
  return error instanceof ApiError
    ? error
    : new ApiError({ status: 0, code: -1, message: fallback })
}

/* ---------- 图形验证码 ---------- */

const captcha = ref<CaptchaResponse | null>(null)
const captchaLoading = ref(false)

async function loadCaptcha(): Promise<void> {
  captchaLoading.value = true
  try {
    captcha.value = await getCaptcha()
  } catch {
    captcha.value = null
  } finally {
    captchaLoading.value = false
  }
}

/* ---------- 登录 ---------- */

const loginForm = reactive({
  username_or_email: '',
  password: '',
  remember_me: false,
  captcha_code: '',
})
const loginFormRef = ref<FormInstance>()
const loginLoading = ref(false)
const loginError = ref(route.query.reason === 'expired' ? '会话已过期，请重新登录' : '')
const loginFailedCount = ref(0)
const loginCaptchaForced = ref(false)
const loginBlocked = ref(false)
const lockRemainingSeconds = ref(0)
let lockTimer: ReturnType<typeof setInterval> | undefined

const loginCaptchaRequired = computed(() => loginFailedCount.value >= 3 || loginCaptchaForced.value)
const loginLocked = computed(() => lockRemainingSeconds.value > 0 || loginBlocked.value)

const loginRules: FormRules = {
  username_or_email: [{ required: true, message: '请输入用户名或邮箱', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
  captcha_code: [
    {
      validator: (_rule: unknown, value: unknown, callback: (error?: Error) => void) => {
        if (loginCaptchaRequired.value && !String(value ?? '').trim()) {
          callback(new Error('请输入图形验证码'))
          return
        }
        callback()
      },
      trigger: 'blur',
    },
  ],
}
const lockText = computed(() => {
  const minutes = Math.floor(lockRemainingSeconds.value / 60)
  const seconds = lockRemainingSeconds.value % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})

function stopLockCountdown(): void {
  if (lockTimer) {
    clearInterval(lockTimer)
    lockTimer = undefined
  }
}

function startLockCountdown(seconds: number): void {
  stopLockCountdown()
  lockRemainingSeconds.value = Math.max(1, Math.ceil(seconds))
  lockTimer = setInterval(() => {
    lockRemainingSeconds.value -= 1
    if (lockRemainingSeconds.value <= 0) {
      lockRemainingSeconds.value = 0
      stopLockCountdown()
    }
  }, 1000)
}

function handleLoginError(error: unknown): void {
  const apiError = toApiError(error, '登录失败，请稍后重试')
  if (apiError.code === 10002) {
    const data = apiError.data as { remaining_seconds?: number } | null
    startLockCountdown(Number(data?.remaining_seconds ?? 900))
    loginError.value = ''
    return
  }
  if (apiError.code === 10007) {
    loginBlocked.value = true
    loginError.value = apiError.message
    return
  }
  if (apiError.code === 10004) {
    loginError.value = apiError.message
    return
  }
  if (apiError.code === 40014) {
    loginCaptchaForced.value = true
    loginError.value = '图形验证码有误，请重新填写'
    loginForm.captcha_code = ''
    void loadCaptcha()
    return
  }
  loginFailedCount.value += 1
  if (loginFailedCount.value >= 3) {
    loginError.value =
      loginFailedCount.value === 3 ? '连续失败 3 次，请完成图形验证' : apiError.message
    loginForm.captcha_code = ''
    void loadCaptcha()
    return
  }
  loginError.value = apiError.message
}

function resolveRedirect(): string {
  const redirect = route.query.redirect
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    if (!redirect.startsWith('/login') && !redirect.startsWith('/admin/login')) return redirect
  }
  return authStore.homePath
}

async function handleLogin(): Promise<void> {
  if (loginLoading.value || loginLocked.value) return
  const result = await validateForm(loginFormRef.value)
  if (!result.valid) {
    loginError.value = ''
    return
  }
  loginError.value = ''
  loginLoading.value = true
  try {
    const payload: LoginPayload = {
      username_or_email: loginForm.username_or_email.trim(),
      password: loginForm.password,
      remember_me: loginForm.remember_me,
    }
    if (loginCaptchaRequired.value && captcha.value) {
      payload.captcha_id = captcha.value.captcha_id
      payload.captcha_code = loginForm.captcha_code.trim()
    }
    await authStore.login(payload)
    loginFailedCount.value = 0
    loginCaptchaForced.value = false
    loginBlocked.value = false
    stopLockCountdown()
    lockRemainingSeconds.value = 0
    await router.push(resolveRedirect())
  } catch (error) {
    handleLoginError(error)
  } finally {
    loginLoading.value = false
  }
}

function handleSwitchAccount(): void {
  stopLockCountdown()
  lockRemainingSeconds.value = 0
  loginBlocked.value = false
  loginFailedCount.value = 0
  loginCaptchaForced.value = false
  loginForm.username_or_email = ''
  loginForm.password = ''
  loginForm.remember_me = false
  loginForm.captcha_code = ''
  loginError.value = ''
  loginFormRef.value?.clearValidate()
}

function handleLoginSecondary(): void {
  if (isAdminLogin.value) {
    void router.push({ name: 'login' })
    return
  }
  goScreen('register')
}

/* ---------- 注册 ---------- */

const registerForm = reactive({
  username: '',
  nickname: '',
  email: '',
  captcha_code: '',
  email_code: '',
  password: '',
  confirm_password: '',
})
const registerFormRef = ref<FormInstance>()
const registerLoading = ref(false)
const registerError = ref('')
const registerChallengeId = ref('')
const registerSending = ref(false)
const registerCountdown = ref(0)
const registerCodeSent = ref(false)
let registerTimer: ReturnType<typeof setInterval> | undefined

const registerRules: FormRules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 2, max: 32, message: '用户名长度需为 2~32 位', trigger: 'blur' },
  ],
  nickname: [
    { required: true, message: '请输入昵称', trigger: 'blur' },
    { min: 1, max: 32, message: '昵称长度需为 1~32 位', trigger: 'blur' },
  ],
  email: [
    { required: true, message: '请输入QQ邮箱', trigger: 'blur' },
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
  ],
  captcha_code: [
    { required: true, message: '请输入图形验证码', trigger: 'blur' },
    { min: 4, max: 4, message: '图形验证码为 4 位', trigger: 'blur' },
  ],
  email_code: [
    { required: true, message: '请输入邮件验证码', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '邮件验证码为 6 位数字', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { validator: validatePasswordRule, trigger: 'blur' },
  ],
  confirm_password: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    { validator: createConfirmValidator(() => registerForm.password), trigger: 'blur' },
  ],
}

function stopRegisterCountdown(): void {
  if (registerTimer) {
    clearInterval(registerTimer)
    registerTimer = undefined
  }
}

function startRegisterCountdown(seconds: number): void {
  stopRegisterCountdown()
  registerCountdown.value = Math.max(1, Math.ceil(seconds))
  registerTimer = setInterval(() => {
    registerCountdown.value -= 1
    if (registerCountdown.value <= 0) {
      registerCountdown.value = 0
      stopRegisterCountdown()
    }
  }, 1000)
}

function handleRegisterError(error: unknown): void {
  const apiError = toApiError(error, '操作失败，请稍后重试')
  if (apiError.code === 40014) {
    registerError.value = '图形验证码有误，请重新填写'
    registerForm.captcha_code = ''
    void loadCaptcha()
    return
  }
  if (apiError.code === 40015) {
    registerError.value = '邮件验证码有误或已过期'
    registerForm.email_code = ''
    return
  }
  if (apiError.code === 40016) {
    registerError.value = '请使用至少三类字符'
    return
  }
  registerError.value = apiError.message
}

async function sendRegisterCode(): Promise<void> {
  if (registerSending.value || registerCountdown.value > 0) return
  const result = await validateFields(registerFormRef.value, ['email', 'captcha_code'])
  if (!result.valid) {
    registerError.value = ''
    return
  }
  if (!captcha.value) {
    registerError.value = '图形验证码未加载，请点击图片刷新'
    return
  }
  registerError.value = ''
  registerSending.value = true
  try {
    const data = await sendEmailCode({
      email: registerForm.email.trim().toLowerCase(),
      captcha_id: captcha.value.captcha_id,
      captcha_code: registerForm.captcha_code.trim(),
    })
    registerChallengeId.value = data.challenge_id
    registerCodeSent.value = true
    startRegisterCountdown(data.resend_cooldown_seconds)
    registerForm.captcha_code = ''
    await loadCaptcha()
  } catch (error) {
    handleRegisterError(error)
  } finally {
    registerSending.value = false
  }
}

function resetRegisterForm(): void {
  registerForm.username = ''
  registerForm.nickname = ''
  registerForm.email = ''
  registerForm.captcha_code = ''
  registerForm.email_code = ''
  registerForm.password = ''
  registerForm.confirm_password = ''
  registerChallengeId.value = ''
  registerCodeSent.value = false
  registerError.value = ''
  registerCountdown.value = 0
  stopRegisterCountdown()
  registerFormRef.value?.clearValidate()
}

async function handleRegister(): Promise<void> {
  if (registerLoading.value) return
  const result = await validateForm(registerFormRef.value)
  if (!result.valid) {
    registerError.value = ''
    return
  }
  if (!registerChallengeId.value) {
    registerError.value = '请先获取邮件验证码'
    return
  }
  registerError.value = ''
  registerLoading.value = true
  try {
    const email = registerForm.email.trim().toLowerCase()
    await registerApi({
      username: registerForm.username.trim(),
      nickname: registerForm.nickname.trim(),
      email,
      password: registerForm.password,
      confirm_password: registerForm.confirm_password,
      challenge_id: registerChallengeId.value,
      email_code: registerForm.email_code.trim(),
    })
    loginForm.username_or_email = email
    resetRegisterForm()
    goScreen('login')
  } catch (error) {
    handleRegisterError(error)
  } finally {
    registerLoading.value = false
  }
}

/* ---------- 找回密码 ---------- */

const resetForm = reactive({
  email: '',
  captcha_code: '',
  email_code: '',
  new_password: '',
  confirm_password: '',
})
const resetFormRef = ref<FormInstance>()
const resetChallengeId = ref('')
const resetTicket = ref('')
const resetError = ref('')
const resetSending = ref(false)
const resetLoading = ref(false)
const resetCountdown = ref(0)
const resetCodeSent = ref(false)
const resetDone = ref(false)
let resetTimer: ReturnType<typeof setInterval> | undefined

const resetRules: FormRules = {
  email: [
    { required: true, message: '请输入QQ邮箱', trigger: 'blur' },
    { type: 'email', message: '邮箱格式不正确', trigger: 'blur' },
  ],
  captcha_code: [
    { required: true, message: '请输入图形验证码', trigger: 'blur' },
    { min: 4, max: 4, message: '图形验证码为 4 位', trigger: 'blur' },
  ],
  email_code: [
    { required: true, message: '请输入邮件验证码', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '邮件验证码为 6 位数字', trigger: 'blur' },
  ],
  new_password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { validator: validatePasswordRule, trigger: 'blur' },
  ],
  confirm_password: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    { validator: createConfirmValidator(() => resetForm.new_password), trigger: 'blur' },
  ],
}

const resetPrimaryLabel = computed(() => {
  if (resetLoading.value) return '提交中…'
  return resetDone.value ? '重新登录' : '重置密码'
})
const resetPrimaryDisabled = computed(() => resetLoading.value)

function stopResetCountdown(): void {
  if (resetTimer) {
    clearInterval(resetTimer)
    resetTimer = undefined
  }
}

function startResetCountdown(seconds: number): void {
  stopResetCountdown()
  resetCountdown.value = Math.max(1, Math.ceil(seconds))
  resetTimer = setInterval(() => {
    resetCountdown.value -= 1
    if (resetCountdown.value <= 0) {
      resetCountdown.value = 0
      stopResetCountdown()
    }
  }, 1000)
}

function handleResetError(error: unknown): void {
  const apiError = toApiError(error, '操作失败，请稍后重试')
  if (apiError.code === 40014) {
    resetError.value = '图形验证码有误，请重试'
    resetForm.captcha_code = ''
    void loadCaptcha()
    return
  }
  if (apiError.code === 40015) {
    resetError.value = '邮件验证码不正确，请重试'
    resetForm.email_code = ''
    return
  }
  if (apiError.code === 40016) {
    resetError.value = '请使用至少三类字符'
    return
  }
  if (apiError.code === 42201) {
    resetError.value = '两次密码不一致'
    return
  }
  resetError.value = apiError.message
}

function resetResetForm(): void {
  resetForm.email = ''
  resetForm.captcha_code = ''
  resetForm.email_code = ''
  resetForm.new_password = ''
  resetForm.confirm_password = ''
  resetChallengeId.value = ''
  resetTicket.value = ''
  resetError.value = ''
  resetCountdown.value = 0
  resetCodeSent.value = false
  resetDone.value = false
  stopResetCountdown()
  resetFormRef.value?.clearValidate()
}

async function sendResetCode(): Promise<void> {
  if (resetSending.value) return
  const result = await validateFields(resetFormRef.value, ['email', 'captcha_code'])
  if (!result.valid) {
    resetError.value = ''
    return
  }
  if (!captcha.value) {
    resetError.value = '图形验证码未加载，请点击图片刷新'
    return
  }
  resetError.value = ''
  resetSending.value = true
  try {
    const data = await requestPasswordReset({
      email: resetForm.email.trim().toLowerCase(),
      captcha_id: captcha.value.captcha_id,
      captcha_code: resetForm.captcha_code.trim(),
    })
    resetChallengeId.value = data.challenge_id
    resetCodeSent.value = true
    resetTicket.value = ''
    startResetCountdown(data.resend_cooldown_seconds)
    resetForm.captcha_code = ''
    resetError.value = ''
    void loadCaptcha()
  } catch (error) {
    handleResetError(error)
  } finally {
    resetSending.value = false
  }
}

async function confirmReset(): Promise<void> {
  if (resetLoading.value) return
  const result = await validateFields(resetFormRef.value, [
    'email_code',
    'new_password',
    'confirm_password',
  ])
  if (!result.valid) {
    resetError.value = ''
    return
  }
  if (!resetChallengeId.value) {
    resetError.value = '请先获取邮件验证码'
    return
  }
  resetError.value = ''
  resetLoading.value = true
  try {
    let ticket = resetTicket.value
    if (!ticket) {
      const verified = await verifyPasswordReset({
        email: resetForm.email.trim().toLowerCase(),
        challenge_id: resetChallengeId.value,
        email_code: resetForm.email_code.trim(),
      })
      ticket = verified.reset_ticket
      resetTicket.value = ticket
    }
    await confirmPasswordReset({
      reset_ticket: ticket,
      new_password: resetForm.new_password,
      confirm_password: resetForm.confirm_password,
    })
    resetDone.value = true
  } catch (error) {
    const apiError = toApiError(error, '操作失败，请稍后重试')
    if (apiError.code === 40015) resetTicket.value = ''
    handleResetError(error)
  } finally {
    resetLoading.value = false
  }
}

async function handleResetPrimary(): Promise<void> {
  if (resetDone.value) {
    finishReset()
    return
  }
  await confirmReset()
}

function finishReset(): void {
  const email = resetForm.email.trim().toLowerCase()
  resetResetForm()
  loginForm.username_or_email = email
  goScreen('login')
}

function leaveReset(): void {
  resetResetForm()
  goScreen('login')
}

/* ---------- 标题与页面切换 ---------- */

const heading = computed(() => {
  if (screen.value === 'register') return '创建账号'
  if (screen.value === 'reset') return '找回密码'
  return isAdminLogin.value ? '管理端登录' : '登录聆课'
})

const headerSubtitle = computed(() =>
  screen.value === 'reset' && resetDone.value ? '密码已重置，请重新登录' : '',
)

const headerError = computed(() => {
  if (screen.value === 'login') {
    if (lockRemainingSeconds.value > 0) {
      return `连续失败 5 次，账号已锁定 15 分钟（${lockText.value}）`
    }
    return loginError.value
  }
  if (screen.value === 'register') return registerError.value
  return resetError.value
})

function goScreen(target: AuthScreen): void {
  if (screen.value === target) return
  const current = screen.value
  screen.value = target
  loginError.value = ''
  registerError.value = ''
  resetError.value = ''
  if (current === 'register') resetRegisterForm()
  if (current === 'reset') resetResetForm()
  if (target === 'register') {
    registerForm.captcha_code = ''
    void loadCaptcha()
  }
  if (target === 'reset') {
    resetForm.captcha_code = ''
    void loadCaptcha()
  }
  if (target === 'login' && loginCaptchaRequired.value) {
    loginForm.captcha_code = ''
    void loadCaptcha()
  }
}

watch(
  () => resetForm.email,
  () => {
    if (!resetCodeSent.value) return
    resetCodeSent.value = false
    resetChallengeId.value = ''
    resetError.value = ''
  },
)

watch(
  () => registerForm.email,
  () => {
    if (!registerCodeSent.value) return
    registerCodeSent.value = false
    registerChallengeId.value = ''
    registerError.value = ''
  },
)

watch(
  () => route.name,
  () => {
    screen.value = 'login'
    loginError.value = ''
    registerError.value = ''
    resetError.value = ''
  },
)

onMounted(() => {
  if (screen.value !== 'login') void loadCaptcha()
})

onBeforeUnmount(() => {
  stopLockCountdown()
  stopRegisterCountdown()
  stopResetCountdown()
})
</script>

<template>
  <AuthCard>
    <div class="auth-screen" :class="`auth-screen--${screen}`">
      <header class="auth-header">
        <h2 class="auth-title">{{ heading }}</h2>
        <p v-if="headerError" class="auth-message is-error">{{ headerError }}</p>
        <p v-else-if="headerSubtitle" class="auth-message">{{ headerSubtitle }}</p>
      </header>

      <!-- 登录 -->
      <ElForm
        v-if="screen === 'login'"
        ref="loginFormRef"
        class="auth-form auth-form--login"
        :model="loginForm"
        :rules="loginRules"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent="handleLogin"
      >
        <ElFormItem label="用户名或邮箱" prop="username_or_email">
          <AuthInput
            v-model="loginForm.username_or_email"
            icon="user"
            placeholder="请输入用户名或邮箱"
            autocomplete="username"
          />
        </ElFormItem>

        <ElFormItem label="密码" prop="password">
          <AuthInput
            v-model="loginForm.password"
            type="password"
            icon="lock"
            show-eye
            placeholder="请输入密码"
            autocomplete="current-password"
          />
        </ElFormItem>

        <ElFormItem
          v-if="loginCaptchaRequired && !loginLocked"
          label="图形验证码"
          prop="captcha_code"
        >
          <CaptchaInput
            v-model="loginForm.captcha_code"
            :captcha-image="captcha?.captcha_image"
            :loading="captchaLoading"
            :invalid="loginError === '图形验证码有误，请重新填写'"
            @refresh="loadCaptcha"
          />
        </ElFormItem>

        <div class="login-options">
          <ElCheckbox v-model="loginForm.remember_me">记住我</ElCheckbox>
          <button type="button" class="auth-pill" @click="goScreen('reset')">忘记密码</button>
        </div>

        <div class="auth-actions">
          <button
            type="submit"
            class="auth-button auth-button--primary"
            :disabled="loginLocked || loginLoading"
          >
            {{ loginLocked ? '暂不可登录' : loginLoading ? '登录中…' : '登录' }}
          </button>
          <button
            type="button"
            class="auth-button auth-button--secondary"
            @click="handleLoginSecondary"
          >
            {{ isAdminLogin ? '返回学生登录' : '注册新账号' }}
          </button>
          <button
            v-if="loginLocked"
            type="button"
            class="auth-button auth-button--outline"
            @click="handleSwitchAccount"
          >
            更换账号
          </button>
        </div>
      </ElForm>

      <!-- 注册 -->
      <ElForm
        v-else-if="screen === 'register'"
        ref="registerFormRef"
        class="auth-form auth-form--register"
        :model="registerForm"
        :rules="registerRules"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent="handleRegister"
      >
        <div class="auth-form__grid">
          <ElFormItem label="用户名" prop="username">
            <AuthInput
              v-model="registerForm.username"
              icon="user"
              placeholder="请输入用户名"
              autocomplete="username"
            />
          </ElFormItem>
          <ElFormItem label="昵称" prop="nickname">
            <AuthInput
              v-model="registerForm.nickname"
              icon="smile"
              placeholder="请输入昵称"
              autocomplete="nickname"
            />
          </ElFormItem>
        </div>

        <ElFormItem label="QQ邮箱" prop="email">
          <AuthInput
            v-model="registerForm.email"
            type="email"
            icon="email"
            placeholder="请输入QQ邮箱"
            autocomplete="email"
          />
        </ElFormItem>

        <ElFormItem label="图形验证码" prop="captcha_code">
          <CaptchaInput
            v-model="registerForm.captcha_code"
            :captcha-image="captcha?.captcha_image"
            :loading="captchaLoading"
            :invalid="registerError === '图形验证码有误，请重新填写'"
            @refresh="loadCaptcha"
          />
        </ElFormItem>

        <ElFormItem label="邮件验证码" prop="email_code">
          <EmailCodeInput
            v-model="registerForm.email_code"
            :countdown="registerCountdown"
            :sending="registerSending"
            :invalid="registerError === '邮件验证码有误或已过期'"
            @send="sendRegisterCode"
          />
          <p v-if="registerCodeSent" class="auth-hint auth-hint--success">
            邮件已发送，{{
              registerCountdown > 0 ? `${registerCountdown} 秒后可重新获取。` : '可重新获取。'
            }}
          </p>
        </ElFormItem>

        <ElFormItem
          label="密码"
          prop="password"
          :class="{ 'is-invalid': registerError === '请使用至少三类字符' }"
        >
          <AuthInput
            v-model="registerForm.password"
            type="password"
            icon="lock"
            show-eye
            placeholder="请输入密码"
            autocomplete="new-password"
          />
        </ElFormItem>

        <ElFormItem label="确认密码" prop="confirm_password">
          <AuthInput
            v-model="registerForm.confirm_password"
            type="password"
            icon="lock"
            placeholder="请再次输入密码"
            autocomplete="new-password"
          />
        </ElFormItem>

        <div class="auth-actions">
          <button
            type="submit"
            class="auth-button auth-button--primary"
            :disabled="registerLoading"
          >
            {{ registerLoading ? '注册中…' : '注册并返回登录' }}
          </button>
          <button
            type="button"
            class="auth-button auth-button--secondary"
            @click="goScreen('login')"
          >
            已有账号，去登录
          </button>
        </div>
      </ElForm>

      <!-- 找回密码 -->
      <ElForm
        v-else
        ref="resetFormRef"
        class="auth-form auth-form--reset"
        :model="resetForm"
        :rules="resetRules"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent
      >
        <ElFormItem label="QQ邮箱" prop="email">
          <AuthInput
            v-model="resetForm.email"
            type="email"
            icon="email"
            placeholder="请输入注册时的QQ邮箱"
            autocomplete="email"
            :disabled="resetDone"
          />
        </ElFormItem>

        <ElFormItem label="图形验证码" prop="captcha_code">
          <CaptchaInput
            v-model="resetForm.captcha_code"
            :captcha-image="captcha?.captcha_image"
            :loading="captchaLoading"
            :disabled="resetDone"
            :invalid="resetError === '图形验证码有误，请重试'"
            @refresh="loadCaptcha"
          />
        </ElFormItem>

        <ElFormItem label="邮件验证码" prop="email_code">
          <EmailCodeInput
            v-model="resetForm.email_code"
            :countdown="resetCountdown"
            :sending="resetSending"
            :disabled="resetDone"
            :invalid="resetError === '邮件验证码不正确，请重试'"
            @send="sendResetCode"
          />
          <p v-if="resetCodeSent && !resetDone" class="auth-hint auth-hint--success">
            验证码已发送至 {{ resetForm.email }}，{{
              resetCountdown > 0 ? `${resetCountdown} 秒后可重新获取。` : '可重新获取。'
            }}
          </p>
        </ElFormItem>

        <ElFormItem
          label="新密码"
          prop="new_password"
          :class="{ 'is-invalid': resetError === '请使用至少三类字符' }"
        >
          <AuthInput
            v-model="resetForm.new_password"
            type="password"
            icon="lock"
            show-eye
            placeholder="请输入新密码"
            autocomplete="new-password"
            :disabled="resetDone"
          />
        </ElFormItem>

        <ElFormItem
          label="确认密码"
          prop="confirm_password"
          :class="{ 'is-invalid': resetError === '两次密码不一致' }"
        >
          <AuthInput
            v-model="resetForm.confirm_password"
            type="password"
            icon="lock"
            placeholder="请再次输入新密码"
            autocomplete="new-password"
            :disabled="resetDone"
          />
        </ElFormItem>

        <div class="auth-actions">
          <button
            type="button"
            class="auth-button auth-button--primary"
            :disabled="resetPrimaryDisabled"
            @click="handleResetPrimary"
          >
            {{ resetPrimaryLabel }}
          </button>
          <button type="button" class="auth-button auth-button--secondary" @click="leaveReset">
            返回登录
          </button>
        </div>
      </ElForm>
    </div>
  </AuthCard>
</template>

<style scoped>
.auth-screen {
  width: 100%;
}

.auth-header {
  margin-bottom: 24px;
}

.auth-title {
  color: var(--cn-color-text);
  font-size: var(--cn-font-size-title);
  font-weight: 600;
  line-height: 1.2;
}

.auth-message {
  margin-top: 8px;
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-label);
  line-height: 1.5;
}

.auth-message.is-error {
  color: var(--cn-color-danger);
}

.auth-form :deep(.el-form-item) {
  margin-bottom: 20px;
}

.auth-form :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 6px;
  padding: 0;
  line-height: 1.35;
}

.auth-form :deep(.el-form-item.is-invalid .el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--cn-color-danger) inset;
}

.auth-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 4px 0 22px;
  font-size: var(--cn-font-size-label);
}

.login-options :deep(.el-checkbox) {
  height: auto;
}

.auth-pill {
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: none;
  color: var(--cn-color-text-muted);
  font-family: inherit;
  font-size: var(--cn-font-size-label);
  cursor: pointer;
  transition: color var(--cn-transition);
}

.auth-pill:hover {
  color: var(--cn-color-primary);
}

.auth-pill:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.auth-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.auth-form--register .auth-actions,
.auth-form--reset .auth-actions {
  margin-top: 4px;
}

.auth-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  border: 1px solid transparent;
  border-radius: var(--cn-radius-sm);
  font-family: inherit;
  font-size: var(--cn-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--cn-transition),
    color var(--cn-transition),
    border-color var(--cn-transition),
    opacity var(--cn-transition),
    transform 0.1s ease;
}

.auth-button:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.auth-button--primary {
  height: var(--cn-button-height);
  background: linear-gradient(90deg, var(--cn-color-primary) 0%, var(--cn-color-primary-cyan) 100%);
  box-shadow: 0 4px 14px var(--cn-color-primary-shadow);
  color: var(--cn-color-surface);
}

.auth-button--primary:hover:not(:disabled) {
  opacity: 0.94;
}

.auth-button--primary:active:not(:disabled) {
  transform: scale(0.995);
}

.auth-button--primary:disabled {
  background: var(--cn-color-disabled);
  box-shadow: none;
  color: var(--cn-color-surface);
  cursor: not-allowed;
}

.auth-button--secondary {
  height: var(--cn-button-height);
  border-color: var(--cn-color-border);
  background: var(--cn-color-surface);
  color: var(--cn-color-text-secondary);
}

.auth-button--secondary:hover {
  border-color: var(--cn-color-border-strong);
  background: var(--cn-color-surface-muted);
  color: var(--cn-color-text);
}

.auth-button--outline {
  height: var(--cn-button-height);
  border-color: var(--cn-color-input-border-soft);
  background: var(--cn-color-surface);
  color: var(--cn-color-text-secondary);
}

.auth-button--outline:hover {
  border-color: var(--cn-color-primary);
  color: var(--cn-color-primary);
}

.auth-hint {
  width: 100%;
  margin-top: 6px;
  font-size: var(--cn-font-size-label);
  line-height: 1.5;
}

.auth-hint--success {
  color: var(--cn-color-success);
}

@media (max-width: 560px) {
  .auth-form__grid {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
