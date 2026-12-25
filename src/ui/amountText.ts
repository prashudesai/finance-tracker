/** What was typed or pasted as plain digits: no commas, spaces or ₹, and paise to two places. */
export function cleanAmount(typed: string) {
  const sign = typed.trim().startsWith('-') ? '-' : '';
  const [whole = '', ...rest] = typed.replace(/[^\d.]/g, '').split('.');
  return `${sign}${whole}${rest.length > 0 ? `.${rest.join('').slice(0, 2)}` : ''}`;
}

/** Commas in the Indian style: 2080000 becomes 20,80,000. Anything after the point is kept. */
export function groupAmount(plain: string) {
  const [, sign = '', whole = '', rest = ''] = /^(-?)(\d*)(.*)$/.exec(plain) ?? [];
  const last = whole.slice(-3);
  const lead = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${lead ? `${lead},` : ''}${last}${rest}`;
}
