<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElCheckbox,
  ElForm,
  ElFormItem,
  ElInput,
  type FormInstance,
  type FormRules,
} from 'element-plus'

import AuthCard from '@/components/auth/AuthCard.vue'
import CaptchaInput from '@/components/auth/CaptchaInput.vue'
import EmailCodeInput from '@/components/auth/EmailCodeInput.vue'
import PasswordStrengthBar from '@/components/auth/PasswordStrengthBar.vue'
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
type ResetStep = 1 | 2 | 3

interface ValidationResult {
  valid: boolean
  message: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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

const loginRules: FormRules = {
  username_or_email: [{ required: true, message: '请输入用户名或邮箱', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

const loginCaptchaRequired = computed(() => loginFailedCount.value >= 3 || loginCaptchaForced.value)
const loginLocked = computed(() => lockRemainingSeconds.value > 0 || loginBlocked.value)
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
    loginError.value = result.message
    return
  }
  if (loginCaptchaRequired.value && !loginForm.captcha_code.trim()) {
    loginError.value = '请输入图形验证码'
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
    { required: true, message: '请输入邮箱', trigger: 'blur' },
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
  registerError.value = ''
  const email = registerForm.email.trim().toLowerCase()
  if (!EMAIL_PATTERN.test(email)) {
    registerError.value = '请输入正确的邮箱'
    return
  }
  if (!registerForm.captcha_code.trim()) {
    registerError.value = '请输入图形验证码'
    return
  }
  if (!captcha.value) {
    registerError.value = '图形验证码未加载，请点击图片刷新'
    return
  }
  registerSending.value = true
  try {
    const data = await sendEmailCode({
      email,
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
    registerError.value = result.message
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

const resetStep = ref<ResetStep>(1)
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
const resetVerifying = ref(false)
const resetLoading = ref(false)
const resetCountdown = ref(0)
const resetCodeSent = ref(false)
const resetVerified = ref(false)
const resetDone = ref(false)
let resetTimer: ReturnType<typeof setInterval> | undefined

const resetRules: FormRules = {
  email: [
    { required: true, message: '请输入高校邮箱', trigger: 'blur' },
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

const resetStepNumber = computed(() => {
  if (resetStep.value === 1) return '01 / 03'
  if (resetStep.value === 2) return '02 / 03'
  return '03 / 03'
})
const resetStepName = computed(() => {
  if (resetStep.value === 1) return '核验邮箱'
  if (resetStep.value === 2) return '确认邮件验证码'
  return '设置新密码'
})
const resetPrimaryLabel = computed(() => {
  if (resetStep.value === 1) {
    if (resetSending.value) return '发送中…'
    if (resetCodeSent.value) return '填写邮件验证码'
    if (resetCountdown.value > 0) return `重新发送（${resetCountdown.value}s）`
    return '发送验证码'
  }
  if (resetStep.value === 2) {
    if (resetVerifying.value) return '验证中…'
    return resetVerified.value ? '继续设置密码' : '验证邮箱'
  }
  if (resetLoading.value) return '提交中…'
  return resetDone.value ? '重新登录' : '重置密码'
})
const resetPrimaryDisabled = computed(() => {
  if (resetStep.value === 1) {
    return resetSending.value || (!resetCodeSent.value && resetCountdown.value > 0)
  }
  if (resetStep.value === 2) return resetVerifying.value
  return resetLoading.value
})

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
  resetStep.value = 1
  resetError.value = ''
  resetCountdown.value = 0
  resetCodeSent.value = false
  resetVerified.value = false
  resetDone.value = false
  stopResetCountdown()
  resetFormRef.value?.clearValidate()
}

async function sendResetCode(): Promise<void> {
  if (resetSending.value) return
  const result = await validateFields(resetFormRef.value, ['email', 'captcha_code'])
  if (!result.valid) {
    resetError.value = result.message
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
    startResetCountdown(data.resend_cooldown_seconds)
    resetForm.captcha_code = ''
    await loadCaptcha()
  } catch (error) {
    handleResetError(error)
  } finally {
    resetSending.value = false
  }
}

function backToResetStepOne(): void {
  resetStep.value = 1
  resetCodeSent.value = false
  resetVerified.value = false
  resetForm.email_code = ''
  resetForm.captcha_code = ''
  resetError.value = ''
  void loadCaptcha()
}

async function verifyResetCode(): Promise<void> {
  if (resetVerifying.value) return
  const result = await validateFields(resetFormRef.value, ['email_code'])
  if (!result.valid) {
    resetError.value = result.message
    return
  }
  if (!resetChallengeId.value) {
    resetError.value = '请先获取邮件验证码'
    return
  }
  resetError.value = ''
  resetVerifying.value = true
  try {
    const data = await verifyPasswordReset({
      email: resetForm.email.trim().toLowerCase(),
      challenge_id: resetChallengeId.value,
      email_code: resetForm.email_code.trim(),
    })
    resetTicket.value = data.reset_ticket
    resetVerified.value = true
  } catch (error) {
    handleResetError(error)
  } finally {
    resetVerifying.value = false
  }
}

async function confirmReset(): Promise<void> {
  if (resetLoading.value) return
  const result = await validateFields(resetFormRef.value, ['new_password', 'confirm_password'])
  if (!result.valid) {
    resetError.value = result.message
    return
  }
  if (!resetTicket.value) {
    resetError.value = '请先完成邮箱验证'
    resetStep.value = 1
    return
  }
  resetError.value = ''
  resetLoading.value = true
  try {
    await confirmPasswordReset({
      reset_ticket: resetTicket.value,
      new_password: resetForm.new_password,
      confirm_password: resetForm.confirm_password,
    })
    resetDone.value = true
  } catch (error) {
    handleResetError(error)
  } finally {
    resetLoading.value = false
  }
}

async function handleResetPrimary(): Promise<void> {
  if (resetStep.value === 1) {
    if (resetCodeSent.value) {
      resetError.value = ''
      resetStep.value = 2
      return
    }
    await sendResetCode()
    return
  }
  if (resetStep.value === 2) {
    if (resetVerified.value) {
      resetError.value = ''
      resetStep.value = 3
      return
    }
    await verifyResetCode()
    return
  }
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

const headerSubtitle = computed(() => {
  if (screen.value === 'register') return '已有账号可直接登录'
  if (screen.value === 'reset') {
    return resetDone.value ? '密码已重置，请重新登录' : '请输入账号信息继续'
  }
  return '请输入账号信息继续'
})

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
        <p v-else class="auth-message">{{ headerSubtitle }}</p>
      </header>

      <!-- 登录 -->
      <ElForm
        v-if="screen === 'login'"
        ref="loginFormRef"
        class="auth-form auth-form--login"
        :model="loginForm"
        :rules="loginRules"
        :show-message="false"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent="handleLogin"
      >
        <ElFormItem label="用户名或邮箱" prop="username_or_email">
          <ElInput
            v-model="loginForm.username_or_email"
            placeholder="请输入用户名或邮箱"
            autocomplete="username"
          />
        </ElFormItem>

        <ElFormItem label="密码" prop="password">
          <ElInput
            v-model="loginForm.password"
            type="password"
            placeholder="请输入密码"
            autocomplete="current-password"
          />
        </ElFormItem>

        <div class="login-captcha-slot">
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
        </div>

        <div class="login-options">
          <ElCheckbox v-model="loginForm.remember_me">记住我 30 天（默认 7 天）</ElCheckbox>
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
        :show-message="false"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent="handleRegister"
      >
        <div class="auth-form__grid">
          <ElFormItem label="用户名" prop="username">
            <ElInput
              v-model="registerForm.username"
              placeholder="student01"
              autocomplete="username"
            />
          </ElFormItem>
          <ElFormItem label="昵称" prop="nickname">
            <ElInput v-model="registerForm.nickname" placeholder="林同学" autocomplete="nickname" />
          </ElFormItem>
        </div>

        <ElFormItem label="邮箱" prop="email">
          <ElInput
            v-model="registerForm.email"
            placeholder="lin@example.edu.cn"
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
          <ElInput
            v-model="registerForm.password"
            type="password"
            placeholder="请输入密码"
            autocomplete="new-password"
          />
        </ElFormItem>

        <ElFormItem label="确认密码" prop="confirm_password">
          <ElInput
            v-model="registerForm.confirm_password"
            type="password"
            placeholder="请再次输入密码"
            autocomplete="new-password"
          />
          <PasswordStrengthBar :password="registerForm.password" />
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
        :show-message="false"
        hide-required-asterisk
        label-position="top"
        size="large"
        @submit.prevent
      >
        <p class="reset-steps">
          <span class="reset-steps__number">{{ resetStepNumber }}</span>
          <span>{{ resetStepName }}</span>
        </p>

        <div class="auth-form__content">
          <template v-if="resetStep === 1">
            <ElFormItem label="高校邮箱" prop="email">
              <ElInput
                v-model="resetForm.email"
                placeholder="lin@example.edu.cn"
                autocomplete="email"
              />
            </ElFormItem>
            <ElFormItem label="图形验证码" prop="captcha_code">
              <CaptchaInput
                v-model="resetForm.captcha_code"
                :captcha-image="captcha?.captcha_image"
                :loading="captchaLoading"
                :invalid="resetError === '图形验证码有误，请重试'"
                @refresh="loadCaptcha"
              />
            </ElFormItem>
            <p v-if="resetCodeSent" class="auth-hint auth-hint--success">
              邮件已发送，{{
                resetCountdown > 0 ? `${resetCountdown} 秒后可重新获取。` : '可重新获取。'
              }}
            </p>
          </template>

          <template v-else-if="resetStep === 2">
            <ElFormItem label="邮件验证码" prop="email_code">
              <ElInput
                v-model="resetForm.email_code"
                maxlength="6"
                inputmode="numeric"
                placeholder="请输入 6 位邮件验证码"
                autocomplete="one-time-code"
              />
            </ElFormItem>
            <button type="button" class="auth-chip" @click="backToResetStepOne">重新获取</button>
            <p v-if="resetVerified" class="auth-hint auth-hint--success">
              验证通过，请在 5 分钟内重设密码。
            </p>
          </template>

          <template v-else>
            <ElFormItem
              label="新密码"
              prop="new_password"
              :class="{ 'is-invalid': resetError === '请使用至少三类字符' }"
            >
              <ElInput
                v-model="resetForm.new_password"
                type="password"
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
              <ElInput
                v-model="resetForm.confirm_password"
                type="password"
                placeholder="请再次输入新密码"
                autocomplete="new-password"
                :disabled="resetDone"
              />
              <PasswordStrengthBar :password="resetForm.new_password" />
            </ElFormItem>
          </template>
        </div>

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
  margin-bottom: 28px;
}

.auth-screen--login .auth-header {
  margin-bottom: 62px;
}

.auth-screen--reset .auth-header {
  margin-bottom: 44px;
}

.auth-title {
  color: var(--cn-color-text);
  font-size: var(--cn-font-size-xl);
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.3px;
}

.auth-message {
  margin-top: 14px;
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-base);
  line-height: 1.5;
}

.auth-message.is-error {
  color: var(--cn-color-danger);
}

.auth-form :deep(.el-form-item) {
  margin-bottom: 16px;
}

.auth-form :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 8px;
  padding: 0;
  line-height: 1.35;
}

.auth-form--login :deep(.el-form-item) {
  margin-bottom: 32px;
}

.auth-form--reset :deep(.el-form-item) {
  margin-bottom: 24px;
}

.auth-form :deep(.el-form-item.is-invalid .el-input__wrapper) {
  box-shadow: 0 0 0 1px var(--cn-color-danger) inset;
}

.auth-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.login-captcha-slot {
  min-height: 92px;
}

.login-captcha-slot :deep(.el-form-item) {
  margin-bottom: 0;
}

.login-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 32px;
}

.login-options :deep(.el-checkbox) {
  height: 38px;
}

.auth-pill {
  height: 38px;
  padding: 0 14px;
  border: 0;
  border-radius: var(--cn-radius-sm);
  background: var(--cn-color-surface);
  color: var(--cn-color-text-secondary);
  font-size: var(--cn-font-size-sm);
  cursor: pointer;
  transition:
    color var(--cn-transition),
    background-color var(--cn-transition);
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
  gap: 20px;
}

.auth-form--register .auth-actions {
  gap: 16px;
  margin-top: 4px;
}

.auth-form--reset .auth-actions {
  gap: 20px;
  margin-top: 24px;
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
    border-color var(--cn-transition);
}

.auth-button:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

.auth-button--primary {
  height: 50px;
  background: var(--cn-color-primary);
  color: #ffffff;
}

.auth-button--primary:hover:not(:disabled) {
  background: var(--cn-color-primary-hover);
}

.auth-button--primary:disabled {
  background: #f0f4f9;
  color: var(--cn-color-text-secondary);
  cursor: not-allowed;
}

.auth-button--secondary {
  height: 38px;
  background: var(--cn-color-surface);
  color: var(--cn-color-text-secondary);
}

.auth-button--secondary:hover {
  background: var(--cn-color-surface-muted);
  color: var(--cn-color-text);
}

.auth-button--outline {
  height: 38px;
  border-color: var(--cn-color-input-border);
  background: var(--cn-color-surface);
  color: var(--cn-color-text-secondary);
}

.auth-button--outline:hover {
  border-color: var(--cn-color-primary);
  color: var(--cn-color-primary);
}

.reset-steps {
  display: flex;
  align-items: center;
  gap: 16px;
  margin: 0 0 44px;
  color: var(--cn-color-primary-hover);
  font-size: var(--cn-font-size-md);
  font-weight: 600;
  letter-spacing: 0.3px;
}

.reset-steps__number {
  letter-spacing: 1px;
}

.auth-form__content {
  min-height: 250px;
}

.auth-hint {
  width: 100%;
  margin-top: 6px;
  font-size: var(--cn-font-size-base);
  line-height: 1.5;
}

.auth-hint--success {
  color: var(--cn-color-success);
}

.auth-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 34px;
  padding: 0 14px;
  margin-top: 2px;
  border: 0;
  border-radius: var(--cn-radius-sm);
  background: var(--cn-color-primary-soft);
  color: var(--cn-color-primary-hover);
  font-size: var(--cn-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition: background-color var(--cn-transition);
}

.auth-chip:hover {
  background: var(--cn-color-primary-soft-strong);
}

.auth-chip:focus-visible {
  outline: none;
  box-shadow: var(--cn-focus-ring);
}

@media (max-width: 560px) {
  .auth-title {
    font-size: 24px;
  }

  .auth-screen--login .auth-header {
    margin-bottom: 36px;
  }

  .auth-form__grid {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .auth-form__content {
    min-height: 0;
  }

  .login-captcha-slot {
    min-height: 0;
  }

  .login-options {
    margin-top: 4px;
  }
}
</style>
