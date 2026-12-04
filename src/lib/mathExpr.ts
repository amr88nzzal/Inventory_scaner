/**
 * Safely evaluates simple arithmetic expressions used in inventory quantity inputs
 * (e.g. "6*24", "6*24+3", "48/2", "(2+4)*12", including Arabic digits & operators).
 * Never uses eval() or Function().
 */

export interface QtyEvaluation {
  value: number | null;
  isExpression: boolean;
  normalized: string;
}

export function normalizeNumericExpressionInput(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٫,،]/g, ".")
    .replace(/[×✕✖xX＊]/g, "*")
    .replace(/[÷／]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/[^0-9.+\-*/()\s]/g, "");
}

export function evaluateQuantityExpression(raw: string): QtyEvaluation {
  const normalized = normalizeNumericExpressionInput(raw).replace(/\s+/g, "");
  if (!normalized) {
    return { value: null, isExpression: false, normalized: "" };
  }

  const isExpression = /[+\-*/()]/.test(normalized);

  // Fast path for plain numbers
  if (!isExpression) {
    if (!/^\d*\.?\d+$/.test(normalized)) {
      return { value: null, isExpression: false, normalized };
    }
    const num = Number(normalized);
    return {
      value: Number.isFinite(num) ? num : null,
      isExpression: false,
      normalized,
    };
  }

  // Tokenize
  const tokens: string[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if ("+-*/()".includes(ch)) {
      tokens.push(ch);
      i++;
    } else if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotCount = 0;
      while (i < normalized.length && /[0-9.]/.test(normalized[i])) {
        if (normalized[i] === ".") dotCount++;
        numStr += normalized[i];
        i++;
      }
      if (dotCount > 1 || numStr === ".") {
        return { value: null, isExpression, normalized };
      }
      tokens.push(numStr);
    } else {
      return { value: null, isExpression, normalized };
    }
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (peek() === "*" || peek() === "/") {
      const op = consume();
      const right = parseFactor();
      if (right === null) return null;
      if (op === "/") {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    const t = peek();
    if (t === undefined) return null;
    if (t === "+") {
      consume();
      return parseFactor();
    }
    if (t === "-") {
      consume();
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (t === "(") {
      consume();
      const inner = parseExpression();
      if (inner === null || peek() !== ")") return null;
      consume();
      return inner;
    }
    consume();
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return { value: null, isExpression, normalized };
  }

  // Round floating-point noise up to 4 decimal places
  const rounded = Math.round(result * 10000) / 10000;
  return { value: rounded, isExpression, normalized };
}
