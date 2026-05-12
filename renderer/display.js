'use strict';

const expressionEl = document.getElementById('expression');
const resultEl = document.getElementById('result');
const subline = document.getElementById('subline');
const hintCorner = document.getElementById('hintCorner');

let rafToken = 0;

function animateResult() {
  resultEl.classList.remove('pop');
  expressionEl.classList.remove('show');
  // reflow
  void resultEl.offsetWidth;
  rafToken = requestAnimationFrame(() => {
    resultEl.classList.add('pop');
    expressionEl.classList.add('show');
  });
}

function formatNumber(n) {
  if (!Number.isFinite(n)) return '—';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}

function applyPayload(payload) {
  if (!payload) return;

  if (payload.error === 'INVALID_INPUT') {
    expressionEl.textContent = '';
    resultEl.textContent = '—';
    resultEl.classList.add('error');
    subline.textContent = payload.message || 'Invalid input';
    animateResult();
    return;
  }

  if (payload.ok) {
    resultEl.classList.remove('error');
    expressionEl.textContent = payload.expression || '';
    resultEl.textContent = formatNumber(payload.result);
    subline.textContent = 'Live from controller';
    animateResult();
    return;
  }

  if (payload.error === 'DIV_ZERO') {
    expressionEl.textContent = payload.expression || '';
    resultEl.textContent = '∞';
    resultEl.classList.add('error');
    subline.textContent = payload.message || 'Cannot divide by zero';
    animateResult();
    return;
  }

  resultEl.classList.add('error');
  expressionEl.textContent = '';
  resultEl.textContent = '!';
  subline.textContent = payload.message || 'Error';
  animateResult();
}

const api = window.electronAPI;
if (api?.onResult) {
  api.onResult((payload) => {
    applyPayload(payload);
  });
} else {
  subline.textContent = 'Preload bridge unavailable';
}

document.addEventListener('keydown', async (e) => {
  if (e.key !== 'Escape') return;
  e.preventDefault();
  if (api?.exitFullscreen) {
    try {
      await api.exitFullscreen();
    } catch {
      /* ignore */
    }
  }
});

window.addEventListener('beforeunload', () => {
  cancelAnimationFrame(rafToken);
});

// Fullscreen hint fades slightly after a few seconds
setTimeout(() => {
  hintCorner.style.opacity = '0.55';
}, 6000);
