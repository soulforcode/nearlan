const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ayniev', {
  yap: (name, arg) => ipcRenderer.invoke('yap', name, arg),
  durumDinle: (fn) => ipcRenderer.on('durum', (_, v) => fn(v)),
});
