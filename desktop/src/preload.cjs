'use strict';

const { contextBridge } = require('electron');

const bridgeArg = process.argv.find((arg) => arg.startsWith('--saru-bridge-url='));
const bridgeUrl = bridgeArg ? bridgeArg.slice('--saru-bridge-url='.length) : '';

contextBridge.exposeInMainWorld('saruDesktop', {
  udfEditor: true,
  platform: process.platform,
  ...(bridgeUrl ? { bridgeUrl } : {}),
});
