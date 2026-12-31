type Token =
  | { type: "num"; value: number }
  | { type: "op"; value: string }
  | { type: "paren"; value: "(" | ")" };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/\d|\./.test(ch)) {
      let numStr = "";
      let dots = 0;
      while (i < expr.length && (/\d/.test(expr[i]) || expr[i] === ".")) {
        if (expr[i] === ".") dots++;
        if (dots > 1) throw new Error("Invalid number");
        numStr += expr[i++];
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error("Invalid number");
      tokens.push({ type: "num", value });
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "paren", value: ch });
      i++;
      continue;
    }
    if ("+-*/%".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    throw new Error("Unexpected token");
  }
  return tokens;
}

class ZeroDivisionError extends Error {}

function evalTokens(tokens: Token[]): number {
  let pos = 0;

  function parseExpr(): number {
    let left = parseTerm();
    while (
      pos < tokens.length &&
      tokens[pos].type === "op" &&
      (tokens[pos].value === "+" || tokens[pos].value === "-")
    ) {
      const op = tokens[pos++].value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (
      pos < tokens.length &&
      tokens[pos].type === "op" &&
      (tokens[pos].value === "*" || tokens[pos].value === "/" || tokens[pos].value === "%")
    ) {
      const op = tokens[pos++].value;
      const right = parseUnary();
      if ((op === "/" || op === "%") && right === 0) {
        throw new ZeroDivisionError();
      }
      if (op === "*") left = left * right;
      else if (op === "/") left = left / right;
      else left = left % right;
    }
    return left;
  }

  function parseUnary(): number {
    if (pos < tokens.length && tokens[pos].type === "op" && tokens[pos].value === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (pos >= tokens.length) throw new Error("Unexpected end");
    const tok = tokens[pos++];
    if (tok.type === "num") return tok.value;
    if (tok.type === "paren" && tok.value === "(") {
      const val = parseExpr();
      const close = tokens[pos++];
      if (!close || close.type !== "paren" || close.value !== ")") {
        throw new Error("Unclosed paren");
      }
      return val;
    }
    throw new Error("Unexpected token");
  }

  const res = parseExpr();
  if (pos !== tokens.length) throw new Error("Trailing tokens");
  if (!Number.isFinite(res)) throw new Error("Overflow");
  return res;
}

export function run(text: string): string {
  try {
    const result = evalTokens(tokenize(text));
    return `${text.trim()} = ${result}`;
  } catch (err) {
    if (err instanceof ZeroDivisionError) {
      return "Zero se divide nahi kar sakte.";
    }
    return "Hisaab samajh nahi aaya. Aise likhein: 25*4+10";
  }
}
