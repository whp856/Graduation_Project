export interface PasswordEvaluation {
  lengthOk: boolean
  classCount: number
  valid: boolean
  level: 0 | 1 | 2 | 3
  hint: string
}

const PASSWORD_RULES = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/]

function buildPasswordHint(password: string, lengthOk: boolean, classCount: number): string {
  if (!password) return '密码需 8~64 位，包含大写字母、小写字母、数字、特殊字符中的 3 类'
  if (!lengthOk) return '密码长度需为 8~64 位'
  if (classCount < 3) return `还需补充 ${3 - classCount} 类字符（大写 / 小写 / 数字 / 特殊字符）`
  return '密码强度符合要求'
}

export function evaluatePassword(password: string): PasswordEvaluation {
  const lengthOk = password.length >= 8 && password.length <= 64
  const classCount = PASSWORD_RULES.filter((rule) => rule.test(password)).length
  const valid = lengthOk && classCount >= 3
  let level: PasswordEvaluation['level'] = 0
  if (password.length > 0) {
    if (!valid) {
      level = 1
    } else {
      level = classCount === 4 && password.length >= 12 ? 3 : 2
    }
  }
  return {
    lengthOk,
    classCount,
    valid,
    level,
    hint: buildPasswordHint(password, lengthOk, classCount),
  }
}
