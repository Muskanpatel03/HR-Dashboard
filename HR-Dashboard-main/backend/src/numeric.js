const MULTIPLIERS = {
  thousand: 1_000,
  k: 1_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  l: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
};

function round2(value) {
  const number = Number(value);
  return Number((number + Number.EPSILON * Math.sign(number)).toFixed(2));
}

function parseNumericInput(value, unit) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const normalized = unit === 'lakh' && Math.abs(value) >= 100_000 ? value / 100_000 : value;
    return round2(normalized);
  }

  let text = String(value).trim().toLowerCase().replace(/[₹,\s\u00a0]/g, '');
  text = text.replace(/^inr/, '').replace(/inr$/, '');
  text = text.replace(/^[^0-9+.-]+/, '');
  const match = text.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))([a-z]+)?$/);
  if (!match) return null;

  const amount = Number(match[1]);
  if (!Number.isFinite(amount)) return null;
  const suffix = match[2];
  const multiplier = suffix ? MULTIPLIERS[suffix] : 1;
  if (!multiplier) return null;

  let normalized = amount * multiplier;
  if (unit === 'lakh') {
    if (suffix && ['lakh', 'lakhs', 'lac', 'lacs', 'l'].includes(suffix)) normalized = amount;
    else if (!suffix && Math.abs(normalized) >= 100_000) normalized /= 100_000;
    else if (suffix) normalized /= 100_000;
  }
  return round2(normalized);
}

module.exports = { parseNumericInput };
