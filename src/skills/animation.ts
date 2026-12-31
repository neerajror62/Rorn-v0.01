const KINDS: Record<string, string> = {
  ghum: "rotate(360deg)",
  rotate: "rotate(360deg)",
  uchh: "translateY(-40px)",
  bounce: "translateY(-40px)",
  slide: "translateX(100px)",
  zoom: "scale(1.5)",
};

export function run(text: string): string {
  const low = text.toLowerCase();
  let move = "scale(1.2)";
  for (const [k, v] of Object.entries(KINDS)) {
    if (low.includes(k)) {
      move = v;
      break;
    }
  }
  return `<style>\n@keyframes a { to { transform: ${move}; } }\n.box { width:100px; height:100px; background:#3b82f6; animation:a 1s infinite alternate; }\n</style>\n<div class="box"></div>`;
}
