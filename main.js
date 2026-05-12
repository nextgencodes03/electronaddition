'use strict';

const path = require('path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');

/** @type {BrowserWindow | null} */
let controllerWindow = null;
/** @type {BrowserWindow | null} */
let displayWindow = null;

/** Last payload shown on the display window (re-sent after monitor hot-plug). */
let lastDisplayPayload = null;

const IPC = {
  CALC_SUBMIT: 'calc:submit',
  CALC_STATE: 'calc:display-state',
  CALC_RESULT: 'calc:result',
  LAYOUT_CHANGED: 'calc:layout-changed',
  DISPLAY_ALWAYS_ON_TOP: 'display:set-always-on-top',
  DISPLAY_EXIT_FULLSCREEN: 'display:exit-fullscreen',
};

function getAppIconPath() {
  const winIcon = path.join(__dirname, 'assets', 'icon.ico');
  const pngIcon = path.join(__dirname, 'assets', 'icon.png');
  const fs = require('fs');
  if (process.platform === 'win32' && fs.existsSync(winIcon)) return winIcon;
  if (fs.existsSync(pngIcon)) return pngIcon;
  return undefined;
}

/**
 * External/secondary display: first display whose id differs from primary.
 * On a single-screen setup this returns null.
 */
function getSecondaryDisplay() {
  const primary = screen.getPrimaryDisplay();
  const displays = screen.getAllDisplays();
  return displays.find((d) => d.id !== primary.id) ?? null;
}

function hasSecondScreen() {
  return getSecondaryDisplay() !== null;
}

function sendToController(channel, payload) {
  if (controllerWindow && !controllerWindow.isDestroyed()) {
    controllerWindow.webContents.send(channel, payload);
  }
}

function emitResultToDisplay(payload) {
  if (displayWindow && !displayWindow.isDestroyed()) {
    displayWindow.webContents.send(IPC.CALC_RESULT, payload);
  }
}

function sendResultToDisplay(payload) {
  lastDisplayPayload = payload;
  emitResultToDisplay(payload);
}

function resendLastDisplayPayload() {
  if (lastDisplayPayload) emitResultToDisplay(lastDisplayPayload);
}

function placeControllerWindow() {
  if (!controllerWindow || controllerWindow.isDestroyed()) return;
  const primary = screen.getPrimaryDisplay();
  const { width, height, x, y } = primary.workArea;
  const w = Math.min(520, Math.floor(width * 0.9));
  const h = Math.min(720, Math.floor(height * 0.9));
  controllerWindow.setBounds({
    x: x + Math.floor((width - w) / 2),
    y: y + Math.floor((height - h) / 2),
    width: w,
    height: h,
  });
}

/**
 * Places the TV/display window on the external monitor when present;
 * otherwise tiles beside the controller with a non-fullscreen layout.
 */
function placeDisplayWindow() {
  if (!displayWindow || displayWindow.isDestroyed()) return;

  const secondary = getSecondaryDisplay();
  const primary = screen.getPrimaryDisplay();

  if (secondary) {
    const area = secondary.bounds;
    if (process.platform === 'darwin') {
      displayWindow.setSimpleFullScreen(false);
    }
    displayWindow.setBounds({
      x: area.x,
      y: area.y,
      width: area.width,
      height: area.height,
    });
    displayWindow.setFullScreen(true);
  } else {
    displayWindow.setFullScreen(false);
    const cw = controllerWindow && !controllerWindow.isDestroyed()
      ? controllerWindow.getBounds()
      : primary.workArea;

    const gap = 16;
    const target = {
      x: cw.x + cw.width + gap,
      y: cw.y,
      width: Math.min(640, primary.workArea.width - cw.width - gap * 3),
      height: cw.height,
    };

    if (target.x + target.width > primary.workArea.x + primary.workArea.width) {
      target.x = Math.max(primary.workArea.x, cw.x - target.width - gap);
    }
    if (target.width < 360) {
      target.width = Math.min(640, primary.workArea.width - 40);
      target.x = primary.workArea.x + Math.floor((primary.workArea.width - target.width) / 2);
      target.y = Math.min(
        primary.workArea.y + primary.workArea.height - 360,
        cw.y + cw.height + gap,
      );
    }

    displayWindow.setBounds(target);
  }

  broadcastLayoutState();
  resendLastDisplayPayload();
}

function broadcastLayoutState() {
  const secondary = getSecondaryDisplay();
  const state = {
    hasSecondMonitor: secondary !== null,
    displayConnected: displayWindow !== null && !displayWindow.isDestroyed(),
    displayFullscreen: displayWindow ? displayWindow.isFullScreen() : false,
    displayAlwaysOnTop: displayWindow ? displayWindow.isAlwaysOnTop() : false,
    warning: secondary
      ? null
      : 'No second monitor detected. Display window opened beside the controller.',
  };
  sendToController(IPC.LAYOUT_CHANGED, state);
}

function wireScreenEvents() {
  const handler = () => {
    placeControllerWindow();
    placeDisplayWindow();
  };
  screen.on('display-added', handler);
  screen.on('display-removed', handler);
  screen.on('display-metrics-changed', handler);
}

function createControllerWindow() {
  const icon = getAppIconPath();
  controllerWindow = new BrowserWindow({
    title: 'Calculator — Controller',
    show: false,
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: ['--window=controller'],
    },
  });

  controllerWindow.loadFile(path.join(__dirname, 'controller.html'));
  controllerWindow.once('ready-to-show', () => {
    placeControllerWindow();
    controllerWindow.show();
    broadcastLayoutState();
  });

  controllerWindow.on('closed', () => {
    controllerWindow = null;
  });

  controllerWindow.on('move', () => {
    if (!hasSecondScreen()) placeDisplayWindow();
  });
  controllerWindow.on('resize', () => {
    if (!hasSecondScreen()) placeDisplayWindow();
  });
}

function createDisplayWindow() {
  const icon = getAppIconPath();
  displayWindow = new BrowserWindow({
    title: 'Live Result — Display',
    show: false,
    backgroundColor: '#0b0f14',
    ...(icon ? { icon } : {}),
    frame: false,
    fullscreenable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: ['--window=display'],
    },
  });

  displayWindow.loadFile(path.join(__dirname, 'display.html'));
  displayWindow.once('ready-to-show', () => {
    placeDisplayWindow();
    displayWindow.show();
    broadcastLayoutState();
  });

  displayWindow.on('enter-full-screen', () => broadcastLayoutState());
  displayWindow.on('leave-full-screen', () => broadcastLayoutState());

  displayWindow.on('closed', () => {
    displayWindow = null;
    broadcastLayoutState();
  });
}

function computeResult(a, b, op) {
  switch (op) {
    case 'add':
      return a + b;
    case 'subtract':
      return a - b;
    case 'multiply':
      return a * b;
    case 'divide':
      if (b === 0) throw new Error('DIV_ZERO');
      return a / b;
    default:
      throw new Error('BAD_OP');
  }
}

function formatExpression(a, b, op) {
  const sym = { add: '+', subtract: '−', multiply: '×', divide: '÷' };
  return `${a} ${sym[op] ?? op} ${b}`;
}

function registerIpcHandlers() {
  ipcMain.handle(IPC.CALC_STATE, () => ({
    hasSecondMonitor: hasSecondScreen(),
    displayConnected: !!(displayWindow && !displayWindow.isDestroyed()),
  }));

  ipcMain.handle(IPC.CALC_SUBMIT, (_event, raw) => {
    const a = Number(raw?.a);
    const b = Number(raw?.b);
    const op = raw?.op;

    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      const err = { error: 'INVALID_INPUT', message: 'Enter valid numbers in both fields.' };
      sendResultToDisplay({ ...err, expression: '', a, b, op });
      return err;
    }

    try {
      const result = computeResult(a, b, op);
      const expression = formatExpression(a, b, op);
      const payload = {
        ok: true,
        a,
        b,
        op,
        result,
        expression,
        ts: Date.now(),
      };
      sendResultToDisplay(payload);
      return payload;
    } catch (e) {
      if (e.message === 'DIV_ZERO') {
        const err = {
          ok: false,
          error: 'DIV_ZERO',
          message: 'Cannot divide by zero.',
          expression: formatExpression(a, b, op),
          a,
          b,
          op,
          ts: Date.now(),
        };
        sendResultToDisplay(err);
        return err;
      }
      const err = { ok: false, error: 'UNKNOWN', message: 'Could not calculate.' };
      sendResultToDisplay(err);
      return err;
    }
  });

  ipcMain.handle(IPC.DISPLAY_ALWAYS_ON_TOP, (_event, enabled) => {
    if (!displayWindow || displayWindow.isDestroyed()) return { ok: false };
    displayWindow.setAlwaysOnTop(!!enabled, 'screen-saver');
    broadcastLayoutState();
    return { ok: true, alwaysOnTop: displayWindow.isAlwaysOnTop() };
  });

  ipcMain.handle(IPC.DISPLAY_EXIT_FULLSCREEN, () => {
    if (!displayWindow || displayWindow.isDestroyed()) return { ok: false };
    displayWindow.setFullScreen(false);
    broadcastLayoutState();
    return { ok: true };
  });
}

app.whenReady().then(() => {
  registerIpcHandlers();
  wireScreenEvents();
  createControllerWindow();
  createDisplayWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createControllerWindow();
      createDisplayWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
