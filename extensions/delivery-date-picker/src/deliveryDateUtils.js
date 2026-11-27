export const DELIVERY_DATE_ATTRIBUTE_KEY = 'preferred_delivery_date';

export const DEFAULT_DELIVERY_CONFIG = {
  processingDays: 2,
  maxDaysAhead: 30,
  storeTimezone: 'Asia/Kolkata',
  holidays: [],
};

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is a real YYYY-MM-DD calendar date (including leap years).
 * @param {unknown} dateStr
 * @returns {dateStr is string}
 */
export function isValidDateString(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_PATTERN.test(dateStr)) {
    return false;
  }

  const [year, month, day] = dateStr.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return (
    utcDate.getUTCFullYear() === year &&
    utcDate.getUTCMonth() === month - 1 &&
    utcDate.getUTCDate() === day
  );
}

/**
 * Adds calendar days to a YYYY-MM-DD string without local-timezone conversion issues.
 * @param {string} dateStr
 * @param {number} days
 * @returns {string}
 */
export function addDays(dateStr, days) {
  const [year, month, day] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day + days));
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns true if the given YYYY-MM-DD date falls on a Sunday.
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isSunday(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay() === 0;
}

/**
 * Calculates the earliest selectable delivery date.
 * Currently counts processingDays as calendar days; kept isolated so
 * switching to business days later only requires updating this helper.
 * @param {string} todayStr
 * @param {number} processingDays
 * @returns {string}
 */
export function getEarliestDeliveryDate(todayStr, processingDays) {
  return addDays(todayStr, processingDays);
}

/**
 * Calculates the latest selectable delivery date.
 * @param {string} todayStr
 * @param {number} maxDaysAhead
 * @returns {string}
 */
export function getLatestDeliveryDate(todayStr, maxDaysAhead) {
  return addDays(todayStr, maxDaysAhead);
}

/**
 * Returns today's YYYY-MM-DD date in the configured store IANA timezone.
 * @param {string} storeTimezone
 * @param {Date} [now]
 * @returns {string}
 */
export function getStoreTodayDate(storeTimezone, now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: storeTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

/**
 * Checks whether an IANA timezone string is supported by Intl.DateTimeFormat.
 * @param {unknown} tz
 * @returns {tz is string}
 */
function isValidTimeZone(tz) {
  if (typeof tz !== 'string' || tz.trim() === '') {
    return false;
  }
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses the shared Shop metafield JSON config and merges with safe defaults.
 * @param {unknown} rawValue
 * @returns {{ processingDays: number, maxDaysAhead: number, storeTimezone: string, holidays: string[] }}
 */
export function parseDeliveryConfig(rawValue) {
  let parsed = rawValue;
  if (typeof rawValue === 'string') {
    try {
      parsed = JSON.parse(rawValue);
    } catch {
      return { ...DEFAULT_DELIVERY_CONFIG };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_DELIVERY_CONFIG };
  }

  const config = /** @type {Record<string, unknown>} */ (parsed);

  const processingDays =
    typeof config.processingDays === 'number' &&
    Number.isInteger(config.processingDays) &&
    config.processingDays >= 0
      ? config.processingDays
      : DEFAULT_DELIVERY_CONFIG.processingDays;

  const maxDaysAhead =
    typeof config.maxDaysAhead === 'number' &&
    Number.isInteger(config.maxDaysAhead) &&
    config.maxDaysAhead >= processingDays
      ? config.maxDaysAhead
      : DEFAULT_DELIVERY_CONFIG.maxDaysAhead;

  const storeTimezone = isValidTimeZone(config.storeTimezone)
    ? config.storeTimezone
    : DEFAULT_DELIVERY_CONFIG.storeTimezone;

  const holidays = Array.isArray(config.holidays)
    ? config.holidays.filter((d) => isValidDateString(d))
    : DEFAULT_DELIVERY_CONFIG.holidays;

  return {
    processingDays,
    maxDaysAhead,
    storeTimezone,
    holidays,
  };
}

