/**
 * Splits a model reply into markdown blocks for rendering.
 *
 * Blocks: {type: "code", lang, text}, {type: "heading", level, text},
 * {type: "quote", text}, {type: "list", ordered, items: [{marker, text}]},
 * {type: "rule"}, {type: "paragraph", text} and {type: "thinking"} while a
 * model is still reasoning.
 */

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s+(.*)$/u;

/**
 * Removes the reasoning that some local models print before answering
 * @param {string} text - Raw reply
 * @returns {string} Reply without reasoning
 */
function stripThinking(text) {
  let result = text.replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gu, "");
  // An unclosed tag means the model is still thinking
  const open = result.search(/<think(?:ing)?>/u);
  if (open !== -1) {
    result = result.slice(0, open);
  }
  return result.trim();
}

/**
 * @param {string} text - Model reply
 * @returns {object[]} Blocks in reading order
 */
export function parseMarkdown(text) {
  const cleaned = stripThinking((text ?? "").replace(/\r\n/gu, "\n"));
  if (!cleaned) {
    return text?.trim() ? [{ type: "thinking" }] : [];
  }

  const blocks = [];
  const lines = cleaned.split("\n");
  let paragraph = [];
  const flush = () => {
    const joined = paragraph.join("\n").trim();
    if (joined) blocks.push({ type: "paragraph", text: joined });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*```\s*([\w+#.-]*)/u.exec(line);
    let match;

    if (fence) {
      // A fence still open while streaming runs to the end of the reply
      flush();
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/u.test(lines[i]); i++) {
        code.push(lines[i]);
      }
      blocks.push({ type: "code", lang: fence[1] || "code", text: code.join("\n") });
    } else if ((match = /^(#{1,6})\s+(.*)$/u.exec(line))) {
      flush();
      blocks.push({ type: "heading", level: match[1].length, text: match[2] });
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/u.test(line)) {
      flush();
      blocks.push({ type: "rule" });
    } else if (line.startsWith(">")) {
      flush();
      const quote = [];
      for (; i < lines.length && lines[i].startsWith(">"); i++) {
        quote.push(lines[i].replace(/^>\s?/u, ""));
      }
      i--;
      blocks.push({ type: "quote", text: quote.join("\n") });
    } else if (LIST_ITEM.test(line)) {
      flush();
      const items = [];
      for (; i < lines.length && (match = LIST_ITEM.exec(lines[i])); i++) {
        items.push({ marker: match[1], text: match[2] });
      }
      i--;
      blocks.push({ type: "list", ordered: /\d/u.test(items[0].marker), items });
    } else if (!line.trim()) {
      flush();
    } else {
      paragraph.push(line);
    }
  }
  flush();
  return blocks;
}
