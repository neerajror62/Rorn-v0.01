import crypto from "node:crypto";

const CHARS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%&*?";

export function run(text: string): string {
  const m = text.match(/\d+/);
  const size = m ? Math.min(Math.max(parseInt(m[0], 10), 8), 64) : 16;
  let out = "";
  for (let i = 0; i < size; i++) {
    out += CHARS[crypto.randomInt(CHARS.length)];
  }
  return out;
}
