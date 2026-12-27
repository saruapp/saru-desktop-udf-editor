'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('saruPin', {
  onData(callback) {
    ipcRenderer.on('pin-data', (_event, data) => callback(data));
  },
  submit(pin) {
    ipcRenderer.send('pin-submit', String(pin));
  },
  cancel() {
    ipcRenderer.send('pin-cancel');
  },
});
