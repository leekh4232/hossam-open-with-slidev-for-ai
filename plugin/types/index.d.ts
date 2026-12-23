export type Deck = { file: string; theme: string; deck: boolean }
export type Opened = { file: string; url: string; ready: boolean }
export type View = {
  folder: string
  decks: Deck[]
  open: Opened[]
  partial: boolean
  query: string
  busy: Record<string, string>
  jobs: number
  note: string
  confirm: { file: string; format: string } | null
  plugin: { version: string; update: string }
}

declare module 'claude-code' {
  interface PluginState {
    'slidev-for-ai': { view: Shaped<View> }
  }
}
