import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { handlers } from '../handlers'
import { resetMockState } from '../state'

interface Envelope<T = unknown> {
  code: number
  message: string
  data: T
  request_id: string
}

const API = `${window.location.origin}/api/v1`
const server = setupServer(...handlers)

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(() => resetMockState())
afterEach(() => {
  server.resetHandlers()
  vi.restoreAllMocks()
})
afterAll(() => server.close())

async function requestJson<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<{ status: number; body: Envelope<T> }> {
  const response = await fetch(`${API}${path}`, init)
  const body = (await response.json()) as Envelope<T>
  return { status: response.status, body }
}

function postJson<T = unknown>(
  path: string,
  payload: unknown,
  token?: string,
): Promise<{ status: number; body: Envelope<T> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  return requestJson<T>(path, { method: 'POST', headers, body: JSON.stringify(payload) })
}

function getJson<T = unknown>(
  path: string,
  token?: string,
): Promise<{ status: number; body: Envelope<T> }> {
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  return requestJson<T>(path, { method: 'GET', headers })
}

function extractCaptchaCode(image: string): string {
  const svg = atob(image.split(',')[1] ?? '')
  return Array.from(svg.matchAll(/>([A-Z0-9])<\/text>/g), (match) => match[1] ?? '').join('')
}

async function fetchCaptcha(): Promise<{ captchaId: string; captchaCode: string }> {
  const { body } = await getJson<{ captcha_id: string; captcha_image: string }>('/auth/captcha')
  return {
    captchaId: body.data.captcha_id,
    captchaCode: extractCaptchaCode(body.data.captcha_image),
  }
}

function findLoggedCode(keyword: string): string {
  const calls = vi.mocked(console.info).mock.calls.map((args) => String(args[0]))
  const line = calls.find((item) => item.includes(keyword)) ?? ''
  return line.match(/(\d{6})$/)?.[1] ?? ''
}

async function loginSeeded(username: string, password: string): Promise<string> {
  const { status, body } = await postJson<{ access_token: string }>('/auth/login', {
    username_or_email: username,
    password,
  })
  expect(status).toBe(200)
  return body.data.access_token
}

describe('auth mock', () => {
  it('authMock_注册登录全流程_返回双令牌并可获取当前用户', async () => {
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {})
    const captcha = await fetchCaptcha()
    expect(captcha.captchaCode).toHaveLength(4)

    const email = 'newbie@example.edu.cn'
    const emailCodeRes = await postJson<{ challenge_id: string; resend_cooldown_seconds: number }>(
      '/auth/email/code',
      { email, captcha_id: captcha.captchaId, captcha_code: captcha.captchaCode },
    )
    expect(emailCodeRes.status).toBe(200)
    expect(emailCodeRes.body.data.resend_cooldown_seconds).toBe(60)
    const emailCode = findLoggedCode('注册邮箱验证码')
    expect(emailCode).toMatch(/^\d{6}$/)

    const registerRes = await postJson<{ user: { id: number; role: string } }>('/auth/register', {
      username: 'newbie',
      nickname: '新同学',
      email,
      password: 'Password123!',
      confirm_password: 'Password123!',
      challenge_id: emailCodeRes.body.data.challenge_id,
      email_code: emailCode,
    })
    expect(registerRes.status).toBe(201)
    expect(registerRes.body.data.user.role).toBe('STUDENT')

    const loginRes = await postJson<{
      access_token: string
      token_type: string
      expires_in: number
      refresh_token: string
      user: { username: string; role: string }
    }>('/auth/login', { username_or_email: 'newbie', password: 'Password123!', remember_me: true })
    expect(loginRes.status).toBe(200)
    expect(loginRes.body.data.token_type).toBe('bearer')
    expect(loginRes.body.data.expires_in).toBe(1800)
    expect(loginRes.body.data.user.role).toBe('STUDENT')

    const meRes = await getJson<{ username: string; nickname: string; status: number }>(
      '/auth/me',
      loginRes.body.data.access_token,
    )
    expect(meRes.status).toBe(200)
    expect(meRes.body.data).toMatchObject({ username: 'newbie', nickname: '新同学', status: 1 })

    const refreshRes = await postJson<{ access_token: string; expires_in: number }>(
      '/auth/refresh',
      { refresh_token: loginRes.body.data.refresh_token },
    )
    expect(refreshRes.status).toBe(200)
    expect(refreshRes.body.data.access_token).toBeTruthy()

    const logoutRes = await postJson('/auth/logout', {}, loginRes.body.data.access_token)
    expect(logoutRes.status).toBe(200)
    expect(logoutRes.body.data).toBeNull()

    const meAfterLogout = await getJson('/auth/me', loginRes.body.data.access_token)
    expect(meAfterLogout.status).toBe(401)
    expect(meAfterLogout.body.code).toBe(10001)
    infoSpy.mockRestore()
  })

  it('authMock_注册弱密码_返回40016', async () => {
    const res = await postJson('/auth/register', {
      username: 'weakuser',
      nickname: '弱密码',
      email: 'weak@example.edu.cn',
      password: 'abc123',
      confirm_password: 'abc123',
      challenge_id: 'ch_reg_x',
      email_code: '123456',
    })
    expect(res.status).toBe(400)
    expect(res.body.code).toBe(40016)
  })

  it('authMock_注册缺少必填字段_返回42201', async () => {
    const res = await postJson('/auth/register', {})
    expect(res.status).toBe(422)
    expect(res.body.code).toBe(42201)
  })

  it('authMock_登录连续失败三次后_强制图形验证码并五次锁定', async () => {
    const attempt = (password: string, captcha?: { captchaId: string; captchaCode: string }) =>
      postJson<{ remaining_seconds?: number }>('/auth/login', {
        username_or_email: 'student02',
        password,
        ...(captcha ? { captcha_id: captcha.captchaId, captcha_code: captcha.captchaCode } : {}),
      })

    for (let index = 0; index < 3; index += 1) {
      const res = await attempt('wrong-password')
      expect(res.status).toBe(401)
      expect(res.body.code).toBe(10001)
    }
    const withoutCaptcha = await attempt('wrong-password')
    expect(withoutCaptcha.status).toBe(400)
    expect(withoutCaptcha.body.code).toBe(40014)

    const fourth = await attempt('wrong-password', await fetchCaptcha())
    expect(fourth.status).toBe(401)
    expect(fourth.body.code).toBe(10001)

    const fifth = await attempt('wrong-password', await fetchCaptcha())
    expect(fifth.status).toBe(401)
    expect(fifth.body.code).toBe(10002)
    expect(fifth.body.data.remaining_seconds ?? 0).toBeGreaterThan(0)

    const lockedCorrect = await attempt('Password123!')
    expect(lockedCorrect.status).toBe(401)
    expect(lockedCorrect.body.code).toBe(10002)
  })

  it('authMock_登录成功_清零失败次数', async () => {
    const wrong = () =>
      postJson('/auth/login', { username_or_email: 'student01', password: 'wrong-password' })
    await wrong()
    await wrong()
    expect((await loginSeeded('student01', 'Password123!')).length).toBeGreaterThan(0)
    const afterReset = await wrong()
    expect(afterReset.status).toBe(401)
    expect(afterReset.body.code).toBe(10001)
  })

  it('authMock_找回密码流程_重置后旧令牌失效', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const oldToken = await loginSeeded('student01', 'Password123!')
    const email = 'student01@example.edu.cn'
    const captcha = await fetchCaptcha()
    const requestRes = await postJson<{ challenge_id: string }>('/auth/password/reset/request', {
      email,
      captcha_id: captcha.captchaId,
      captcha_code: captcha.captchaCode,
    })
    expect(requestRes.status).toBe(200)
    const emailCode = findLoggedCode('重置密码邮箱验证码')
    const verifyRes = await postJson<{ reset_ticket: string }>('/auth/password/reset/verify', {
      email,
      challenge_id: requestRes.body.data.challenge_id,
      email_code: emailCode,
    })
    expect(verifyRes.status).toBe(200)
    const confirmRes = await postJson('/auth/password/reset/confirm', {
      reset_ticket: verifyRes.body.data.reset_ticket,
      new_password: 'NewPassword456!',
      confirm_password: 'NewPassword456!',
    })
    expect(confirmRes.status).toBe(200)
    expect(confirmRes.body.data).toBeNull()

    const meAfterReset = await getJson('/auth/me', oldToken)
    expect(meAfterReset.status).toBe(401)
    expect(meAfterReset.body.code).toBe(10001)
    const loginOld = await postJson('/auth/login', {
      username_or_email: 'student01',
      password: 'Password123!',
    })
    expect(loginOld.status).toBe(401)
    expect((await loginSeeded('student01', 'NewPassword456!')).length).toBeGreaterThan(0)
  })

  it('authMock_未注册接口_返回500错误', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await getJson<{ method: string; path: string }>('/not-exists')
    expect(res.status).toBe(500)
    expect(res.body.code).toBe(50000)
    expect(res.body.data).toMatchObject({ method: 'GET', path: '/api/v1/not-exists' })
  })

  it('authMock_登录参数缺失_返回42201', async () => {
    const res = await postJson('/auth/login', {})
    expect(res.status).toBe(422)
    expect(res.body.code).toBe(42201)
  })
})
