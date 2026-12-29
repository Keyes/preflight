import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'

// Fixed, because the browser keeps settings and camera positions per address: another port would start without them, so never change it.
// Not the server's usual 3001, so the app and a development server can run side by side.
const PORT = 47321
const ORIGIN = `http://127.0.0.1:${PORT}`

/** The page saves a change half a second after it is made; the window stays, hidden, for this long after it is closed. */
const LAST_SAVE_MS = 1500

let window: BrowserWindow | undefined

function openWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    webPreferences: { backgroundThrottling: false, preload: join(import.meta.dirname, 'preload.cjs') },
  })
  window = win

  // The window only ever shows the app: links open in the browser, and a file dropped beside an upload field does nothing.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => {
    if (new URL(event.url).origin !== ORIGIN) event.preventDefault()
  })

  let closing = false
  win.on('close', (event) => {
    if (closing) return
    event.preventDefault()
    win.hide()
    setTimeout(() => {
      closing = true
      win.close()
    }, LAST_SAVE_MS)
  })

  return win.loadURL(ORIGIN)
}

async function start() {
  await app.whenReady()
  process.env.PORT = String(PORT)
  process.env.HOST = '127.0.0.1'
  process.env.VENUES_DIR = join(app.getPath('userData'), 'venues')
  // shortcut: the server shares the app's main process, so drawing a large rider page can freeze the window for a moment;
  // move it to a process of its own if that gets in the way
  await import('../../server/src/index.js') // reads the environment set above, and resolves once it listens
  ipcMain.handle('print-to-pdf', (event) => event.sender.printToPDF({ preferCSSPageSize: true, printBackground: true }))
  await openWindow()
}

// One app at a time: a second start brings the first one's window forward.
if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore()
    window?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  start().catch((err: NodeJS.ErrnoException) => {
    console.error(err)
    const reason = err.code === 'EADDRINUSE' ? `Another program is using port ${PORT}. Close it and start pre(f)light again.` : String(err.stack ?? err)
    dialog.showErrorBox('pre(f)light could not start', reason)
    app.exit(1)
  })
} else {
  app.quit()
}
