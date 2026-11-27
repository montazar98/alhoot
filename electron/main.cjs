const { app, BrowserWindow, ipcMain, dialog, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { getSystemFonts } = require('./fontScanner.cjs');
const { extractImageMetadata } = require('./imageMetadata.cjs');
const {
  beginZipSession,
  addImageEntry,
  addPdfEntry,
  finishZipSession,
  abortZipSession,
} = require('./zipExporter.cjs');

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 880,
    minWidth: 1060,
    minHeight: 680,
    backgroundColor: '#090d16',
    title: 'الحوت — مُنشئ كتب الشكر والشهادات',
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: process.platform === 'darwin' ? { x: 16, y: 16 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Auto-grant Local Font Access permission so Chromium exposes ALL installed fonts silently
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'local-fonts') return true;
    return false;
  });
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'local-fonts') {
      callback(true);
      return;
    }
    callback(false);
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ======================== IPC Handlers ========================

ipcMain.handle('fonts:list', async () => {
  return await getSystemFonts();
});

ipcMain.handle('fonts:pick-custom', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'اختر ملف خط (.ttf / .otf / .woff2)',
    properties: ['openFile'],
    filters: [
      { name: 'ملفات الخطوط', extensions: ['ttf', 'otf', 'woff', 'woff2'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const filePath = result.filePaths[0];
  const bytes = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace('.', '');
  const baseName = path.basename(filePath, path.extname(filePath));
  return {
    canceled: false,
    name: baseName,
    ext,
    bytes: new Uint8Array(bytes),
  };
});

ipcMain.handle('file:open-template', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'اختر صورة أو ملف PDF (كتاب شكر / شهادة)',
    properties: ['openFile'],
    filters: [
      {
        name: 'الصور وملفات PDF',
        extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'pdf'],
      },
      { name: 'الصور', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
      { name: 'ملفات PDF', extensions: ['pdf'] },
    ],
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const filePath = result.filePaths[0];
  return readTemplateFromPath(filePath);
});

ipcMain.handle('file:parse-metadata', async (_event, rawBytes) => {
  const buf = Buffer.from(rawBytes);
  return extractImageMetadata(buf);
});

function readTemplateFromPath(filePath) {
  const bytes = fs.readFileSync(filePath);
  const fileName = path.basename(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const isPdf = ext === '.pdf';

  let mimeType = 'application/octet-stream';
  if (isPdf) mimeType = 'application/pdf';
  else if (ext === '.png') mimeType = 'image/png';
  else if (ext === '.jpg' || ext === '.jpeg') mimeType = 'image/jpeg';
  else if (ext === '.webp') mimeType = 'image/webp';
  else if (ext === '.bmp') mimeType = 'image/bmp';

  const metadata = isPdf ? { format: 'pdf', dpiX: null, dpiY: null } : extractImageMetadata(bytes);

  return {
    canceled: false,
    fileName,
    filePath,
    mimeType,
    isPdf,
    fileSize: bytes.length,
    metadata,
    bytes: new Uint8Array(bytes),
  };
}

ipcMain.handle('file:open-names-txt', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'استيراد قائمة أسماء من ملف نصي',
    properties: ['openFile'],
    filters: [{ name: 'ملفات نصية', extensions: ['txt', 'csv'] }],
  });
  if (result.canceled || !result.filePaths.length) {
    return { canceled: true };
  }
  const content = fs.readFileSync(result.filePaths[0], 'utf8');
  return { canceled: false, content };
});

ipcMain.handle('export:begin', async (_event, payload) => {
  const defaultName = payload.defaultFileName || 'كتب-الشكر.zip';
  const saveResult = await dialog.showSaveDialog(mainWindow, {
    title: 'حفظ الملف المضغوط (.zip)',
    defaultPath: path.join(app.getPath('downloads'), defaultName),
    filters: [{ name: 'ملف مضغوط ZIP', extensions: ['zip'] }],
  });

  if (saveResult.canceled || !saveResult.filePath) {
    return { canceled: true };
  }

  let savePath = saveResult.filePath;
  if (!savePath.toLowerCase().endsWith('.zip')) {
    savePath += '.zip';
  }

  const sessionInfo = beginZipSession({
    savePath,
    sourceBytes: payload.sourceBytes || null,
    sourceMeta: payload.sourceMeta || {},
  });

  return {
    canceled: false,
    ...sessionInfo,
  };
});

ipcMain.handle('export:add-image', async (_event, payload) => {
  return await addImageEntry(payload);
});

ipcMain.handle('export:add-pdf', async (_event, payload) => {
  return await addPdfEntry(payload);
});

ipcMain.handle('export:finish', async (_event, sessionId) => {
  return await finishZipSession(sessionId);
});

ipcMain.handle('export:abort', async (_event, sessionId) => {
  return await abortZipSession(sessionId);
});

ipcMain.handle('shell:show-in-folder', async (_event, filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    shell.showItemInFolder(filePath);
    return true;
  }
  return false;
});
