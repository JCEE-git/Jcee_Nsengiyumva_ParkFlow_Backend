export const PLATE_RE = /^R[A-Z]{2} \d{3} [A-Z]$/;
export function normalizePlate(s = '') {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = c.match(/^(R[A-Z]{2})(\d{3})([A-Z])$/);
  return m ? `${m[1]} ${m[2]} ${m[3]}` : s.toUpperCase().replace(/\s+/g, ' ').trim();
}
