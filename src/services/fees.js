// Pure pricing logic: grace period, hourly billing rounded up, daily cap per 24h block.
export function calculateFee({ entryTime, exitTime, rule }) {
  if (!rule) throw new Error('Pricing rule is required');
  const minutes = Math.max(0, Math.ceil((new Date(exitTime) - new Date(entryTime)) / 60000));
  if (minutes <= rule.grace_minutes) return { minutes, hours: 0, amount: 0 };
  const hours = Math.ceil(minutes / 60);
  const cap = rule.daily_cap * Math.ceil(minutes / 1440);
  return { minutes, hours, amount: Math.min(hours * rule.hourly_rate, cap) };
}
