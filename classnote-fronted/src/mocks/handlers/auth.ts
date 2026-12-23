import { http } from 'msw'

import {
  MOCK_CONSTANTS,
  consumeCaptcha,
  consumeResetTicket,
  createSession,
  createUser,
  findSessionByRefreshToken,
  findUserByEmail,
  findUserById,
  findUserByIdentifier,
  findUserByUsername,
  getEmailCooldown,
  invalidateChallenges,
  issueAccessToken,
  markChallengeUsed,
  nextId,
  now,
  revokeAccessTokenJti,
  revokeSessionBySid,
  revokeSessionsByUserId,
  saveCaptcha,
  saveChallenge,
  saveResetTicket,
  setEmailCooldown,
  verifyAccessToken,
  verifyChallenge,
  type AccessTokenPayload,
  type MockUser,
} from '../state'
import { fail, ok } from '../response'

const CAPTCHA_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const CAPTCHA_COLORS = ['#1e3a8a', '#0f766e', '#b45309', '#7c2d12', '#6d28d9', '#be123c', '#0f172a']
const CAPTCHA_FONTS = ['Georgia, serif', 'Verdana, sans-serif', 'Courier, monospace']
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PASSWORD_RULES = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]
const PASSWORD_WEAK_MESSAGE =
  '密码需为 8~64 位，且至少包含大写字母、小写字母、数字、特殊字符中的 3 类'

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function isStrongPassword(password: string): boolean {
  const { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_REQUIRED_CLASSES } = MOCK_CONSTANTS
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) return false
  const classCount = PASSWORD_RULES.filter((rule) => rule.test(password)).length
  return classCount >= PASSWORD_REQUIRED_CLASSES
}

function generateCaptchaCode(): string {
  let code = ''
  for (let index = 0; index < 4; index += 1) {
    code += CAPTCHA_CHARS.charAt(Math.floor(Math.random() * CAPTCHA_CHARS.length))
  }
  return code
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function randomInt(min: number, max: number): number {
  return Math.floor(randomBetween(min, max + 1))
}

function pickCaptchaColor(): string {
  return CAPTCHA_COLORS[Math.floor(Math.random() * CAPTCHA_COLORS.length)] ?? '#0f172a'
}

function pickCaptchaFont(): string {
  return CAPTCHA_FONTS[Math.floor(Math.random() * CAPTCHA_FONTS.length)] ?? 'Georgia, serif'
}

function renderCaptchaChar(char: string, index: number): string {
  const x = 15 + index * 25 + randomBetween(-3, 3)
  const y = 29 + randomBetween(-4, 4)
  const angle = randomBetween(-28, 28).toFixed(1)
  const skew = randomBetween(-12, 12).toFixed(1)
  const size = randomInt(21, 27)
  return (
    `<text x="0" y="0" font-size="${size}" font-family="${pickCaptchaFont()}" font-weight="700" fill="${pickCaptchaColor()}" ` +
    `transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle}) skewX(${skew})">${char}</text>`
  )
}

function renderCaptchaLine(): string {
  const x1 = randomBetween(-6, 28).toFixed(1)
  const y1 = randomBetween(4, 36).toFixed(1)
  const x2 = randomBetween(92, 126).toFixed(1)
  const y2 = randomBetween(4, 36).toFixed(1)
  const cx1 = randomBetween(20, 60).toFixed(1)
  const cy1 = randomBetween(-6, 46).toFixed(1)
  const cx2 = randomBetween(60, 100).toFixed(1)
  const cy2 = randomBetween(-6, 46).toFixed(1)
  const width = randomBetween(1, 1.9).toFixed(1)
  const opacity = randomBetween(0.3, 0.55).toFixed(2)
  return `<path d="M${x1} ${y1} C${cx1} ${cy1} ${cx2} ${cy2} ${x2} ${y2}" fill="none" stroke="${pickCaptchaColor()}" stroke-width="${width}" stroke-opacity="${opacity}" stroke-linecap="round"/>`
}

function renderCaptchaDot(): string {
  const cx = randomBetween(0, 120).toFixed(1)
  const cy = randomBetween(0, 40).toFixed(1)
  const r = randomBetween(0.6, 1.5).toFixed(1)
  const opacity = randomBetween(0.25, 0.55).toFixed(2)
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${pickCaptchaColor()}" fill-opacity="${opacity}"/>`
}

function renderCaptchaSvg(code: string): string {
  const seed = randomInt(1, 9999)
  const chars = code.split('').map(renderCaptchaChar).join('')
  const lines = Array.from({ length: 4 }, renderCaptchaLine).join('')
  const dots = Array.from({ length: 30 }, renderCaptchaDot).join('')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40" role="img" aria-label="captcha">' +
    '<defs>' +
    '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#eef4ff"/><stop offset="1" stop-color="#f8fafc"/>' +
    '</linearGradient>' +
    `<filter id="warp" x="-10%" y="-20%" width="120%" height="140%">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.03 0.08" numOctaves="1" seed="${seed}" result="noise"/>` +
    '<feDisplacementMap in="SourceGraphic" in2="noise" scale="3" xChannelSelector="R" yChannelSelector="G"/>' +
    '</filter>' +
    '</defs>' +
    '<rect width="120" height="40" fill="url(#bg)"/>' +
    `<g>${dots}</g>` +
    `<g filter="url(#warp)">${chars}</g>` +
    `<g>${lines}</g>` +
    '</svg>'
  )
}

function generateEmailCode(): string {
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')
}

function readBearerToken(request: Request): string | null {
  const header = request.headers.get('Authorization')
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

type AuthResult =
  { ok: true; user: MockUser; payload: AccessTokenPayload } | { ok: false; response: Response }

function requireAuth(request: Request): AuthResult {
  const token = readBearerToken(request)
  if (!token) return { ok: false, response: fail(401, 10001, '未登录或登录已过期') }
  const result = verifyAccessToken(token)
  if (!result.valid) {
    return { ok: false, response: fail(result.status, result.code, result.message) }
  }
  return { ok: true, user: result.user, payload: result.payload }
}

function checkUserStatus(user: MockUser): Response | null {
  if (user.status === 1) return null
  const message = user.status === 2 ? '账号已注销，无法恢复' : '账号已被禁用，请联系管理员'
  return fail(403, 10007, message)
}

function checkLock(user: MockUser): Response | null {
  if (user.lockedUntil === null || user.lockedUntil <= now()) return null
  const remainingSeconds = Math.ceil((user.lockedUntil - now()) / 1000)
  return fail(401, 10002, '连续登录失败次数过多，账户已临时锁定', {
    remaining_seconds: remainingSeconds,
  })
}

function handleLoginFailure(user: MockUser): Response {
  user.failedLoginAttempts += 1
  if (user.failedLoginAttempts >= MOCK_CONSTANTS.LOGIN_MAX_FAILED_ATTEMPTS) {
    user.lockedUntil = now() + MOCK_CONSTANTS.LOGIN_LOCK_DURATION_SECONDS * 1000
    return fail(401, 10002, '连续登录失败次数过多，账户已临时锁定', {
      remaining_seconds: MOCK_CONSTANTS.LOGIN_LOCK_DURATION_SECONDS,
    })
  }
  return fail(401, 10001, '用户名或密码错误')
}

function checkEmailCooldown(email: string): Response | null {
  const cooldownUntil = getEmailCooldown(email)
  if (cooldownUntil <= now()) return null
  const remainingSeconds = Math.ceil((cooldownUntil - now()) / 1000)
  return fail(409, 40907, `验证码发送过于频繁，请 ${remainingSeconds} 秒后重试`, {
    resend_cooldown_seconds: remainingSeconds,
  })
}

interface RegisterInput {
  username: string
  nickname: string
  email: string
  password: string
  confirmPassword: string
  challengeId: string
  emailCode: string
}

function parseRegisterBody(
  body: Record<string, unknown>,
): { input: RegisterInput } | { response: Response } {
  const username = asString(body.username)?.trim()
  const nickname = asString(body.nickname)?.trim()
  const email = asString(body.email)?.trim().toLowerCase()
  const password = asString(body.password)
  const confirmPassword = asString(body.confirm_password)
  const challengeId = asString(body.challenge_id)
  const emailCode = asString(body.email_code)?.trim()
  if (
    !username ||
    !nickname ||
    !email ||
    !password ||
    !confirmPassword ||
    !challengeId ||
    !emailCode
  ) {
    return { response: fail(422, 42201, '缺少必填字段') }
  }
  if (!EMAIL_PATTERN.test(email)) return { response: fail(422, 42201, '邮箱格式不正确') }
  return { input: { username, nickname, email, password, confirmPassword, challengeId, emailCode } }
}

function issueResetChallenge(email: string, challengeId: string): void {
  const user = findUserByEmail(email)
  if (!user) return
  invalidateChallenges(email, 'reset')
  const code = generateEmailCode()
  saveChallenge({
    id: challengeId,
    email,
    purpose: 'reset',
    code,
    expiresAt: now() + MOCK_CONSTANTS.EMAIL_CODE_TTL_SECONDS * 1000,
    used: false,
  })
  setEmailCooldown(email, now() + MOCK_CONSTANTS.EMAIL_CODE_RESEND_COOLDOWN_SECONDS * 1000)
  console.info(`[MSW] 重置密码邮箱验证码（${email}）：${code}`)
}

const captchaHandler = http.get('/api/v1/auth/captcha', () => {
  const captchaId = nextId('cap')
  const code = generateCaptchaCode()
  saveCaptcha(captchaId, code)
  console.info(`[MSW] 图形验证码：${code}`)
  const image = `data:image/svg+xml;base64,${btoa(renderCaptchaSvg(code))}`
  return ok({
    captcha_id: captchaId,
    captcha_image: image,
    expires_in: MOCK_CONSTANTS.CAPTCHA_TTL_SECONDS,
  })
})

const emailCodeHandler = http.post('/api/v1/auth/email/code', async ({ request }) => {
  const body = await readJsonBody(request)
  if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
  const email = asString(body.email)?.trim().toLowerCase()
  const captchaId = asString(body.captcha_id)
  const captchaCode = asString(body.captcha_code)
  if (!email || !captchaId || !captchaCode) {
    return fail(422, 42201, '缺少 email、captcha_id 或 captcha_code')
  }
  if (!EMAIL_PATTERN.test(email)) return fail(422, 42201, '邮箱格式不正确')
  if (!consumeCaptcha(captchaId, captchaCode)) return fail(400, 40014, '图形验证码错误或已过期')
  const cooldownResponse = checkEmailCooldown(email)
  if (cooldownResponse) return cooldownResponse
  invalidateChallenges(email, 'register')
  const challengeId = nextId('ch_reg')
  const code = generateEmailCode()
  saveChallenge({
    id: challengeId,
    email,
    purpose: 'register',
    code,
    expiresAt: now() + MOCK_CONSTANTS.EMAIL_CODE_TTL_SECONDS * 1000,
    used: false,
  })
  setEmailCooldown(email, now() + MOCK_CONSTANTS.EMAIL_CODE_RESEND_COOLDOWN_SECONDS * 1000)
  console.info(`[MSW] 注册邮箱验证码（${email}）：${code}`)
  return ok({
    challenge_id: challengeId,
    resend_cooldown_seconds: MOCK_CONSTANTS.EMAIL_CODE_RESEND_COOLDOWN_SECONDS,
  })
})

const registerHandler = http.post('/api/v1/auth/register', async ({ request }) => {
  const body = await readJsonBody(request)
  if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
  const parsed = parseRegisterBody(body)
  if ('response' in parsed) return parsed.response
  const { input } = parsed
  if (!isStrongPassword(input.password)) return fail(400, 40016, PASSWORD_WEAK_MESSAGE)
  if (input.password !== input.confirmPassword) {
    return fail(422, 42201, '两次输入的密码不一致')
  }
  if (findUserByUsername(input.username) || findUserByEmail(input.email)) {
    return fail(409, 40908, '用户名或邮箱已被占用')
  }
  const challenge = verifyChallenge(input.challengeId, input.email, 'register', input.emailCode)
  if (!challenge) return fail(400, 40015, '邮箱验证码错误或已过期')
  markChallengeUsed(input.challengeId)
  const user = createUser({
    username: input.username,
    nickname: input.nickname,
    email: input.email,
    password: input.password,
  })
  return ok(
    {
      user: {
        id: user.id,
        nickname: user.nickname,
        username: user.username,
        email: user.email,
        role: user.role,
        email_verified: user.emailVerified,
      },
    },
    201,
  )
})

const loginHandler = http.post('/api/v1/auth/login', async ({ request }) => {
  const body = await readJsonBody(request)
  if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
  const identifier = asString(body.username_or_email)?.trim()
  const password = asString(body.password)
  if (!identifier || !password) return fail(422, 42201, '请输入用户名或邮箱与密码')
  const user = findUserByIdentifier(identifier)
  if (!user) return fail(401, 10001, '用户名或密码错误')
  const blocked = checkUserStatus(user) ?? checkLock(user)
  if (blocked) return blocked
  const needCaptcha = user.failedLoginAttempts >= MOCK_CONSTANTS.LOGIN_CAPTCHA_THRESHOLD
  if (needCaptcha && !consumeCaptcha(asString(body.captcha_id), asString(body.captcha_code))) {
    return fail(400, 40014, '图形验证码错误或已过期')
  }
  if (user.password !== password) return handleLoginFailure(user)
  user.failedLoginAttempts = 0
  user.lockedUntil = null
  const session = createSession(user, body.remember_me === true)
  return ok({
    access_token: session.accessToken,
    token_type: 'bearer',
    expires_in: MOCK_CONSTANTS.ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: session.refreshToken,
    user: { id: user.id, username: user.username, role: user.role },
  })
})

const refreshHandler = http.post('/api/v1/auth/refresh', async ({ request }) => {
  const body = await readJsonBody(request)
  const refreshToken = body ? asString(body.refresh_token)?.trim() : null
  if (!refreshToken) return fail(422, 42201, '缺少 refresh_token')
  const session = findSessionByRefreshToken(refreshToken)
  if (!session || session.revoked || session.expiresAt <= now()) {
    return fail(401, 10005, '刷新令牌无效或已过期')
  }
  const user = findUserById(session.userId)
  if (!user) return fail(401, 10005, '刷新令牌无效或已过期')
  const blocked = checkUserStatus(user)
  if (blocked) {
    revokeSessionsByUserId(user.id)
    return blocked
  }
  return ok({
    access_token: issueAccessToken(user, session.sid),
    token_type: 'bearer',
    expires_in: MOCK_CONSTANTS.ACCESS_TOKEN_TTL_SECONDS,
  })
})

const meHandler = http.get('/api/v1/auth/me', ({ request }) => {
  const auth = requireAuth(request)
  if (!auth.ok) return auth.response
  const { user } = auth
  return ok({
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    email: user.email,
    avatar_url: user.avatarUrl,
    role: user.role,
    status: user.status,
    email_verified: user.emailVerified,
  })
})

const logoutHandler = http.post('/api/v1/auth/logout', ({ request }) => {
  const auth = requireAuth(request)
  if (!auth.ok) return auth.response
  revokeSessionBySid(auth.payload.sid)
  revokeAccessTokenJti(auth.payload.jti)
  return ok(null)
})

const resetRequestHandler = http.post(
  '/api/v1/auth/password/reset/request',
  async ({ request }) => {
    const body = await readJsonBody(request)
    if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
    const email = asString(body.email)?.trim().toLowerCase()
    const captchaId = asString(body.captcha_id)
    const captchaCode = asString(body.captcha_code)
    if (!email || !captchaId || !captchaCode) {
      return fail(422, 42201, '缺少 email、captcha_id 或 captcha_code')
    }
    if (!EMAIL_PATTERN.test(email)) return fail(422, 42201, '邮箱格式不正确')
    if (!consumeCaptcha(captchaId, captchaCode)) return fail(400, 40014, '图形验证码错误或已过期')
    const cooldownResponse = checkEmailCooldown(email)
    if (cooldownResponse) return cooldownResponse
    const challengeId = nextId('ch_reset')
    issueResetChallenge(email, challengeId)
    return ok({
      challenge_id: challengeId,
      resend_cooldown_seconds: MOCK_CONSTANTS.EMAIL_CODE_RESEND_COOLDOWN_SECONDS,
    })
  },
)

const resetVerifyHandler = http.post('/api/v1/auth/password/reset/verify', async ({ request }) => {
  const body = await readJsonBody(request)
  if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
  const email = asString(body.email)?.trim().toLowerCase()
  const challengeId = asString(body.challenge_id)
  const emailCode = asString(body.email_code)?.trim()
  if (!email || !challengeId || !emailCode) {
    return fail(422, 42201, '缺少 email、challenge_id 或 email_code')
  }
  const challenge = verifyChallenge(challengeId, email, 'reset', emailCode)
  if (!challenge) return fail(400, 40015, '邮箱验证码错误或已过期')
  markChallengeUsed(challengeId)
  const ticket = nextId('rt')
  saveResetTicket({
    ticket,
    email,
    expiresAt: now() + MOCK_CONSTANTS.RESET_TICKET_TTL_SECONDS * 1000,
    used: false,
  })
  return ok({ reset_ticket: ticket, expires_in: MOCK_CONSTANTS.RESET_TICKET_TTL_SECONDS })
})

const resetConfirmHandler = http.post(
  '/api/v1/auth/password/reset/confirm',
  async ({ request }) => {
    const body = await readJsonBody(request)
    if (!body) return fail(422, 42201, '请求体必须为 JSON 对象')
    const ticketId = asString(body.reset_ticket)?.trim()
    const newPassword = asString(body.new_password)
    const confirmPassword = asString(body.confirm_password)
    if (!ticketId || !newPassword || !confirmPassword) {
      return fail(422, 42201, '缺少 reset_ticket、new_password 或 confirm_password')
    }
    if (!isStrongPassword(newPassword)) return fail(400, 40016, PASSWORD_WEAK_MESSAGE)
    if (newPassword !== confirmPassword) return fail(422, 42201, '两次输入的密码不一致')
    const ticket = consumeResetTicket(ticketId)
    if (!ticket) return fail(400, 40015, '重置票据无效或已过期')
    const user = findUserByEmail(ticket.email)
    if (!user) return fail(400, 40015, '重置票据无效或已过期')
    user.password = newPassword
    user.failedLoginAttempts = 0
    user.lockedUntil = null
    revokeSessionsByUserId(user.id)
    return ok(null)
  },
)

export const authHandlers = [
  captchaHandler,
  emailCodeHandler,
  registerHandler,
  loginHandler,
  refreshHandler,
  meHandler,
  logoutHandler,
  resetRequestHandler,
  resetVerifyHandler,
  resetConfirmHandler,
]
