const FACTORS: Record<string, number> = {
  "km:miles": 0.621371,
  "m:ft": 3.28084,
  "kg:lb": 2.204623,
  "gb:mb": 1024,
  "cm:inch": 0.393701,
};

const PATTERN = /^(-?\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|in|se)\s+([a-z]+)$/;

export function run(text: string): string {
  const m = text.trim().toLowerCase().match(PATTERN);
  if (!m) {
    return "Ye unit nahi aata. Try: 5 km to miles, 100 c to f, 2 gb to mb";
  }
  const n = parseFloat(m[1]);
  const a = m[2];
  const b = m[3];
  let out: number;
  if (a === "c" && b === "f") {
    out = (n * 9) / 5 + 32;
  } else if (a === "f" && b === "c") {
    out = ((n - 32) * 5) / 9;
  } else if (`${a}:${b}` in FACTORS) {
    out = n * FACTORS[`${a}:${b}`];
  } else if (`${b}:${a}` in FACTORS) {
    out = n / FACTORS[`${b}:${a}`];
  } else {
    return "Ye unit nahi aata. Try: 5 km to miles, 100 c to f, 2 gb to mb";
  }
  const rounded = Number(out.toFixed(3));
  return `${n} ${a} = ${rounded} ${b}`;
}
