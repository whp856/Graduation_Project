/// <reference types="vite/client" />
/// 环境变量配置 用于配置 API 模式、基础 URL、模拟场景等。
/// <reference types="msw/vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_MODE?: string
  readonly VITE_API_BASE?: string
  readonly VITE_MOCK_SCENARIO?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
