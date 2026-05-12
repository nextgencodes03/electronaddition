# electronaddition

Dual-monitor **Electron** calculator: a **Controller** window on your laptop and a **Display** window on the TV or second monitor, updating in real time over **IPC** (no backend, no database, no internet).

## Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer recommended
- Windows: set **Win + P** → **Extend** so the TV is a separate display

## Setup

```bash
npm install
```

## Run

```bash
npm start
```

The main process opens two `BrowserWindow` instances:

1. **Controller** — centered on the **primary** display (calculator UI).
2. **Display** — **fullscreen** on the **first non-primary** display when detected; if there is only one screen, it opens **beside** the controller and a warning is shown.

## Project layout

| Path | Role |
|------|------|
| `main.js` | Main process: windows, `screen` API, IPC, display hot-plug |
| `preload.js` | `contextBridge` exposure (different API per `--window=` role) |
| `controller.html` / `renderer/controller.js` / `styles/controller.css` | Controller UI |
| `display.html` / `renderer/display.js` / `styles/display.css` | TV / secondary display UI |
| `assets/` | Optional `icon.png` / `icon.ico` (see `assets/ICONS.txt`) |

## Security defaults

- `contextIsolation: true`
- `nodeIntegration: false`
- `sandbox: true`
- Content Security Policy meta tags on both HTML files
- IPC surface limited to explicit channels in `preload.js`

## Keyboard notes

- **Enter** — repeat last operation (controller)
- **Esc** — blur inputs (controller) / exit fullscreen (display)
- **Numpad** operators work even while typing in a field
- Main-keyboard `+` / `-` are reserved for typing in inputs; use numpad or click buttons for those operations while editing

## Optional icons

Add `assets/icon.png` and/or `assets/icon.ico` for window and taskbar icons.
