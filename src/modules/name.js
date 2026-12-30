/**
 * A first name to greet with. An email address never shows as a name:
 * "vishnupriyakumaar@gmail.com" becomes "Vishnupriyakumaar", "sam.k_7mps@x.in" becomes "Sam".
 */
export function friendlyName(raw) {
  let s = String(raw || '').trim();
  if (s.includes('@')) s = s.split('@')[0].replace(/[._\-+]+/g, ' ').replace(/\d+/g, ' ');
  const first = s.split(/\s+/).find((w) => /\p{L}/u.test(w)) || '';
  if (!first) return '';
  return first.charAt(0).toLocaleUpperCase() + first.slice(1);
}
