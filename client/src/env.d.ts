declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}

/** What the desktop app adds to the page (desktop/src/preload.ts). */
interface Window {
  preflightDesktop?: { printToPdf: () => Promise<Uint8Array<ArrayBuffer>> }
}
