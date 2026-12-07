const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const isValidDateString = (value) => {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
};

export const getTodayIST = (now = new Date()) => {
  const istDate = new Date(now.getTime() + IST_OFFSET_MS);
  return istDate.toISOString().slice(0, 10);
};

export const isPastDate = (dateStr, now = new Date()) => {
  if (!isValidDateString(dateStr)) return true;
  return dateStr < getTodayIST(now);
};

export const countInclusiveDays = (checkIn, checkOut) => {
  if (!isValidDateString(checkIn) || !isValidDateString(checkOut)) {
    throw new Error('Invalid date format; expected YYYY-MM-DD');
  }
  if (checkOut < checkIn) {
    throw new Error('Check-out date cannot be before check-in date');
  }
  const start = Date.parse(`${checkIn}T00:00:00Z`);
  const end = Date.parse(`${checkOut}T00:00:00Z`);
  return Math.round((end - start) / (24 * 60 * 60 * 1000)) + 1;
};

export const datesOverlap = (fromA, toA, fromB, toB) => fromA <= toB && toA >= fromB;

export const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * 60 * 1000);

export const normalizeDateQuery = (raw) => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === 'today') return getTodayIST();
  return trimmed;
};

export const getIstDayRange = (dateStr) => {
  if (!isValidDateString(dateStr)) {
    throw new Error('Invalid date format; expected YYYY-MM-DD');
  }
  return {
    $gte: new Date(`${dateStr}T00:00:00.000+05:30`),
    $lte: new Date(`${dateStr}T23:59:59.999+05:30`)
  };
};
