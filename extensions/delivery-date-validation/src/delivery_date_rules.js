// @ts-check

export const DEFAULT_DELIVERY_CONFIG = {
  processingDays: 2,
  maxDaysAhead: 30,
  holidays: /** @type {string[]} */ ([]),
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
 * Parses the shared Shop metafield jsonValue and merges with safe defaults.
 * @param {unknown} rawValue
 * @returns {{ processingDays: number, maxDaysAhead: number, holidays: string[] }}
 */
export function parseDeliveryConfig(rawValue) {
  let parsed = rawValue;
  if (typeof rawValue === 'string') {
    try {
      parsed = JSON.parse(rawValue);
    } catch {
      return { ...DEFAULT_DELIVERY_CONFIG, holidays: [] };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ...DEFAULT_DELIVERY_CONFIG, holidays: [] };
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

  const holidays = Array.isArray(config.holidays)
    ? config.holidays.filter((d) => isValidDateString(d))
    : [];

  return {
    processingDays,
    maxDaysAhead,
    holidays,
  };
}

/**
 * Validates the selected delivery date against store date and business rules.
 * Returns null if valid, or a customer-friendly error message if invalid.
 * @param {{ selectedDate: string | null | undefined, todayDate: string, config: { processingDays: number, maxDaysAhead: number, holidays: string[] } }} params
 * @returns {string | null}
 */
export function validateDeliveryDate({ selectedDate, todayDate, config }) {
  const trimmedDate = typeof selectedDate === 'string' ? selectedDate.trim() : '';

  if (trimmedDate === '') {
    return 'Please select a preferred delivery date before completing checkout.';
  }

  if (!isValidDateString(trimmedDate)) {
    return 'Please enter a valid delivery date in YYYY-MM-DD format.';
  }

  const minDate = getEarliestDeliveryDate(todayDate, config.processingDays);
  const maxDate = getLatestDeliveryDate(todayDate, config.maxDaysAhead);

  if (trimmedDate < minDate) {
    return `Delivery date must be on or after ${minDate} (${config.processingDays}-day processing).`;
  }

  if (trimmedDate > maxDate) {
    return `Delivery date cannot be more than ${config.maxDaysAhead} days from today (latest: ${maxDate}).`;
  }

  if (isSunday(trimmedDate)) {
    return 'Deliveries are not available on Sundays. Please choose another date.';
  }

  if (config.holidays.includes(trimmedDate)) {
    return 'Deliveries are not available on the selected holiday. Please choose another date.';
  }

  return null;
}

