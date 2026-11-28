/**
 * The message box at the bottom of the panel: attachments, text and
 * the attach and send buttons
 */
import Clutter from "gi://Clutter";
import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Pango from "gi://Pango";
import St from "gi://St";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import { rgba, shadowCss } from "../lib/colors.js";
import { chooseFile, loadAttachment } from "../lib/files.js";
import { SourceTracker } from "../lib/sources.js";
import { showDialog } from "./dialog.js";
import { fileIcon, iconButton, withChildren } from "./widgets.js";

// Text attachments longer than this ask before being sent in full
const MAX_TEXT_LENGTH = 16000;
// Pastes with a line break or longer than this become an attachment
const PASTE_AS_FILE_LENGTH = 300;
// Height of one empty line of the message box, as a fraction of the screen
const ENTRY_HEIGHT_FRACTION = 0.01;

/**
 * A text box that is always as tall as its text. The scroll view around it
 * sizes its content by the minimum height, so without this long messages
 * were cut off instead of scrolling.
 */
const GrowingEntry = GObject.registerClass(
  class GrowingEntry extends St.Entry {
    vfunc_get_preferred_height(forWidth) {
      const [, natural] = super.vfunc_get_preferred_height(forWidth);
      return [natural, natural];
    }
  }
);

export class Composer {
  /**
   * @param {object} options - Dependencies
   * @param {Gio.Settings} options.settings - Extension settings
   * @param {string} options.extensionPath - Extension folder
   * @param {St.Widget} options.dialogLayer - Where dialogs are shown
   * @param {Function} options.onSend - Called with (text, attachments)
   * @param {Function} options.onStop - Called when Stop is pressed
   * @param {Function} options.onNotice - Shows a notice in the conversation
   */
  constructor({ settings, extensionPath, dialogLayer, onSend, onStop, onNotice }) {
    this._settings = settings;
    this._dialogLayer = dialogLayer;
    this._onSend = onSend;
    this._onStop = onStop;
    this._onNotice = onNotice;
    this._attachments = [];
    this._busy = false;
    this._sources = new SourceTracker();

    this.actor = new St.BoxLayout({ style_class: "copilot-composer", orientation: Clutter.Orientation.VERTICAL, reactive: true });
    // St.Entry does not focus its text on a click outside the text itself,
    // so any click in the box that is not on a button focuses the text
    this.actor.connect("button-press-event", (_actor, event) => {
      if (!(global.stage.get_event_actor(event) instanceof St.Button)) this.focus();
      return Clutter.EVENT_PROPAGATE;
    });

    this._chips = new St.Widget({
      style_class: "copilot-chips",
      layout_manager: new Clutter.FlowLayout({ column_spacing: 8, row_spacing: 8 }),
      visible: false,
    });

    this._entry = new GrowingEntry({ style_class: "copilot-entry", hint_text: "Ask anything…", can_focus: true, x_expand: true });
    const text = this._entry.clutter_text;
    text.single_line_mode = false;
    text.line_wrap = true;
    text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
    text.connect("key-press-event", (_actor, event) => this._onKeyPress(event));
    text.connect("cursor-changed", () => this._scrollToCursor());
    // Long messages scroll instead of pushing the conversation away
    this._entryScroll = new St.ScrollView({
      style_class: "copilot-entry-scroll",
      hscrollbar_policy: St.PolicyType.NEVER,
      vscrollbar_policy: St.PolicyType.AUTOMATIC,
      // The scrollbar floats over the text's padding, so the text keeps the
      // same width (and the same line breaks) whether it is shown or not
      overlay_scrollbars: true,
      child: withChildren(new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL }), [this._entry]),
    });

    this._attach = iconButton({ icon: "file-icon.svg", extensionPath, label: "Attach a file" });
    this._attach.connect("clicked", () => this._chooseAndAttach());
    this._sendIcons = ["send-icon.svg", "stop-icon.svg"].map((file) =>
      Gio.icon_new_for_string(`${extensionPath}/icons/${file}`)
    );
    this._send = iconButton({ icon: "send-icon.svg", extensionPath, label: "Send", styleClass: "copilot-send" });
    this._send.connect("clicked", () => this._sendOrStop());

    const row = new St.BoxLayout({ style_class: "copilot-composer-buttons" });
    row.add_child(this._attach);
    row.add_child(new St.Widget({ x_expand: true }));
    row.add_child(this._send);

    this.actor.add_child(this._chips);
    this.actor.add_child(this._entryScroll);
    this.actor.add_child(row);
    this.applyStyle();
  }

  /**
   * Applies the appearance settings
   * @param {number} gap - Space around the box, in pixels
   * @param {number} panelHeight - Height of the panel, in pixels
   */
  applyStyle(gap, panelHeight) {
    const s = this._settings;
    const background = rgba(s.get_string("input-container-background-color"), s.get_double("input-container-opacity"));
    this.actor.set_style(`background-color: ${background}; ${shadowCss(s)} margin: 6px ${gap}px ${gap}px;`);
    // Long messages grow up to a sixth of the panel, then scroll
    this._entryScroll.set_style(`max-height: ${Math.round(panelHeight / 6)}px;`);

    const minHeight = Math.round(Main.layoutManager.primaryMonitor.height * ENTRY_HEIGHT_FRACTION);
    this._entry.set_style(`min-height: ${minHeight}px; color: ${s.get_string("text-color")};`);

    this._attach.child.icon_size = Math.round(16 * s.get_double("button-icon-scale"));
    this._send.child.icon_size = Math.round(16 * s.get_double("send-button-icon-scale"));
    const size = s.get_double("file-box-size");
    this._chips.get_children().forEach((tile) => tile.set_size(size, size));
  }

  /** Keeps the cursor in view while a long message scrolls */
  _scrollToCursor() {
    this._sources.remove(this._cursorId);
    // Wait for the new line to be laid out
    this._cursorId = this._sources.idle(() => {
      this._cursorId = 0;
      const text = this._entry.clutter_text;
      const rect = text.get_cursor_rect();
      const [, y] = text.get_transformed_position();
      const [, top] = this._entry.get_parent().get_transformed_position();
      // Include the text box's own padding above and below the line
      const cursorTop = Math.max(0, y - top + rect.get_y() - 8);
      const cursorBottom = y - top + rect.get_y() + rect.get_height() + 6;
      const adjustment = this._entryScroll.vadjustment;
      if (cursorTop < adjustment.value) adjustment.value = cursorTop;
      else if (cursorBottom > adjustment.value + adjustment.page_size) adjustment.value = cursorBottom - adjustment.page_size;
    });
  }

  /**
   * Switches the send button to Stop while a reply streams
   * @param {boolean} busy - Whether a reply is streaming
   * @param {boolean} [hasHistory] - Whether the conversation has started
   */
  setBusy(busy, hasHistory = true) {
    this._busy = busy;
    this._send.child.gicon = this._sendIcons[busy ? 1 : 0];
    this._send.accessible_name = busy ? "Stop" : "Send";
    this._entry.hint_text = hasHistory ? "Reply…" : "Ask anything…";
  }

  /** Puts the keyboard focus in the text box */
  focus() {
    this._entry.clutter_text.grab_key_focus();
  }

  _onKeyPress(event) {
    const key = event.get_key_symbol();
    const state = event.get_state();
    const text = this._entry.clutter_text;

    if (key === Clutter.KEY_Return || key === Clutter.KEY_KP_Enter) {
      if (state & (Clutter.ModifierType.SHIFT_MASK | Clutter.ModifierType.CONTROL_MASK)) {
        text.insert_text("\n", text.get_cursor_position());
      } else {
        this._sendOrStop();
      }
      return Clutter.EVENT_STOP;
    }

    if ((state & Clutter.ModifierType.CONTROL_MASK) && (key === Clutter.KEY_v || key === Clutter.KEY_V)) {
      this._paste();
      return Clutter.EVENT_STOP;
    }
    return Clutter.EVENT_PROPAGATE;
  }

  /**
   * Pastes the clipboard: files copied in a file manager are attached, long
   * text becomes an attachment, and short text is typed into the box
   */
  _paste() {
    const clipboard = St.Clipboard.get_default();
    const type = St.ClipboardType.CLIPBOARD;
    const text = this._entry.clutter_text;

    if (clipboard.get_mimetypes(type).includes("text/uri-list")) {
      clipboard.get_content(type, "text/uri-list", (_clipboard, bytes) => {
        const uris = new TextDecoder().decode(bytes.get_data() ?? new Uint8Array()).split(/\r?\n/u);
        uris.filter((uri) => uri.startsWith("file://"))
          .map((uri) => Gio.File.new_for_uri(uri).get_path())
          .reduce((previous, path) => previous.then(() => this._attachPath(path)), Promise.resolve());
      });
      return;
    }

    clipboard.get_text(type, (_clipboard, pasted) => {
      if (!pasted || !this._entry) return;
      if (pasted.includes("\n") || pasted.length > PASTE_AS_FILE_LENGTH) {
        this._addAttachment({ kind: "text", name: "Pasted text", path: null, text: pasted, writable: false });
      } else {
        text.insert_text(pasted, text.get_cursor_position());
      }
    });
  }

  _sendOrStop() {
    if (this._busy) {
      this._onStop();
      return;
    }
    const message = this._entry.get_text().trim();
    if (!message) return;
    const attachments = this._attachments;
    this._entry.set_text("");
    this._attachments = [];
    this._chips.destroy_all_children();
    this._chips.hide();
    this._onSend(message, attachments);
  }

  async _chooseAndAttach() {
    try {
      const path = await chooseFile();
      if (path) await this._attachPath(path);
    } catch (error) {
      this._onNotice(error.message);
    }
  }

  /**
   * Loads a file and asks how the model may use it
   * @param {string} path - File to attach
   */
  async _attachPath(path) {
    let file;
    try {
      if (!this._entry) return;
      file = await loadAttachment(path);
    } catch (error) {
      this._onNotice(error.message);
      return;
    }

    if (file.kind === "text" && file.text.length > MAX_TEXT_LENGTH) {
      const action = await showDialog(this._dialogLayer, {
        title: "Large file",
        message: `${file.name} is longer than ${MAX_TEXT_LENGTH} characters. Models with a large context window can still read it.`,
        buttons: [
          { label: "Cancel", action: "cancel" },
          { label: "Shorten", action: "truncate" },
          { label: "Attach all", action: "all" },
        ],
      });
      if (action === "cancel") return;
      if (action === "truncate") file.text = `${file.text.slice(0, MAX_TEXT_LENGTH)}\n…(shortened)`;
    }

    if (file.kind === "text") {
      const action = await showDialog(this._dialogLayer, {
        title: "Attach file",
        message: `Should the model only read ${file.name}, or may it suggest edits you can apply?`,
        buttons: [
          { label: "Cancel", action: "cancel" },
          { label: "Read only", action: "read" },
          { label: "Allow edits", action: "edit" },
        ],
      });
      if (action === "cancel") return;
      file.editable = action === "edit";
    }

    if (this._entry) {
      this._addAttachment(file);
      this.focus();
    }
  }

  _addAttachment(file) {
    this._attachments.push(file);
    const size = this._settings.get_double("file-box-size");
    // Every attachment is a square tile of the same size
    const tile = new St.Widget({
      style_class: `copilot-tile${file.editable ? " copilot-tile-editable" : ""}`,
      layout_manager: new Clutter.BinLayout(),
      width: size,
      height: size,
    });

    if (file.kind === "image") {
      const url = file.path.replace(/["\\]/gu, "\\$&");
      tile.add_child(new St.Widget({ style_class: "copilot-tile-image", style: `background-image: url("${url}");`, x_expand: true, y_expand: true }));
    } else {
      const name = new St.Label({ text: file.name, style_class: "copilot-tile-name", x_align: Clutter.ActorAlign.CENTER });
      name.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
      tile.add_child(withChildren(
        new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_align: Clutter.ActorAlign.CENTER, style_class: "copilot-tile-content" }),
        [fileIcon(file, 22), name]
      ));
    }

    const remove = new St.Button({
      style_class: "copilot-tile-remove",
      child: new St.Icon({ icon_name: "window-close-symbolic", icon_size: 10 }),
      accessible_name: `Remove ${file.name}`,
      // BinLayout only honours the corner alignment on expanding children
      x_expand: true,
      y_expand: true,
      x_align: Clutter.ActorAlign.END,
      y_align: Clutter.ActorAlign.START,
    });
    remove.connect("clicked", () => {
      this._attachments = this._attachments.filter((a) => a !== file);
      tile.destroy();
      this._chips.visible = this._attachments.length > 0;
    });
    tile.add_child(remove);
    this._chips.add_child(tile);
    this._chips.show();
  }

  destroy() {
    this._sources.clear();
    this.actor.destroy();
    this._entry = null;
    this._attachments = [];
    this._onSend = this._onStop = this._onNotice = null;
  }
}
