function parseDateDMY(s: string): Date | null {
  const [dStr, mStr, yStr] = s.split("-");
  const d = parseInt(dStr, 10);
  const m = parseInt(mStr, 10);
  const y = parseInt(yStr, 10);
  if (!d || !m || !y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

export function run(text: string): string {
  const matches = text.match(/\d{1,2}-\d{1,2}-\d{4}/g) ?? [];
  if (matches.length !== 2) {
    return "Do sahi tareekh likhein: days 29-12-2026 15-01-2027";
  }
  const a = parseDateDMY(matches[0]);
  const b = parseDateDMY(matches[1]);
  if (!a || !b) {
    return "Do sahi tareekh likhein: days 29-12-2026 15-01-2027";
  }
  const days = Math.round(Math.abs(b.getTime() - a.getTime()) / 86_400_000);
  return `Dono ke beech ${days} din hain.`;
}
