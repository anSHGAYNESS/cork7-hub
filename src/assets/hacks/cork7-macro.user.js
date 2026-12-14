// ==UserScript==
// @name         Cork7 Macro Runner
// @namespace    cork7-automation
// @version      1.0
// @description  Sends game-time-synced macro ticks to the local PowerShell runner. No console spam.
// @match        https://cork7.com/*
// @match        https://www.cork7.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const ENDPOINT = 'http://localhost:8766';
  let panel, statusEl, startBtn, autoBox;
  let running = false;
  let mon = null;
  let watcher = null;

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function parseGameTime() {
    const m = document.body.innerText.match(/([0-9]{2}):([0-9]{2})/);
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }

  function ping(path) {
    return fetch(ENDPOINT + path, { mode: 'no-cors' }).catch(() => {});
  }

  function start() {
    if (running) return;
    running = true;
    startBtn.textContent = 'STOP MACRO';
    mon = { raf: 0, lastInt: null, fps: 30, changeRaf: 0, lastSend: 0, ticks: 0 };

    const loop = () => {
      if (!running || !mon) return;
      mon.raf++;
      const s = parseGameTime();
      if (s !== null) {
        if (mon.lastInt === null) {
          mon.lastInt = s;
          mon.changeRaf = mon.raf;
        } else if (s > mon.lastInt) {
          mon.fps = Math.max(1, mon.raf - mon.changeRaf);
          mon.lastInt = s;
          mon.changeRaf = mon.raf;
        } else if (s < mon.lastInt) {
          mon.lastInt = s;
          mon.changeRaf = mon.raf;
        }
        const est = mon.lastInt + Math.min(0.999, (mon.raf - mon.changeRaf) / mon.fps);
        if (performance.now() - mon.lastSend > 40) {
          mon.lastSend = performance.now();
          mon.ticks++;
          ping('/tick?t=' + est);
          setStatus('running · game t=' + est.toFixed(1) + 's · ticks=' + mon.ticks);
        }
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    ping('/start');
    setStatus('started');
  }

  function stop() {
    running = false;
    mon = null;
    startBtn.textContent = 'START MACRO';
    ping('/stop');
    setStatus('stopped');
  }

  function atDropIn() {
    const t = document.body.innerText;
    return t.includes('SCORE') &&
           t.includes('KM LEFT') &&
           /00:00/.test(t) &&
           !t.includes('GONDOLA') &&
           !t.includes('DRAG LIFT') &&
           !t.includes('LOADING') &&
           !t.includes('PREPARING');
  }

  function buildPanel() {
    if (panel) return;
    panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647;background:rgba(8,28,36,.92);color:#f3f5ef;font:11px/1.4 "DM Sans",Arial,sans-serif;padding:11px;border-radius:9px;border:1px solid rgba(247,246,239,.24);display:flex;flex-direction:column;gap:7px;width:190px;box-shadow:0 12px 36px rgba(0,0,0,.4);backdrop-filter:blur(10px);';

    startBtn = document.createElement('button');
    startBtn.textContent = 'START MACRO';
    startBtn.style.cssText = 'background:transparent;color:#f7f6ef;border:1px solid rgba(247,246,239,.32);border-radius:6px;padding:7px;cursor:pointer;font:700 10px "DM Sans",Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;';
    startBtn.onclick = () => (running ? stop() : start());

    statusEl = document.createElement('div');
    statusEl.textContent = 'idle';
    statusEl.style.cssText = 'font:10px "DM Sans",Arial,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:rgba(243,245,239,.62);';

    const autoLabel = document.createElement('label');
    autoBox = document.createElement('input');
    autoBox.type = 'checkbox';
    autoLabel.appendChild(autoBox);
    autoLabel.appendChild(document.createTextNode(' auto at drop-in'));

    panel.appendChild(startBtn);
    panel.appendChild(autoLabel);
    panel.appendChild(statusEl);
    document.body.appendChild(panel);
  }

  function init() {
    buildPanel();
    watcher = setInterval(() => {
      if (autoBox && autoBox.checked && !running && atDropIn()) start();
    }, 200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
