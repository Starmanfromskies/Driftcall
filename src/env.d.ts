interface Window {
  drift: {
    sources(): Promise<{ id: string; name: string; thumbnail: string }[]>
    select(id: string, audio: boolean): Promise<void>
    save(name: string, base64: string): Promise<boolean>
    open(url: string): Promise<void>
    init(): Promise<{ version: string; token: string; invite: string }>
    session(token: string): Promise<void>
    copy(text: string): Promise<void>
    check(): Promise<string | null>
    upgrade(): Promise<void>
    progress(cb: (percent: number) => void): () => void
    chrome(action: string): void
    notify(title: string, body: string): void
  }
}
