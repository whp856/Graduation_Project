import { api } from './http'
import type {
  CaptchaResponse,
  EmailCodePayload,
  EmailCodeResponse,
  LoginPayload,
  LoginResponse,
  RegisterPayload,
  RegisterResponse,
  ResetConfirmPayload,
  ResetRequestPayload,
  ResetRequestResponse,
  ResetVerifyPayload,
  ResetVerifyResponse,
  UserProfile,
} from '@/types/auth'

export function getCaptcha(): Promise<CaptchaResponse> {
  return api.get<CaptchaResponse>('/auth/captcha')
}

export function sendEmailCode(payload: EmailCodePayload): Promise<EmailCodeResponse> {
  return api.post<EmailCodeResponse>('/auth/email/code', payload)
}

export function register(payload: RegisterPayload): Promise<RegisterResponse> {
  return api.post<RegisterResponse>('/auth/register', payload)
}

export function login(payload: LoginPayload): Promise<LoginResponse> {
  return api.post<LoginResponse>('/auth/login', payload)
}

export function getMe(): Promise<UserProfile> {
  return api.get<UserProfile>('/auth/me')
}

export function logout(): Promise<null> {
  return api.post<null>('/auth/logout')
}

export function requestPasswordReset(payload: ResetRequestPayload): Promise<ResetRequestResponse> {
  return api.post<ResetRequestResponse>('/auth/password/reset/request', payload)
}

export function verifyPasswordReset(payload: ResetVerifyPayload): Promise<ResetVerifyResponse> {
  return api.post<ResetVerifyResponse>('/auth/password/reset/verify', payload)
}

export function confirmPasswordReset(payload: ResetConfirmPayload): Promise<null> {
  return api.post<null>('/auth/password/reset/confirm', payload)
}
