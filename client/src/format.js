export function formatMoney(cents, currency = 'KES') {
  const amount = Number(cents || 0) / 100;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatNumber(value) {
  return new Intl.NumberFormat().format(Number(value || 0));
}

export function formatDate(iso) {
  if (!iso) return '-';
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function monthTitle(month) {
  if (!month) return '';
  const [year, mon] = month.split('-').map(Number);
  return new Date(year, mon - 1, 1).toLocaleDateString('en', {
    month: 'short',
    year: 'numeric',
  });
}

export function todayISO() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const iso = (year, monthIndex, day) =>
  `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export function presetRange(key) {
  const today = todayISO();
  const now = new Date(`${today}T00:00:00`);
  const year = now.getFullYear();
  const month = now.getMonth();

  if (key === 'this-month') return { from: iso(year, month, 1), to: today };
  if (key === 'last-month') {
    const first = new Date(year, month - 1, 1);
    const last = new Date(year, month, 0);
    return {
      from: iso(first.getFullYear(), first.getMonth(), 1),
      to: iso(last.getFullYear(), last.getMonth(), last.getDate()),
    };
  }
  if (key === 'this-year') return { from: iso(year, 0, 1), to: today };
  if (key === 'all') return { from: '1970-01-01', to: today };
  return { from: iso(year, month, 1), to: today };
}

export const RANGE_PRESETS = [
  { key: 'this-month', label: 'This month' },
  { key: 'last-month', label: 'Last month' },
  { key: 'this-year', label: 'This year' },
  { key: 'all', label: 'All time' },
];

export function matchesPreset(range, key) {
  const preset = presetRange(key);
  return preset.from === range.from && preset.to === range.to;
}

export function percentChange(current, previous) {
  if (previous === null || previous === undefined || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function amountToCents(value) {
  const cleaned = String(value ?? '').replace(/,/g, '').trim();
  const number = Number(cleaned);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100);
}

export function centsToInput(cents) {
  return (Number(cents || 0) / 100).toFixed(2);
}

export function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
}
