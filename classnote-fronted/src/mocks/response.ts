import { HttpResponse, type JsonBodyType } from 'msw'

import { nextRequestId } from './state'

// 统一响应信封：{ code, message, data, request_id }
export function ok(data: JsonBodyType, status = 200, message = 'ok'): Response {
  return HttpResponse.json({ code: 0, message, data, request_id: nextRequestId() }, { status })
}

export function fail(
  status: number,
  code: number,
  message: string,
  data: JsonBodyType = null,
): Response {
  return HttpResponse.json({ code, message, data, request_id: nextRequestId() }, { status })
}
