/**
 * Basic syntax colors for code blocks, as Pango markup. It knows comments,
 * strings, numbers, keywords and function calls for the common languages;
 * it does not parse the code, so unusual syntax is just left uncolored.
 */
import GLib from "gi://GLib";

const COLORS = {
  comment: "#7f848e",
  string: "#98c379",
  number: "#d19a66",
  keyword: "#c678dd",
  call: "#61afef",
};

const KEYWORDS = new Set(`
  and as async await break case catch class const continue def default del
  delete do done elif else esac except export extends false fi finally fn for
  from func function if impl import in interface let local match mut new nil
  None not null or package pass private protected pub public raise return self
  static struct super switch then this throw true True False try type typeof
  undefined use var void while with yield echo sudo
`.trim().split(/\s+/u));

// Languages whose comments start with #
const HASH_COMMENTS = new Set(["bash", "sh", "shell", "zsh", "python", "py", "ruby", "rb", "yaml", "yml", "toml", "perl", "r", "dockerfile", "makefile", "conf", "ini"]);

/**
 * @param {string} kind - Token kind
 * @param {string} text - Token text
 * @returns {string} Pango markup
 */
function span(kind, text) {
  const escaped = GLib.markup_escape_text(text, -1);
  const style = kind === "comment" ? ' font_style="italic"' : "";
  return `<span foreground="${COLORS[kind]}"${style}>${escaped}</span>`;
}

/**
 * @param {string} code - Source code
 * @param {string} lang - Language from the code fence
 * @returns {string} Pango markup
 */
export function highlight(code, lang) {
  const name = (lang || "").toLowerCase();
  let comment = String.raw`\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)`;
  if (HASH_COMMENTS.has(name)) comment = String.raw`#[^\n]*`;
  else if (["sql", "lua", "haskell", "hs"].includes(name)) comment = String.raw`--[^\n]*`;
  const token = new RegExp(
    `(${comment})` +
    String.raw`|("(?:\\[\s\S]|[^"\\\n])*"?|'(?:\\[\s\S]|[^'\\\n])*'?|` + "`(?:\\\\[\\s\\S]|[^`\\\\])*`?)" +
    String.raw`|\b(\d+(?:\.\d+)?)\b` +
    String.raw`|([A-Za-z_][\w]*)(?=\s*\()` +
    String.raw`|([A-Za-z_][\w]*)`,
    "gu"
  );

  let markup = "";
  let last = 0;
  for (const match of code.matchAll(token)) {
    markup += GLib.markup_escape_text(code.slice(last, match.index), -1);
    last = match.index + match[0].length;
    const [text, isComment, isString, isNumber, isCall, word] = match;
    if (isComment) markup += span("comment", text);
    else if (isString) markup += span("string", text);
    else if (isNumber) markup += span("number", text);
    else if (isCall) markup += span(KEYWORDS.has(isCall) ? "keyword" : "call", text);
    else if (KEYWORDS.has(word)) markup += span("keyword", text);
    else markup += GLib.markup_escape_text(text, -1);
  }
  return markup + GLib.markup_escape_text(code.slice(last), -1);
}
