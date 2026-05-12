'use strict';

const num1 = document.getElementById('num1');
const num2 = document.getElementById('num2');
const resetBtn = document.getElementById('resetBtn');
const repeatBtn = document.getElementById('repeatBtn');
const localResult = document.getElementById('localResult');
const statusPill = document.getElementById('statusPill');
const statusText = document.getElementById('statusText');
const layoutWarning = document.getElementById('layoutWarning');
const historyList = document.getElementById('historyList');
const clearHistory = document.getElementById('clearHistory');
const alwaysOnTop = document.getElementById('alwaysOnTop');

/** @type {'add'|'subtract'|'multiply'|'divide'} */
let lastOp = 'add';

const HISTORY_KEY = 'dualCalcHistoryV1';
const MAX_HISTORY = 10;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, MAX_HISTORY)));
}

function renderHistory(items) {
  historyList.innerHTML = '';
  for (const line of items) {
    const li = document.createElement('li');
    li.textContent = line;
    historyList.appendChild(li);
  }
}

function pushHistory(line) {
  const items = loadHistory();
  items.unshift(line);
  saveHistory(items);
  renderHistory(loadHistory());
}

function parseNumber(raw) {
  if (raw === undefined || raw === null) return NaN;
  const s = String(raw).trim().replace(',', '.');
  if (s === '') return NaN;
  return Number(s);
}

function setStatus(state) {
  const parts = [];
  if (state.displayConnected) parts.push('Display connected');
  else parts.push('Display offline');

  if (state.hasSecondMonitor) parts.push('Second monitor detected');
  else parts.push('Single screen');

  if (state.displayAlwaysOnTop) parts.push('TV always on top');

  statusText.textContent = parts.join(' · ');

  const ok = state.displayConnected && state.hasSecondMonitor;
  statusPill.dataset.variant = ok ? 'ok' : state.displayConnected ? 'warn' : 'idle';

  if (state.warning) {
    layoutWarning.hidden = false;
    layoutWarning.textContent = state.warning;
  } else {
    layoutWarning.hidden = true;
    layoutWarning.textContent = '';
  }
}

async function refreshDisplayState() {
  const api = window.electronAPI;
  if (!api?.getDisplayState) return;
  try {
    const s = await api.getDisplayState();
    setStatus({
      displayConnected: !!s.displayConnected,
      hasSecondMonitor: !!s.hasSecondMonitor,
      displayAlwaysOnTop: !!s.displayAlwaysOnTop,
      warning: null,
    });
  } catch {
    /* ignore */
  }
}

async function runOperation(op) {
  const api = window.electronAPI;
  if (!api?.submitCalculation) return;

  const a = parseNumber(num1.value);
  const b = parseNumber(num2.value);

  localResult.classList.remove('error');
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    localResult.textContent = 'Enter valid numbers in both fields.';
    localResult.classList.add('error');
    return;
  }

  lastOp = op;
  try {
    const res = await api.submitCalculation({ a, b, op });
    if (res?.ok) {
      const line = `${res.expression} = ${formatNumber(res.result)}`;
      localResult.textContent = `Sent to display: ${line}`;
      pushHistory(line);
    } else if (res?.error === 'DIV_ZERO') {
      localResult.textContent = res.message || 'Cannot divide by zero.';
      localResult.classList.add('error');
    } else {
      localResult.textContent = res?.message || 'Unable to calculate.';
      localResult.classList.add('error');
    }
  } catch {
    localResult.textContent = 'Could not reach the main process.';
    localResult.classList.add('error');
  }
}

function formatNumber(n) {
  if (!Number.isFinite(n)) return String(n);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}

function wireButtons() {
  document.querySelectorAll('.op-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const op = btn.getAttribute('data-op');
      if (op === 'add' || op === 'subtract' || op === 'multiply' || op === 'divide') {
        runOperation(op);
      }
    });
  });
}

/**
 * Map physical keys to operations. Numpad operators always work, even while typing.
 */
function opFromKeyboardEvent(e) {
  switch (e.code) {
    case 'NumpadAdd':
      return 'add';
    case 'NumpadSubtract':
      return 'subtract';
    case 'NumpadMultiply':
      return 'multiply';
    case 'NumpadDivide':
      return 'divide';
    default:
      break;
  }
  if (e.key === '+') return 'add';
  if (e.key === '-') return 'subtract';
  if (e.key === '*') return 'multiply';
  if (e.key === '/') return 'divide';
  return null;
}

document.addEventListener('keydown', (e) => {
  const target = e.target;
  const tag = target && target.tagName;
  const inField = tag === 'INPUT' || tag === 'TEXTAREA';
  const numpad = typeof e.code === 'string' && e.code.startsWith('Numpad');

  if (e.key === 'Escape' && inField) {
    target.blur();
    e.preventDefault();
    return;
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    runOperation(lastOp);
    return;
  }

  const op = opFromKeyboardEvent(e);
  if (!op) return;

  if (inField && !numpad) {
    if (op === 'subtract') return;
    if (op === 'add') return;
  }

  e.preventDefault();
  runOperation(op);
});

resetBtn.addEventListener('click', () => {
  num1.value = '';
  num2.value = '';
  localResult.textContent = '';
  localResult.classList.remove('error');
});

repeatBtn.addEventListener('click', () => {
  runOperation(lastOp);
});

clearHistory.addEventListener('click', () => {
  localStorage.removeItem(HISTORY_KEY);
  renderHistory([]);
});

alwaysOnTop.addEventListener('change', async () => {
  const api = window.electronAPI;
  if (!api?.setDisplayAlwaysOnTop) return;
  try {
    await api.setDisplayAlwaysOnTop(alwaysOnTop.checked);
  } catch {
    alwaysOnTop.checked = !alwaysOnTop.checked;
  }
});

wireButtons();
renderHistory(loadHistory());
refreshDisplayState();

const api = window.electronAPI;
if (api?.onLayoutChanged) {
  api.onLayoutChanged((state) => {
    setStatus(state);
    alwaysOnTop.checked = !!state.displayAlwaysOnTop;
  });
}
