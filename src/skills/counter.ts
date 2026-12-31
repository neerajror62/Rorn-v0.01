export function run(text: string): string {
  const idx = text.indexOf(":");
  const body = (idx >= 0 ? text.slice(idx + 1) : "").trim();
  const words = body ? body.split(/\s+/).length : 0;
  const lines = body ? body.split(/\r?\n/).length : 0;
  return `Shabd: ${words}, akshar: ${body.length}, lines: ${lines}`;
}
