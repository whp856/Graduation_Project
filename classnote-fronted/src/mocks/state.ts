// 模拟状态：账户、会话、验证码与演示时钟。仅在 mock 模式使用，禁止接入真实数据。

export type UserRole = 'STUDENT' | 'ADMIN'
export type UserStatus = 0 | 1 | 2

export interface MockUser {
  id: number
  username: string
  nickname: string
  email: string
  password: string
  role: UserRole
  status: UserStatus
  emailVerified: boolean
  failedLoginAttempts: number
  lockedUntil: number | null
  avatarUrl: string | null
}

export interface MockSession {
  sid: string
  refreshToken: string
  userId: number
  expiresAt: number
  revoked: boolean
}

export interface MockCaptcha {
  code: string
  expiresAt: number
  used: boolean
}

export interface MockChallenge {
  id: string
  email: string
  purpose: 'register' | 'reset'
  code: string
  expiresAt: number
  used: boolean
}

export interface MockResetTicket {
  ticket: string
  email: string
  expiresAt: number
  used: boolean
}

export interface AccessTokenPayload {
  sub: number
  sid: string
  jti: string
  role: UserRole
  exp: number
}

export interface IssuedSession {
  accessToken: string
  refreshToken: string
}

export const MOCK_CONSTANTS = {
  PASSWORD_MIN_LENGTH: 8,
  PASSWORD_MAX_LENGTH: 64,
  PASSWORD_REQUIRED_CLASSES: 3,
  ACCESS_TOKEN_TTL_SECONDS: 30 * 60,
  REFRESH_TOKEN_TTL_SECONDS: 7 * 24 * 3600,
  REFRESH_TOKEN_REMEMBER_TTL_SECONDS: 30 * 24 * 3600,
  LOGIN_MAX_FAILED_ATTEMPTS: 5,
  LOGIN_LOCK_DURATION_SECONDS: 15 * 60,
  LOGIN_CAPTCHA_THRESHOLD: 3,
  CAPTCHA_TTL_SECONDS: 5 * 60,
  EMAIL_CODE_TTL_SECONDS: 10 * 60,
  EMAIL_CODE_RESEND_COOLDOWN_SECONDS: 60,
  RESET_TICKET_TTL_SECONDS: 5 * 60,
} as const

interface MockState {
  users: MockUser[]
  sessions: MockSession[]
  captchas: Map<string, MockCaptcha>
  challenges: Map<string, MockChallenge>
  resetTickets: Map<string, MockResetTicket>
  emailCooldowns: Map<string, number>
  revokedJtis: Set<string>
  nextUserId: number
  requestSeq: number
}

// 固定演示日为 2026-12-22（Asia/Shanghai），启动后按真实时间推进。
const DEMO_START_AT = new Date('2026-12-22T09:00:00+08:00').getTime()
const bootAt = Date.now()

function createSeedUsers(): MockUser[] {
  const studentBase = {
    password: 'Password123!',
    role: 'STUDENT' as const,
    status: 1 as const,
    emailVerified: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    avatarUrl: null,
  }
  return [
    {
      ...studentBase,
      id: 1042,
      username: 'student01',
      nickname: '林同学',
      email: 'student01@example.edu.cn',
    },
    {
      ...studentBase,
      id: 1126,
      username: 'student02',
      nickname: '陈同学',
      email: 'student02@example.edu.cn',
    },
    {
      ...studentBase,
      id: 3,
      username: 'admin',
      nickname: '系统管理员',
      email: 'admin@example.edu.cn',
      password: 'Admin123!',
      role: 'ADMIN',
    },
  ]
}

function createInitialState(): MockState {
  return {
    users: createSeedUsers(),
    sessions: [],
    captchas: new Map(),
    challenges: new Map(),
    resetTickets: new Map(),
    emailCooldowns: new Map(),
    revokedJtis: new Set(),
    nextUserId: 2001,
    requestSeq: 0,
  }
}

let state = createInitialState()

export function resetMockState(): void {
  state = createInitialState()
}

export function now(): number {
  return DEMO_START_AT + (Date.now() - bootAt)
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('')
}

export function nextId(prefix: string): string {
  return `${prefix}_${randomHex(4)}`
}

export function nextRequestId(): string {
  state.requestSeq += 1
  return `mock-req-${String(state.requestSeq).padStart(4, '0')}`
}

function encodeBase64Url(value: object): string {
  const encoded = btoa(JSON.stringify(value))
  return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function decodeBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=')
  return atob(padded)
}

export function issueAccessToken(user: MockUser, sid: string): string {
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' })
  const payload = encodeBase64Url({
    sub: user.id,
    sid,
    jti: nextId('jti'),
    role: user.role,
    exp: Math.floor(now() / 1000) + MOCK_CONSTANTS.ACCESS_TOKEN_TTL_SECONDS,
  })
  return `${header}.${payload}.mock-signature`
}

function decodeAccessToken(token: string): AccessTokenPayload | null {
  const parts = token.split('.')
  const payloadPart = parts[1]
  if (parts.length !== 3 || !payloadPart) return null
  try {
    const payload = JSON.parse(decodeBase64Url(payloadPart)) as Partial<AccessTokenPayload>
    const valid =
      typeof payload.sub === 'number' &&
      typeof payload.sid === 'string' &&
      typeof payload.jti === 'string' &&
      typeof payload.exp === 'number' &&
      (payload.role === 'STUDENT' || payload.role === 'ADMIN')
    return valid ? (payload as AccessTokenPayload) : null
  } catch {
    return null
  }
}

export type AccessCheck =
  | { valid: true; user: MockUser; payload: AccessTokenPayload }
  | { valid: false; status: 401 | 403; code: 10001 | 10007; message: string }

export function verifyAccessToken(token: string): AccessCheck {
  const payload = decodeAccessToken(token)
  if (!payload) {
    return { valid: false, status: 401, code: 10001, message: '登录状态无效或已过期' }
  }
  if (payload.exp * 1000 <= now() || state.revokedJtis.has(payload.jti)) {
    return { valid: false, status: 401, code: 10001, message: '登录状态无效或已过期' }
  }
  const user = state.users.find((item) => item.id === payload.sub)
  if (!user) {
    return { valid: false, status: 401, code: 10001, message: '登录状态无效或已过期' }
  }
  if (user.status !== 1) {
    return {
      valid: false,
      status: 403,
      code: 10007,
      message: user.status === 2 ? '账号已注销，无法恢复' : '账号已被禁用，请联系管理员',
    }
  }
  const session = state.sessions.find((item) => item.sid === payload.sid && item.userId === user.id)
  if (!session || session.revoked) {
    return { valid: false, status: 401, code: 10001, message: '登录状态已失效' }
  }
  return { valid: true, user, payload }
}

export function createSession(user: MockUser, rememberMe: boolean): IssuedSession {
  const sid = nextId('sid')
  const refreshToken = `mock-refresh-${randomHex(32)}`
  const ttlSeconds = rememberMe
    ? MOCK_CONSTANTS.REFRESH_TOKEN_REMEMBER_TTL_SECONDS
    : MOCK_CONSTANTS.REFRESH_TOKEN_TTL_SECONDS
  state.sessions.push({
    sid,
    refreshToken,
    userId: user.id,
    expiresAt: now() + ttlSeconds * 1000,
    revoked: false,
  })
  return { accessToken: issueAccessToken(user, sid), refreshToken }
}

export function findSessionByRefreshToken(refreshToken: string): MockSession | undefined {
  return state.sessions.find((session) => session.refreshToken === refreshToken)
}

export function revokeSessionBySid(sid: string): void {
  state.sessions.forEach((session) => {
    if (session.sid === sid) session.revoked = true
  })
}

export function revokeSessionsByUserId(userId: number): void {
  state.sessions.forEach((session) => {
    if (session.userId === userId) session.revoked = true
  })
}

export function revokeAccessTokenJti(jti: string): void {
  state.revokedJtis.add(jti)
}

export function findUserByIdentifier(identifier: string): MockUser | undefined {
  const normalized = identifier.trim().toLowerCase()
  return state.users.find(
    (user) => user.username.toLowerCase() === normalized || user.email.toLowerCase() === normalized,
  )
}

export function findUserById(userId: number): MockUser | undefined {
  return state.users.find((user) => user.id === userId)
}

export function findUserByUsername(username: string): MockUser | undefined {
  const normalized = username.trim().toLowerCase()
  return state.users.find((user) => user.username.toLowerCase() === normalized)
}

export function findUserByEmail(email: string): MockUser | undefined {
  const normalized = email.trim().toLowerCase()
  return state.users.find((user) => user.email.toLowerCase() === normalized)
}

export function createUser(input: {
  username: string
  nickname: string
  email: string
  password: string
}): MockUser {
  const user: MockUser = {
    id: state.nextUserId,
    username: input.username,
    nickname: input.nickname,
    email: input.email,
    password: input.password,
    role: 'STUDENT',
    status: 1,
    emailVerified: true,
    failedLoginAttempts: 0,
    lockedUntil: null,
    avatarUrl: null,
  }
  state.nextUserId += 1
  state.users.push(user)
  return user
}

export function saveCaptcha(id: string, code: string): void {
  state.captchas.set(id, {
    code,
    expiresAt: now() + MOCK_CONSTANTS.CAPTCHA_TTL_SECONDS * 1000,
    used: false,
  })
}

export function consumeCaptcha(
  id: string | null | undefined,
  code: string | null | undefined,
): boolean {
  if (!id || !code) return false
  const entry = state.captchas.get(id)
  if (!entry || entry.used || entry.expiresAt <= now()) return false
  if (entry.code.toLowerCase() !== code.trim().toLowerCase()) return false
  entry.used = true
  return true
}

export function saveChallenge(challenge: MockChallenge): void {
  state.challenges.set(challenge.id, challenge)
}

export function verifyChallenge(
  id: string | null | undefined,
  email: string,
  purpose: MockChallenge['purpose'],
  code: string | null | undefined,
): MockChallenge | null {
  if (!id || !code) return null
  const challenge = state.challenges.get(id)
  if (!challenge || challenge.used || challenge.purpose !== purpose) return null
  if (challenge.email.toLowerCase() !== email.trim().toLowerCase()) return null
  if (challenge.expiresAt <= now() || challenge.code !== code.trim()) return null
  return challenge
}

export function markChallengeUsed(id: string): void {
  const challenge = state.challenges.get(id)
  if (challenge) challenge.used = true
}

export function invalidateChallenges(email: string, purpose: MockChallenge['purpose']): void {
  const normalized = email.trim().toLowerCase()
  state.challenges.forEach((challenge) => {
    if (challenge.email.toLowerCase() === normalized && challenge.purpose === purpose) {
      challenge.used = true
    }
  })
}

export function getEmailCooldown(email: string): number {
  return state.emailCooldowns.get(email.trim().toLowerCase()) ?? 0
}

export function setEmailCooldown(email: string, until: number): void {
  state.emailCooldowns.set(email.trim().toLowerCase(), until)
}

export function saveResetTicket(ticket: MockResetTicket): void {
  state.resetTickets.set(ticket.ticket, ticket)
}

export function consumeResetTicket(ticketId: string): MockResetTicket | null {
  const ticket = state.resetTickets.get(ticketId)
  if (!ticket || ticket.used || ticket.expiresAt <= now()) return null
  ticket.used = true
  return ticket
}
