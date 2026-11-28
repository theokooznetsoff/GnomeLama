/**
 * Widgets for the conversation: message bubbles, markdown, code blocks and
 * file edits proposed by the model
 */
import Clutter from "gi://Clutter";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import St from "gi://St";
import { rgba, shadowCss } from "../lib/colors.js";
import { chooseSavePath, writeText } from "../lib/files.js";
import { highlight } from "../lib/highlight.js";
import { parseMarkdown } from "../lib/markdown.js";
import { trackerForActor } from "../lib/sources.js";
import { copyText, fileLabel, flashLabel, smallButton, textLabel, typingIndicator } from "./widgets.js";

// Terminals for the Execute button, with the argument that runs a command
const TERMINALS = [["ptyxis", "--"], ["kgx", "--"], ["gnome-terminal", "--"], ["x-terminal-emulator", "-e"]];

/**
 * Inline style of a message bubble, from the color settings
 * @param {Gio.Settings} settings - Extension settings
 * @param {boolean} isUser - User or model message
 * @returns {string} CSS
 */
export function bubbleStyle(settings, isUser) {
  const color = rgba(
    settings.get_string(isUser ? "user-message-color" : "ai-message-color"),
    settings.get_double("message-opacity")
  );
  return `background-color: ${color}; ${shadowCss(settings, "message-shadow")}`;
}

/**
 * @param {Gio.Settings} settings - Extension settings
 * @param {boolean} isUser - User or model message
 * @returns {St.BoxLayout} An empty bubble
 */
function bubble(settings, isUser) {
  const box = new St.BoxLayout({
    style_class: `copilot-bubble ${isUser ? "copilot-user" : "copilot-reply"}`,
    style: bubbleStyle(settings, isUser),
    orientation: Clutter.Orientation.VERTICAL,
    x_align: isUser ? Clutter.ActorAlign.END : Clutter.ActorAlign.FILL,
    x_expand: !isUser,
  });
  box._isUser = isUser;
  return box;
}

/**
 * The user's message with the names of its attachments
 * @param {Gio.Settings} settings - Extension settings
 * @param {string} text - Message
 * @param {object[]} attachments - Attached files
 * @returns {St.BoxLayout} The bubble
 */
export function userMessage(settings, text, attachments) {
  const box = bubble(settings, true);
  box.add_child(textLabel(text));
  attachments.forEach((file) => box.add_child(fileLabel(file, "copilot-file-label copilot-attachment-line")));
  return box;
}

/**
 * A short notice, such as an error, shown between messages
 * @param {string} text - Notice
 * @returns {St.Label} The notice
 */
export function notice(text) {
  return textLabel(text, "copilot-notice");
}

/**
 * Converts **bold**, *italic* and `code` to Pango markup
 * @param {string} text - Markdown text
 * @returns {string} Pango markup
 */
function inlineMarkup(text) {
  return GLib.markup_escape_text(text, -1)
    .replace(/`([^`\n]+)`/gu, "<tt>$1</tt>")
    .replace(/\*\*([^*\n]+)\*\*/gu, "<b>$1</b>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/gu, "$1<i>$2</i>");
}

/**
 * @param {string} text - Markdown text
 * @param {string} [styleClass] - Style class
 * @returns {St.Label} A label showing inline markdown
 */
function markupLabel(text, styleClass) {
  const label = textLabel("", styleClass);
  label.clutter_text.set_markup(inlineMarkup(text));
  return label;
}

/**
 * Runs a script in a new terminal. Only called from the Execute button.
 * @param {string} script - Bash script
 * @returns {boolean} Whether a terminal started
 */
function runInTerminal(script) {
  const terminal = TERMINALS.find(([name]) => GLib.find_program_in_path(name));
  if (!terminal || !script.trim()) return false;
  // The script is one argv entry, so nothing needs quoting
  Gio.Subprocess.new([terminal[0], terminal[1], "bash", "-c", `${script.trim()}\nexec bash`], Gio.SubprocessFlags.NONE);
  return true;
}

/**
 * A code block or file with a header of buttons
 * @param {string} title - Language or file name
 * @param {string} text - Content
 * @param {St.Button[]} [buttons] - Header buttons after Copy
 * @param {string} [lang] - Language for highlighting, if not the title
 * @returns {St.BoxLayout} The block
 */
function codeCard(title, text, buttons = [], lang = "") {
  const card = new St.BoxLayout({ style_class: "copilot-code", orientation: Clutter.Orientation.VERTICAL, x_expand: true });
  const header = new St.BoxLayout({ style_class: "copilot-code-header", x_expand: true });
  header.add_child(new St.Label({ text: title, style_class: "copilot-code-title", x_expand: true, y_align: Clutter.ActorAlign.CENTER }));
  header.add_child(smallButton("Copy", (button) => {
    copyText(text);
    flashLabel(button, "Copied");
  }));
  buttons.forEach((button) => header.add_child(button));
  card.add_child(header);
  const code = textLabel("", "copilot-code-text");
  code.clutter_text.set_markup(highlight(text, lang || title));
  card.add_child(code);
  return card;
}

/**
 * @param {object} block - Markdown block
 * @returns {Clutter.Actor} Its widget
 */
function blockWidget(block) {
  switch (block.type) {
    case "code": {
      const isShell = ["bash", "sh", "shell", "zsh"].includes(block.lang);
      const run = isShell && smallButton("Execute", (button) => {
        flashLabel(button, runInTerminal(block.text) ? "Started" : "No terminal found", 2000);
      }, "copilot-run");
      return codeCard(block.lang, block.text, run ? [run] : [], block.lang);
    }
    case "heading":
      return markupLabel(block.text, `copilot-heading copilot-h${Math.min(block.level, 3)}`);
    case "quote":
      return markupLabel(block.text, "copilot-quote");
    case "thinking":
      return typingIndicator("Thinking");
    case "rule":
      return new St.Widget({ style_class: "copilot-rule", x_expand: true });
    case "list": {
      const list = new St.BoxLayout({ style_class: "copilot-list", orientation: Clutter.Orientation.VERTICAL });
      block.items.forEach((item, i) => {
        const row = new St.BoxLayout({ x_expand: true });
        const marker = block.ordered ? `${i + 1}.` : "•";
        row.add_child(new St.Label({ text: marker, style_class: "copilot-list-marker" }));
        row.add_child(markupLabel(item.text));
        list.add_child(row);
      });
      return list;
    }
    default:
      return markupLabel(block.text);
  }
}

/**
 * Shows the files the model edited, with Copy, Save As and Apply
 * @param {St.BoxLayout} box - Reply bubble
 * @param {object} edits - `{summary, files}`
 * @param {object[]} attachments - Files the user sent, to find paths for Apply
 * @param {Function} onNotice - Shows a notice in the conversation
 */
function renderEdits(box, edits, attachments, onNotice) {
  if (edits.summary) box.add_child(markupLabel(edits.summary));
  for (const file of edits.files) {
    const source = attachments.find((a) => a.name === file.filename && a.path && a.writable);
    const save = smallButton("Save As", async () => {
      try {
        const path = await chooseSavePath(file.filename);
        if (path) {
          await writeText(path, file.content);
          onNotice(`Saved to ${path}`);
        }
      } catch (error) {
        onNotice(`Could not save ${file.filename}: ${error.message}`);
      }
    });
    const buttons = [save];
    if (source) {
      buttons.push(smallButton(`Apply to ${file.filename}`, async (button) => {
        try {
          await writeText(source.path, file.content);
          flashLabel(button, "Applied");
          onNotice(`Changes written to ${source.path}`);
        } catch (error) {
          onNotice(`Could not write ${source.path}: ${error.message}`);
        }
      }, "copilot-run"));
    }
    box.add_child(codeCard(file.filename, file.content, buttons));
  }
}

/**
 * A model reply that is filled in while it streams
 * @param {Gio.Settings} settings - Extension settings
 * @param {boolean} editing - Whether file edits (JSON) are expected
 * @returns {{actor: St.BoxLayout, update: Function, finish: Function}} The reply
 */
export function reply(settings, editing) {
  const box = bubble(settings, false);
  const tracker = trackerForActor(box);
  let pending = "";
  let idleId = 0;

  const render = (text) => {
    box.destroy_all_children();
    parseMarkdown(text).forEach((block) => box.add_child(blockWidget(block)));
  };

  box.add_child(typingIndicator(editing ? "Editing files" : ""));
  return {
    actor: box,
    // Rendering is batched so fast streams do not rebuild the bubble per token
    update(text) {
      if (editing) return;
      pending = text;
      idleId ||= tracker.idle(() => {
        idleId = 0;
        render(pending);
      });
    },
    finish({ text, edits }, attachments, onNotice) {
      tracker.remove(idleId);
      idleId = 0;
      if (edits) {
        box.destroy_all_children();
        renderEdits(box, edits, attachments, onNotice);
      } else {
        render(text);
      }
      if (!box.get_n_children()) box.destroy();
    },
  };
}
