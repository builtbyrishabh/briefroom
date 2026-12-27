import { createRequire } from 'node:module'
import { app, BrowserWindow } from 'electron'

const index = createRequire(import.meta.url).resolve('@briefroom/web/index.html')

function createWindow() {
  const window = new BrowserWindow({
    width: 1060,
    height: 850,
    minWidth: 380,
    minHeight: 500,
    backgroundColor: '#f6f6f1',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  return window.loadFile(index)
}

app.whenReady().then(createWindow)
app.on('activate', () => {
  if (!BrowserWindow.getAllWindows().length) void createWindow()
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
