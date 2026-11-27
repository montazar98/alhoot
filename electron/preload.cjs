const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('kotobAPI', {
  platform: process.platform,
  listSystemFonts: () => ipcRenderer.invoke('fonts:list'),
  pickCustomFont: () => ipcRenderer.invoke('fonts:pick-custom'),
  openTemplateFile: () => ipcRenderer.invoke('file:open-template'),
  parseImageMetadata: (bytes) => ipcRenderer.invoke('file:parse-metadata', bytes),
  openNamesTextFile: () => ipcRenderer.invoke('file:open-names-txt'),
  beginExport: (payload) => ipcRenderer.invoke('export:begin', payload),
  addImageToExport: (payload) => ipcRenderer.invoke('export:add-image', payload),
  addPdfToExport: (payload) => ipcRenderer.invoke('export:add-pdf', payload),
  finishExport: (sessionId) => ipcRenderer.invoke('export:finish', sessionId),
  abortExport: (sessionId) => ipcRenderer.invoke('export:abort', sessionId),
  showInFolder: (filePath) => ipcRenderer.invoke('shell:show-in-folder', filePath),
});
