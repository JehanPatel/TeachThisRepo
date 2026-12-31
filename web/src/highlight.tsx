import React from "react";

const KEYWORDS = new Set([
  "import", "from", "export", "default", "function", "async", "await", "return",
  "const", "let", "var", "class", "extends", "implements", "interface", "type",
  "if", "else", "for", "while", "do", "switch", "case", "break", "continue",
  "try", "catch", "finally", "throw", "new", "typeof", "instanceof", "in", "of",
  "true", "false", "null", "undefined", "void", "def", "None", "True", "False",
  "elif", "pass", "with", "as", "yield", "lambda", "func", "package", "struct",
  "pub", "fn", "mut", "impl", "match", "enum", "use", "mod",
]);

const TOKEN_RE =
  /(\/\/.*$|#.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/gm;

export function highlightLine(line: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }

    const tok = match[0];
    if (tok.startsWith("//") || tok.startsWith("/*") || tok.startsWith("#")) {
      parts.push(
        <span key={match.index} className="tok-comment">
          {tok}
        </span>
      );
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith("`")) {
      parts.push(
        <span key={match.index} className="tok-string">
          {tok}
        </span>
      );
    } else if (/^\d/.test(tok)) {
      parts.push(
        <span key={match.index} className="tok-number">
          {tok}
        </span>
      );
    } else if (KEYWORDS.has(tok)) {
      parts.push(
        <span key={match.index} className="tok-keyword">
          {tok}
        </span>
      );
    } else {
      parts.push(tok);
    }

    lastIndex = match.index + tok.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts.length > 0 ? parts : " ";
}
