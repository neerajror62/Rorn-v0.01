const VOCAB = `android architecture structure database permission permissions kotlin rust tokio
example skill skills library camera gitignore password compose network
lifecycle gradle animation publish testing manifest layout download notification`
  .trim()
  .split(/\s+/);

const SHORT: Record<string, string> = {
  h: "hai",
  bje: "baje",
  bnaye: "banaye",
  bnao: "banao",
  kese: "kaise",
  kro: "karo",
};

const KEEP = new Set([
  "must",
  "just",
  "dust",
  "trust",
  "rest",
  "skin",
  "kill",
  "till",
  "will",
  "posed",
  "camel",
]);

export function oneEdit(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < Math.min(a.length, b.length) && a[i] === b[i]) {
    i++;
  }
  return (
    a.slice(i + 1) === b.slice(i) ||
    a.slice(i) === b.slice(i + 1) ||
    a.slice(i + 1) === b.slice(i + 1) ||
    (a.length === b.length &&
      a.slice(i, i + 2) === b.slice(i, i + 2).split("").reverse().join("") &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

export function word(w: string): string {
  const low = w.toLowerCase();
  if (low in SHORT) return SHORT[low];
  if (low.length < 4 || VOCAB.includes(low) || KEEP.has(low)) return w;
  const near = VOCAB.filter((v) => oneEdit(low, v));
  if (near.length === 0) return w;
  return near.reduce((best, cur) => (cur.length < best.length ? cur : best));
}

export function fix(text: string): string {
  return text.replace(/[A-Za-z]+/g, (m) => word(m));
}
