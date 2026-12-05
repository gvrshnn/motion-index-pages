export function contactHref(value) {
  if (typeof value !== 'string') return '';
  const address = value.trim();
  if (/^mailto:[^\s@?]+@[^\s@?]+$/i.test(address)) return address;
  if (/^tel:\+?[\d ().-]+$/i.test(address) && /\d/.test(address)) return address;
  try {
    const url = new URL(address);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}
