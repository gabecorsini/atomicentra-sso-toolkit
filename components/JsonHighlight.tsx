import { cn } from "@/lib/utils";

/**
 * JsonHighlight — zero-dependency JSON syntax highlighter.
 * Accepts a pre-stringified JSON string and renders coloured spans.
 * Works in both server and client components (no hooks).
 */

type Token =
  | { type: "key"; text: string }
  | { type: "string"; text: string }
  | { type: "number"; text: string }
  | { type: "boolean"; text: string }
  | { type: "null"; text: string }
  | { type: "punct"; text: string }
  | { type: "plain"; text: string };

const TOKEN_RE =
  /("(?:[^"\\]|\\.)*")\s*(?=:)|("(?:[^"\\]|\\.)*")|([-+]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(\btrue\b|\bfalse\b)|(\bnull\b)|([{}\[\]:,])|([^\S\n]+|\n)|(.)/g;

function tokenise(json: string): Token[] {
  const tokens: Token[] = [];
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;
  while ((match = TOKEN_RE.exec(json)) !== null) {
    const [, key, str, num, bool, nil, punct, ws, other] = match;
    if (key)   tokens.push({ type: "key",     text: match[0] });
    else if (str)   tokens.push({ type: "string",  text: str });
    else if (num)   tokens.push({ type: "number",  text: num });
    else if (bool)  tokens.push({ type: "boolean", text: bool });
    else if (nil)   tokens.push({ type: "null",    text: nil });
    else if (punct) tokens.push({ type: "punct",   text: punct });
    else            tokens.push({ type: "plain",   text: ws ?? other ?? "" });
  }
  return tokens;
}

const COLORS: Partial<Record<Token["type"], string>> = {
  key: "var(--atomic-accent)",
  string: "var(--atomic-text)",
  number: "var(--atomic-text)",
  boolean: "var(--atomic-caution)",
  null: "var(--atomic-caution)",
};

interface JsonHighlightProps {
  /** Pre-stringified JSON (call JSON.stringify(val, null, 2) before passing in). */
  json: string;
  className?: string;
}

export function JsonHighlight({ json, className }: JsonHighlightProps) {
  const tokens = tokenise(json);
  return (
    <pre
      tabIndex={0}
      className={cn("terminal-output max-h-80 whitespace-pre px-4 py-3", className)}
    >
      {tokens.map((tok, i) => {
        const color = COLORS[tok.type];
        return color ? (
          <span key={i} style={{ color }}>
            {tok.text}
          </span>
        ) : (
          tok.text
        );
      })}
    </pre>
  );
}
