(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OuttyCalc = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_SHIFT_MINUTES = 8 * 60;

  /**
   * Parse user input representing hours and minutes.
   * Supports "04 59", "0459", "04:59", "04.59", "04-59", "4 59", "4h 59m".
   * @param {string} raw
   * @returns {{ status: 'empty'|'incomplete'|'invalid'|'valid', hours?: number, minutes?: number, message?: string, error?: string }}
   */
  function parseTimeInput(raw) {
    if (typeof raw !== 'string') {
      return { status: 'empty' };
    }

    const trimmed = raw.trim();
    if (!trimmed) {
      return { status: 'empty' };
    }

    let hoursStr = null;
    let minutesStr = null;

    // 1. Separated format: "04 59", "04:59", "4.59", "4-59", "4h 59m"
    const sepMatch = trimmed.match(/^(\d{1,2})\s*(?:[:.\-\s]|h)\s*(\d{1,2})\s*m?$/i);
    if (sepMatch) {
      hoursStr = sepMatch[1];
      minutesStr = sepMatch[2];
    } else if (/^\d+$/.test(trimmed)) {
      // 2. Continuous digits format: "0459"
      if (trimmed.length < 4) {
        return {
          status: 'incomplete',
          message: 'Type 4 digits (e.g. 0459) or separate with space (e.g. 04 59)'
        };
      }
      if (trimmed.length === 4) {
        hoursStr = trimmed.slice(0, 2);
        minutesStr = trimmed.slice(2, 4);
      } else {
        return {
          status: 'invalid',
          error: 'Enter 2-digit hours and minutes, like 04 59 or 0459'
        };
      }
    } else if (/^\d{1,2}\s*[:.\-\sh]$/.test(trimmed)) {
      return {
        status: 'incomplete',
        message: 'Now enter 2-digit minutes (e.g. 59)'
      };
    } else {
      return {
        status: 'invalid',
        error: 'Enter hours and minutes like 04 59 or 0459'
      };
    }

    const hours = Number.parseInt(hoursStr, 10);
    const minutes = Number.parseInt(minutesStr, 10);

    if (Number.isNaN(hours) || Number.isNaN(minutes)) {
      return {
        status: 'invalid',
        error: 'Enter valid numbers, like 04 59'
      };
    }

    if (hours < 0 || hours > 23) {
      return {
        status: 'invalid',
        error: 'Hours must be between 00 and 23'
      };
    }

    if (minutes < 0 || minutes > 59) {
      return {
        status: 'invalid',
        error: 'Minutes must be between 00 and 59'
      };
    }

    return {
      status: 'valid',
      hours,
      minutes
    };
  }

  /**
   * Compute whole calendar day difference between two local Date objects.
   * @param {Date} fromDate
   * @param {Date} toDate
   * @returns {number}
   */
  function getDayOffset(fromDate, toDate) {
    const startA = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
    const startB = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
    return Math.round((startB.getTime() - startA.getTime()) / 86400000);
  }

  /**
   * Calculate office leave time from worked duration so far and current system time.
   * @param {number} workedHours
   * @param {number} workedMinutes
   * @param {Date} [referenceDate]
   * @param {number} [shiftMinutes]
   */
  function calculateLeaveFromWorked(
    workedHours,
    workedMinutes,
    referenceDate = new Date(),
    shiftMinutes = DEFAULT_SHIFT_MINUTES
  ) {
    const workedTotalMinutes = workedHours * 60 + workedMinutes;
    const remainingMinutes = shiftMinutes - workedTotalMinutes;
    const leaveDate = new Date(referenceDate.getTime() + remainingMinutes * 60 * 1000);
    const isComplete = remainingMinutes <= 0;
    const overtimeMinutes = isComplete ? Math.abs(remainingMinutes) : 0;
    const progressPercent = shiftMinutes > 0
      ? Math.min(100, Math.max(0, (workedTotalMinutes / shiftMinutes) * 100))
      : 100;

    return {
      mode: 'worked',
      referenceDate,
      leaveDate,
      dayOffset: getDayOffset(referenceDate, leaveDate),
      shiftMinutes,
      workedTotalMinutes,
      remainingMinutes: Math.max(0, remainingMinutes),
      overtimeMinutes,
      isComplete,
      progressPercent
    };
  }

  /**
   * Calculate office leave time from a check-in (start) time on the current day.
   * @param {number} checkInHours
   * @param {number} checkInMinutes
   * @param {Date} [referenceDate]
   * @param {number} [shiftMinutes]
   */
  function calculateLeaveFromCheckIn(
    checkInHours,
    checkInMinutes,
    referenceDate = new Date(),
    shiftMinutes = DEFAULT_SHIFT_MINUTES
  ) {
    const checkInDate = new Date(
      referenceDate.getFullYear(),
      referenceDate.getMonth(),
      referenceDate.getDate(),
      checkInHours,
      checkInMinutes,
      0,
      0
    );

    const leaveDate = new Date(checkInDate.getTime() + shiftMinutes * 60 * 1000);
    const diffMinutes = Math.ceil((leaveDate.getTime() - referenceDate.getTime()) / 60000);
    const workedTotalMinutes = Math.max(
      0,
      Math.floor((referenceDate.getTime() - checkInDate.getTime()) / 60000)
    );
    const isComplete = leaveDate.getTime() <= referenceDate.getTime();
    const overtimeMinutes = isComplete
      ? Math.floor((referenceDate.getTime() - leaveDate.getTime()) / 60000)
      : 0;
    const progressPercent = shiftMinutes > 0
      ? Math.min(100, Math.max(0, ((referenceDate.getTime() - checkInDate.getTime()) / (shiftMinutes * 60000)) * 100))
      : 100;

    return {
      mode: 'checkin',
      referenceDate,
      checkInDate,
      leaveDate,
      dayOffset: getDayOffset(referenceDate, leaveDate),
      shiftMinutes,
      workedTotalMinutes,
      remainingMinutes: Math.max(0, diffMinutes),
      overtimeMinutes,
      isComplete,
      progressPercent
    };
  }

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, '0');
  }

  function formatDuration(totalMinutes) {
    const mins = Math.max(0, Math.round(totalMinutes));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${pad2(m)}m`;
  }

  function formatCountdown(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  }

  function formatTime12(date, includeSeconds = false) {
    let hours = date.getHours();
    const minutes = pad2(date.getMinutes());
    const seconds = pad2(date.getSeconds());
    const period = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return includeSeconds
      ? `${hours}:${minutes}:${seconds} ${period}`
      : `${hours}:${minutes} ${period}`;
  }

  function formatTime24(date, includeSeconds = false) {
    const hours = pad2(date.getHours());
    const minutes = pad2(date.getMinutes());
    const seconds = pad2(date.getSeconds());
    return includeSeconds ? `${hours}:${minutes}:${seconds}` : `${hours}:${minutes}`;
  }

  /**
   * Auto-format typed time input by inserting ":" between hours and minutes.
   * Supports continuous digits ("0459" -> "04:59"), 2 digits ("04" -> "04:"),
   * and 1-digit hour with separator ("4 59" -> "4:59"), while allowing clean backspace.
   * @param {string} raw
   * @param {boolean} [isDeleting]
   * @returns {string}
   */
  function formatAutoColonTime(raw, isDeleting = false) {
    if (typeof raw !== 'string' || raw.length === 0) {
      return '';
    }

    const singleHourSepMatch = raw.match(/^\s*(\d)[:.\-\s](.*)$/);
    if (singleHourSepMatch) {
      const hourDigit = singleHourSepMatch[1];
      const minuteDigits = singleHourSepMatch[2].replace(/\D/g, '').slice(0, 2);
      return `${hourDigit}:${minuteDigits}`;
    }

    const digits = raw.replace(/\D/g, '').slice(0, 4);
    if (digits.length === 0) {
      return '';
    }
    if (digits.length === 1) {
      return digits;
    }
    if (digits.length === 2) {
      if (isDeleting && !raw.includes(':')) {
        return digits;
      }
      return `${digits}:`;
    }

    return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
  }

  return {
    DEFAULT_SHIFT_MINUTES,
    parseTimeInput,
    formatAutoColonTime,
    getDayOffset,
    calculateLeaveFromWorked,
    calculateLeaveFromCheckIn,
    formatDuration,
    formatCountdown,
    formatTime12,
    formatTime24,
    pad2
  };
});
