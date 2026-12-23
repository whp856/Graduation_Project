export type UserRole = 'STUDENT' | 'ADMIN'

export interface CaptchaResponse {
  captcha_id: string
  captcha_image: string
  expires_in: number
}

export interface EmailCodePayload {
  email: string
  captcha_id: string
  captcha_code: string
}

export interface EmailCodeResponse {
  challenge_id: string
  resend_cooldown_seconds: number
}

export interface RegisterPayload {
  username: string
  nickname: string
  email: string
  password: string
  confirm_password: string
  challenge_id: string
  email_code: string
}

export interface UserSummary {
  id: number
  username: string
  nickname?: string
  email?: string
  role: UserRole
  email_verified?: boolean
}

export interface RegisterResponse {
  user: UserSummary
}

export interface LoginPayload {
  username_or_email: string
  password: string
  remember_me?: boolean
  captcha_id?: string
  captcha_code?: string
}

export interface LoginResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token: string
  user: {
    id: number
    username: string
    role: UserRole
  }
}

export interface UserProfile {
  id: number
  username: string
  nickname: string
  email: string
  avatar_url: string | null
  role: UserRole
  status: number
  email_verified: boolean
}

export interface ResetRequestPayload {
  email: string
  captcha_id: string
  captcha_code: string
}

export interface ResetRequestResponse {
  challenge_id: string
  resend_cooldown_seconds: number
}

export interface ResetVerifyPayload {
  email: string
  challenge_id: string
  email_code: string
}

export interface ResetVerifyResponse {
  reset_ticket: string
  expires_in: number
}

export interface ResetConfirmPayload {
  reset_ticket: string
  new_password: string
  confirm_password: string
}
