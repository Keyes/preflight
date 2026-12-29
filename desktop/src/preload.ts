import { contextBridge, ipcRenderer } from 'electron'

// The one thing the page can ask of the app (typed in client/src/env.d.ts): its print pages as a PDF, on the paper sizes their
// CSS asks for. Electron's own print window has no preview and prints everything on the printer's paper.
contextBridge.exposeInMainWorld('preflightDesktop', { printToPdf: () => ipcRenderer.invoke('print-to-pdf') })
