const { contextBridge, ipcRenderer } = require('electron');

const desktopBridge = {
  isElectron: true,
  platform: process.platform,
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onMaximizedChange: (callback) => {
    const listener = (_event, isMax) => callback(isMax);
    ipcRenderer.on('window:maximized-change', listener);
    return () => ipcRenderer.removeListener('window:maximized-change', listener);
  },
  notify: (title, body) => ipcRenderer.send('desktop:notify', { title, body }),
};

contextBridge.exposeInMainWorld('electronAPI', desktopBridge);
contextBridge.exposeInMainWorld('streDesktop', desktopBridge);
