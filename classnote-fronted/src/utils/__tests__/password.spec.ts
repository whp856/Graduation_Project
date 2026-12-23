import { describe, expect, it } from 'vitest'

import { evaluatePassword } from '../password'

describe('evaluatePassword', () => {
  it('evaluatePassword_四类字符且长度足够_返回有效且三级', () => {
    const result = evaluatePassword('Password123!')
    expect(result.valid).toBe(true)
    expect(result.lengthOk).toBe(true)
    expect(result.classCount).toBe(4)
    expect(result.level).toBe(3)
    expect(result.hint).toBe('密码强度符合要求')
  })

  it('evaluatePassword_仅两类字符_返回无效且提示补充类别', () => {
    const result = evaluatePassword('password123')
    expect(result.valid).toBe(false)
    expect(result.classCount).toBe(2)
    expect(result.level).toBe(1)
    expect(result.hint).toContain('还需补充 1 类字符')
  })

  it('evaluatePassword_长度边界_七位无效八位有效', () => {
    expect(evaluatePassword('Abc123!').valid).toBe(false)
    expect(evaluatePassword('Abc1234!').valid).toBe(true)
  })

  it('evaluatePassword_空密码_返回零级与默认提示', () => {
    const result = evaluatePassword('')
    expect(result.valid).toBe(false)
    expect(result.level).toBe(0)
    expect(result.hint).toContain('8~64 位')
  })
})
