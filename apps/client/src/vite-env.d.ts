/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID: string
  readonly VITE_API_URL?: string
  readonly VITE_GOOGLE_CALLBACK_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initCodeClient(options: {
            client_id: string
            scope: string
            ux_mode: 'popup'
            state: string
            callback: (response: { code?: string; state?: string; error?: string; error_description?: string }) => void
          }): { requestCode(): void }
        }
      }
    }
  }
}

export {}
