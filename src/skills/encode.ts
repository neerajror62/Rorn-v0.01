export function run(text: string): string {
  const idx = text.indexOf(":");
  const head = idx >= 0 ? text.slice(0, idx) : text;
  const body = (idx >= 0 ? text.slice(idx + 1) : "").trim();
  try {
    if (head.toLowerCase().includes("decode")) {
      const normalized = body.replace(/\s+/g, "");
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
        return "Ye sahi base64 text nahi hai.";
      }
      const buf = Buffer.from(normalized, "base64");
      if (buf.toString("base64") !== normalized) {
        return "Ye sahi base64 text nahi hai.";
      }
      return buf.toString("utf-8");
    }
    return Buffer.from(body, "utf-8").toString("base64");
  } catch {
    return "Ye sahi base64 text nahi hai.";
  }
}
