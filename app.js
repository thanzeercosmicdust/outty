(function () {
  'use strict';

  const calc = window.OuttyCalc;

  const STORAGE_KEYS = {
    theme: 'outty.theme',
    shiftMinutes: 'outty.shiftMinutes',
    mode: 'outty.mode'
  };

  const state = {
    mode: loadStorage(STORAGE_KEYS.mode) === 'checkin' ? 'checkin' : 'worked',
    shiftMinutes: loadShiftMinutes(),
    theme: loadStorage(STORAGE_KEYS.theme) === 'light' ? 'light' : 'dark',
    anchorDate: new Date(),
    lastValidKey: null,
    currentCalculation: null
  };

  const els = {
    systemClock: document.getElementById('systemClock'),
    themeToggle: document.getElementById('themeToggle'),
    themeIconSun: document.getElementById('themeIconSun'),
    themeIconMoon: document.getElementById('themeIconMoon'),
    modeWorked: document.getElementById('modeWorked'),
    modeCheckin: document.getElementById('modeCheckin'),
    shiftBadge: document.getElementById('shiftBadge'),
    shiftLabel: document.getElementById('shiftLabel'),
    shiftPopover: document.getElementById('shiftPopover'),
    customShiftInput: document.getElementById('customShiftInput'),
    applyShiftBtn: document.getElementById('applyShiftBtn'),
    presetBtns: Array.from(document.querySelectorAll('.preset-btn')),
    inputLabel: document.getElementById('inputLabel'),
    timeInput: document.getElementById('timeInput'),
    parsedChip: document.getElementById('parsedChip'),
    clearBtn: document.getElementById('clearBtn'),
    inputHint: document.getElementById('inputHint'),
    resultPanel: document.getElementById('resultPanel'),
    idleView: document.getElementById('idleView'),
    messageView: document.getElementById('messageView'),
    statusMessage: document.getElementById('statusMessage'),
    resultView: document.getElementById('resultView'),
    leaveEyebrow: document.getElementById('leaveEyebrow'),
    dayBadge: document.getElementById('dayBadge'),
    leaveTime12: document.getElementById('leaveTime12'),
    leaveTime24: document.getElementById('leaveTime24'),
    metricLeftLabel: document.getElementById('metricLeftLabel'),
    remainingValue: document.getElementById('remainingValue'),
    countdownValue: document.getElementById('countdownValue'),
    metricWorkedLabel: document.getElementById('metricWorkedLabel'),
    workedValue: document.getElementById('workedValue'),
    progressBar: document.getElementById('progressBar'),
    progressText: document.getElementById('progressText'),
    anchorNote: document.getElementById('anchorNote'),
    syncBtn: document.getElementById('syncBtn')
  };

  function loadStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function saveStorage(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  function loadShiftMinutes() {
    const raw = Number.parseInt(loadStorage(STORAGE_KEYS.shiftMinutes) || '', 10);
    if (Number.isFinite(raw) && raw >= 30 && raw <= 23 * 60 + 59) {
      return raw;
    }
    return calc.DEFAULT_SHIFT_MINUTES;
  }

  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    els.themeIconSun.classList.toggle('hidden', theme !== 'light');
    els.themeIconMoon.classList.toggle('hidden', theme === 'light');
    saveStorage(STORAGE_KEYS.theme, theme);
  }

  function updateShiftUI() {
    els.shiftLabel.textContent = calc.formatDuration(state.shiftMinutes);
    els.presetBtns.forEach((btn) => {
      const mins = Number.parseInt(btn.dataset.minutes, 10);
      btn.classList.toggle('active', mins === state.shiftMinutes);
    });
  }

  function updateModeUI() {
    const isWorked = state.mode === 'worked';
    els.modeWorked.classList.toggle('active', isWorked);
    els.modeWorked.setAttribute('aria-selected', String(isWorked));
    els.modeCheckin.classList.toggle('active', !isWorked);
    els.modeCheckin.setAttribute('aria-selected', String(!isWorked));

    if (isWorked) {
      els.inputLabel.textContent = 'Hours & minutes completed';
      els.timeInput.placeholder = '04:59';
      els.inputHint.innerHTML =
        'Type digits like <code>0459</code> &mdash; <code>:</code> is added automatically &middot; <kbd>Esc</kbd> to clear';
      els.idleView.querySelector('.idle-title').textContent = 'Enter your completed hours above';
      els.idleView.querySelector('.idle-sub').innerHTML =
        'Example: typing <strong>0459</strong> auto-formats to <strong>04:59</strong> (4h 59m worked so far) and adds the remaining time to your system clock.';
    } else {
      els.inputLabel.textContent = 'Clock-in time (24h or 09:15)';
      els.timeInput.placeholder = '09:15';
      els.inputHint.innerHTML =
        'Type digits like <code>0915</code> or <code>1400</code> &mdash; <code>:</code> is added automatically &middot; <kbd>Esc</kbd> to clear';
      els.idleView.querySelector('.idle-title').textContent = 'Enter your clock-in time above';
      els.idleView.querySelector('.idle-sub').innerHTML =
        'Example: typing <strong>0915</strong> auto-formats to <strong>09:15</strong> and adds your ' +
        calc.formatDuration(state.shiftMinutes) +
        ' shift to calculate when you can leave.';
    }
  }

  function updateSystemClock() {
    const now = new Date();
    els.systemClock.textContent = calc.formatTime12(now, true);
    updateLiveCountdown(now);
  }

  function setResultPanelState(panelClass, activeView) {
    els.resultPanel.className = 'result-panel ' + panelClass;
    els.idleView.classList.toggle('hidden', activeView !== 'idle');
    els.messageView.classList.toggle('hidden', activeView !== 'message');
    els.resultView.classList.toggle('hidden', activeView !== 'result');
  }

  function renderInputState(forceReanchor) {
    const raw = els.timeInput.value;
    els.clearBtn.classList.toggle('hidden', raw.length === 0);

    const parsed = calc.parseTimeInput(raw);

    if (parsed.status === 'empty') {
      state.lastValidKey = null;
      state.currentCalculation = null;
      els.parsedChip.classList.add('hidden');
      setResultPanelState('state-idle', 'idle');
      return;
    }

    if (parsed.status === 'incomplete') {
      state.lastValidKey = null;
      state.currentCalculation = null;
      els.parsedChip.classList.add('hidden');
      els.statusMessage.textContent = parsed.message;
      setResultPanelState('state-warn', 'message');
      return;
    }

    if (parsed.status === 'invalid') {
      state.lastValidKey = null;
      state.currentCalculation = null;
      els.parsedChip.classList.add('hidden');
      els.statusMessage.textContent = parsed.error;
      setResultPanelState('state-error', 'message');
      return;
    }

    const validKey = `${state.mode}:${parsed.hours}:${parsed.minutes}:${state.shiftMinutes}`;
    if (forceReanchor || state.lastValidKey !== validKey) {
      state.anchorDate = new Date();
      state.lastValidKey = validKey;
    }

    els.parsedChip.textContent =
      state.mode === 'worked'
        ? `${calc.pad2(parsed.hours)}h ${calc.pad2(parsed.minutes)}m`
        : `${calc.pad2(parsed.hours)}:${calc.pad2(parsed.minutes)}`;
    els.parsedChip.classList.remove('hidden');

    const result =
      state.mode === 'worked'
        ? calc.calculateLeaveFromWorked(
            parsed.hours,
            parsed.minutes,
            state.anchorDate,
            state.shiftMinutes
          )
        : calc.calculateLeaveFromCheckIn(
            parsed.hours,
            parsed.minutes,
            new Date(),
            state.shiftMinutes
          );

    state.currentCalculation = result;
    renderCalculationResult(result, new Date());
  }

  function renderCalculationResult(result, now) {
    els.leaveTime12.textContent = calc.formatTime12(result.leaveDate, false);
    els.leaveTime24.textContent = calc.formatTime24(result.leaveDate, false);

    if (result.dayOffset === 1) {
      els.dayBadge.textContent = 'Tomorrow';
      els.dayBadge.classList.remove('hidden');
    } else if (result.dayOffset > 1) {
      els.dayBadge.textContent = `+${result.dayOffset} days`;
      els.dayBadge.classList.remove('hidden');
    } else if (result.dayOffset < 0) {
      els.dayBadge.textContent = 'Earlier';
      els.dayBadge.classList.remove('hidden');
    } else {
      els.dayBadge.classList.add('hidden');
    }

    updateLiveCountdown(now);
  }

  function updateLiveCountdown(now) {
    const result = state.currentCalculation;
    if (!result) return;

    if (state.mode === 'checkin') {
      const parsed = calc.parseTimeInput(els.timeInput.value);
      if (parsed.status === 'valid') {
        const refreshed = calc.calculateLeaveFromCheckIn(
          parsed.hours,
          parsed.minutes,
          now,
          state.shiftMinutes
        );
        state.currentCalculation = refreshed;
      }
    }

    const active = state.currentCalculation;
    const diffMs = active.leaveDate.getTime() - now.getTime();
    const isCompleteNow = diffMs <= 0;

    if (isCompleteNow) {
      const overtimeMs = Math.abs(diffMs);
      const overtimeMinutes = Math.floor(overtimeMs / 60000);
      setResultPanelState('state-complete', 'result');
      els.leaveEyebrow.textContent =
        overtimeMinutes > 0
          ? `SHIFT COMPLETE (+${calc.formatDuration(overtimeMinutes)} OVERTIME)`
          : 'SHIFT COMPLETE — YOU CAN LEAVE NOW';
      els.metricLeftLabel.textContent = 'Overtime';
      els.remainingValue.textContent =
        overtimeMinutes > 0 ? `+${calc.formatDuration(overtimeMinutes)}` : '0h 00m';
      els.countdownValue.textContent = '00:00:00';
      els.workedValue.textContent = calc.formatDuration(
        state.mode === 'worked'
          ? Math.max(active.workedTotalMinutes, state.shiftMinutes + overtimeMinutes)
          : active.workedTotalMinutes
      );
      els.progressBar.style.width = '100%';
      els.progressText.textContent = '100%';
    } else {
      const liveRemainingMinutes = Math.ceil(diffMs / 60000);
      const elapsedFromShift = Math.max(0, state.shiftMinutes - diffMs / 60000);
      const livePercent =
        state.shiftMinutes > 0
          ? Math.min(100, Math.max(0, (elapsedFromShift / state.shiftMinutes) * 100))
          : 100;

      setResultPanelState('state-ready', 'result');
      els.leaveEyebrow.textContent = 'YOU CAN LEAVE AT';
      els.metricLeftLabel.textContent = 'Remaining';
      els.remainingValue.textContent = calc.formatDuration(liveRemainingMinutes);
      els.countdownValue.textContent = calc.formatCountdown(diffMs);
      els.workedValue.textContent = calc.formatDuration(
        state.mode === 'worked' ? Math.floor(elapsedFromShift) : active.workedTotalMinutes
      );
      const roundedPct = Math.round(livePercent);
      els.progressBar.style.width = `${livePercent.toFixed(1)}%`;
      els.progressText.textContent = `${roundedPct}%`;
    }

    if (state.mode === 'worked') {
      els.anchorNote.textContent = `Synced at system time ${calc.formatTime12(active.referenceDate, true)}`;
      els.syncBtn.classList.remove('hidden');
    } else {
      els.anchorNote.textContent = `Shift: ${calc.formatDuration(state.shiftMinutes)} from ${calc.formatTime12(active.checkInDate, false)}`;
      els.syncBtn.classList.add('hidden');
    }
  }

  function applyCustomShift() {
    const parsed = calc.parseTimeInput(els.customShiftInput.value);
    if (parsed.status !== 'valid') {
      els.customShiftInput.focus();
      return;
    }
    const mins = parsed.hours * 60 + parsed.minutes;
    if (mins < 30 || mins > 23 * 60 + 59) return;
    state.shiftMinutes = mins;
    saveStorage(STORAGE_KEYS.shiftMinutes, mins);
    updateShiftUI();
    updateModeUI();
    closeShiftPopover();
    renderInputState(true);
    els.timeInput.focus();
  }

  function closeShiftPopover() {
    els.shiftPopover.classList.add('hidden');
    els.shiftBadge.setAttribute('aria-expanded', 'false');
  }

  function applyAutoColonFormat(inputEl, inputEvent) {
    const raw = inputEl.value;
    const isDeleting =
      Boolean(inputEvent && typeof inputEvent.inputType === 'string' && inputEvent.inputType.startsWith('delete'));
    const selStart = inputEl.selectionStart ?? raw.length;
    const wasAtEnd = selStart === raw.length;
    const digitsBeforeCursor = raw.slice(0, selStart).replace(/\D/g, '').length;

    const formatted = calc.formatAutoColonTime(raw, isDeleting);
    if (formatted === raw) return;

    inputEl.value = formatted;

    if (wasAtEnd) {
      inputEl.setSelectionRange(formatted.length, formatted.length);
      return;
    }

    let seenDigits = 0;
    let nextPos = formatted.length;
    for (let i = 0; i < formatted.length; i += 1) {
      if (/\d/.test(formatted[i])) {
        seenDigits += 1;
      }
      if (seenDigits >= digitsBeforeCursor) {
        nextPos = i + 1;
        break;
      }
    }
    if (digitsBeforeCursor === 0) nextPos = 0;
    inputEl.setSelectionRange(nextPos, nextPos);
  }

  // Event Listeners
  els.timeInput.addEventListener('input', (e) => {
    applyAutoColonFormat(els.timeInput, e);
    renderInputState(true);
  });

  els.customShiftInput.addEventListener('input', (e) => {
    applyAutoColonFormat(els.customShiftInput, e);
  });

  els.clearBtn.addEventListener('click', () => {
    els.timeInput.value = '';
    renderInputState(true);
    els.timeInput.focus();
  });

  els.syncBtn.addEventListener('click', () => {
    renderInputState(true);
    els.timeInput.focus();
  });

  els.themeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    els.timeInput.focus();
  });

  [els.modeWorked, els.modeCheckin].forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.mode;
      if (nextMode === state.mode) return;
      state.mode = nextMode;
      saveStorage(STORAGE_KEYS.mode, nextMode);
      updateModeUI();
      renderInputState(true);
      els.timeInput.focus();
    });
  });

  els.shiftBadge.addEventListener('click', () => {
    const isHidden = els.shiftPopover.classList.toggle('hidden');
    els.shiftBadge.setAttribute('aria-expanded', String(!isHidden));
    if (!isHidden) {
      const h = Math.floor(state.shiftMinutes / 60);
      const m = state.shiftMinutes % 60;
      els.customShiftInput.value = `${calc.pad2(h)}:${calc.pad2(m)}`;
    }
  });

  els.presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mins = Number.parseInt(btn.dataset.minutes, 10);
      state.shiftMinutes = mins;
      saveStorage(STORAGE_KEYS.shiftMinutes, mins);
      updateShiftUI();
      updateModeUI();
      closeShiftPopover();
      renderInputState(true);
      els.timeInput.focus();
    });
  });

  els.applyShiftBtn.addEventListener('click', applyCustomShift);
  els.customShiftInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyCustomShift();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.shiftPopover.classList.contains('hidden')) {
        closeShiftPopover();
        els.timeInput.focus();
        return;
      }
      if (els.timeInput.value.length > 0) {
        els.timeInput.value = '';
        renderInputState(true);
      }
      els.timeInput.focus();
    } else if (
      document.activeElement !== els.timeInput &&
      document.activeElement !== els.customShiftInput &&
      /^[0-9]$/.test(e.key) &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      els.timeInput.focus();
    }
  });

  window.addEventListener('focus', () => {
    if (document.activeElement !== els.customShiftInput) {
      els.timeInput.focus();
    }
  });

  // Init
  applyTheme(state.theme);
  updateShiftUI();
  updateModeUI();
  updateSystemClock();
  setInterval(updateSystemClock, 1000);
  els.timeInput.focus();
})();
