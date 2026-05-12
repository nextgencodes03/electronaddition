'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Window role is passed from main via `additionalArguments` so one preload
 * can safely expose a minimal, channel-specific API per window.
 */
function getWindowRole() {
  const prefix = '--window=';
  const raw = process.argv.find((a) => typeof a === 'string' && a.startsWith(prefix));
  return raw ? raw.slice(prefix.length) : 'unknown';
}

const role = getWindowRole();

// Whitelist IPC channel names (main uses the same strings).
const IPC = {
  CALC_SUBMIT: 'calc:submit',
  CALC_STATE: 'calc:display-state',
  CALC_RESULT: 'calc:result',
  LAYOUT_CHANGED: 'calc:layout-changed',
  DISPLAY_ALWAYS_ON_TOP: 'display:set-always-on-top',
  DISPLAY_EXIT_FULLSCREEN: 'display:exit-fullscreen',
};

if (role === 'controller') {
  contextBridge.exposeInMainWorld('electronAPI', {
    submitCalculation: (payload) => ipcRenderer.invoke(IPC.CALC_SUBMIT, payload),
    getDisplayState: () => ipcRenderer.invoke(IPC.CALC_STATE),
    onLayoutChanged: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on(IPC.LAYOUT_CHANGED, listener);
      return () => ipcRenderer.removeListener(IPC.LAYOUT_CHANGED, listener);
    },
    setDisplayAlwaysOnTop: (enabled) => ipcRenderer.invoke(IPC.DISPLAY_ALWAYS_ON_TOP, enabled),
  });
} else if (role === 'display') {
  contextBridge.exposeInMainWorld('electronAPI', {
    onResult: (callback) => {
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on(IPC.CALC_RESULT, listener);
      return () => ipcRenderer.removeListener(IPC.CALC_RESULT, listener);
    },
    exitFullscreen: () => ipcRenderer.invoke(IPC.DISPLAY_EXIT_FULLSCREEN),
  });
} else {
  // Fallback: expose empty object so renderer does not throw on missing API.
  contextBridge.exposeInMainWorld('electronAPI', {});
}
