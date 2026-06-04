/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  readonly VITE_TV_COLLECTOR_API_URL?: string
  readonly VITE_AUTH_ONLY_FRONTEND_PORTS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
