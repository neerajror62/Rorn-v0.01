export function run(text: string): string {
  const hexa = text.match(/#([0-9a-fA-F]{6})\b/);
  let r: number;
  let g: number;
  let b: number;
  if (hexa) {
    r = parseInt(hexa[1].slice(0, 2), 16);
    g = parseInt(hexa[1].slice(2, 4), 16);
    b = parseInt(hexa[1].slice(4, 6), 16);
  } else {
    const nums = (text.match(/\d+/g) ?? []).map((n) => parseInt(n, 10));
    if (nums.length !== 3 || Math.max(...nums) > 255) {
      return "Aise likhein: color #3b82f6 ya color 59 130 246";
    }
    [r, g, b] = nums;
  }
  const h = [r, g, b].map((v) => v.toString(16).toUpperCase().padStart(2, "0")).join("");
  return `HEX: #${h}\nRGB: ${r}, ${g}, ${b}\nCompose: Color(0xFF${h})\nXML: <color name="my_color">#${h}</color>`;
}
