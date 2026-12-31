export function run(text: string): string {
  const idx = text.indexOf(":");
  const payload = idx >= 0 ? text.slice(idx + 1) : text;
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch (e) {
    return `JSON galat hai: ${e instanceof Error ? e.message : String(e)}`;
  }
}
