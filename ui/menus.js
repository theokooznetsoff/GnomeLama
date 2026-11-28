/**
 * The model menu and the settings menu in the panel header
 */
import Clutter from "gi://Clutter";
import GLib from "gi://GLib";
import Pango from "gi://Pango";
import St from "gi://St";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";
import { modelLabel } from "../services/providers.js";
import { textLabel } from "./widgets.js";

/**
 * A searchable list for a header menu: a search box at the top, then rows
 * that scroll. Both the model menu and the library use it, so they look and
 * behave the same.
 */
export class SearchableList {
  /**
   * @param {PopupMenu.PopupMenu} menu - Menu to add the list to
   * @param {string} hint - Search box hint
   */
  constructor(menu, hint) {
    this._menu = menu;

    // Reactive (so it is not drawn greyed out) but never activated
    const searchItem = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
    this._entry = new St.Entry({
      style_class: "copilot-menu-entry copilot-search",
      hint_text: hint,
      x_expand: true,
      can_focus: true,
      primary_icon: new St.Icon({ icon_name: "edit-find-symbolic", icon_size: 14, style_class: "copilot-search-icon" }),
    });
    this._entry.clutter_text.connect("text-changed", () => this.filter());
    // Enter opens the first match
    this._entry.clutter_text.connect("activate", () => this._visibleRows()[0]?.activate(Clutter.get_current_event()));
    searchItem.add_child(this._entry);
    menu.addMenuItem(searchItem);

    this.section = new PopupMenu.PopupMenuSection();
    menu.addMenuItem(this.section);
    menu.box.remove_child(this.section.actor);
    this._empty = new St.Label({ style_class: "copilot-menu-empty", visible: false });
    this._empty.clutter_text.line_wrap = true;
    this.scroll = new St.ScrollView({
      hscrollbar_policy: St.PolicyType.NEVER,
      vscrollbar_policy: St.PolicyType.AUTOMATIC,
      child: this.section.actor,
    });
    menu.box.add_child(this._empty);
    menu.box.add_child(this.scroll);

    // Each time the menu opens the search starts empty, ready to type in
    menu.connect("open-state-changed", (_menu, open) => {
      if (!open) return;
      this._entry.set_text("");
      this._entry.clutter_text.grab_key_focus();
    });
  }

  /**
   * Replaces the rows
   * @param {object[]} rows - Rows to show
   * @param {string} rows[].title - Main line
   * @param {string} rows[].details - Smaller second line
   * @param {boolean} rows[].current - Marked with a dot
   * @param {Function} rows[].onActivate - Called when the row is chosen
   * @param {St.Button} [rows[].button] - Button at the end of the row
   * @param {boolean} [rows[].inline] - Details on the right of the title instead of under it
   * @param {string} emptyText - Shown when there are no rows at all
   */
  fill(rows, emptyText) {
    this.section.removeAll();
    this._emptyText = emptyText;
    for (const row of rows) {
      const item = new PopupMenu.PopupBaseMenuItem({ style_class: "copilot-list-row" });
      item.setOrnament(row.current ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);

      const text = new St.BoxLayout({
        style_class: row.inline ? "copilot-list-inline" : "",
        orientation: row.inline ? Clutter.Orientation.HORIZONTAL : Clutter.Orientation.VERTICAL,
        x_expand: true,
        y_align: Clutter.ActorAlign.CENTER,
      });
      for (const [line, styleClass] of [[row.title, "copilot-list-title"], [row.details, "copilot-list-details"]]) {
        const label = new St.Label({ text: line, style_class: styleClass, y_align: Clutter.ActorAlign.CENTER });
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        text.add_child(label);
      }
      // Inline details sit at the far right of the row
      if (row.inline) text.get_first_child().x_expand = true;
      item.add_child(text);
      if (row.button) item.add_child(row.button);
      item._searchText = `${row.title} ${row.details}`.toLowerCase();
      item.connect("activate", () => row.onActivate());
      this.section.addMenuItem(item);
    }
    this.filter();
  }

  _visibleRows() {
    return this.section._getMenuItems().filter((item) => item.visible);
  }

  /** Shows only the rows that contain every word typed in the search box */
  filter() {
    const words = this._entry.get_text().toLowerCase().split(/\s+/u).filter(Boolean);
    const items = this.section._getMenuItems();
    for (const item of items) {
      item.visible = words.every((word) => item._searchText.includes(word));
    }
    const nothing = !this._visibleRows().length;
    this._empty.text = items.length ? "No matches" : this._emptyText ?? "";
    this._empty.visible = nothing;
    this.scroll.visible = !nothing;
  }
}

/**
 * Fills the model menu
 * @param {SearchableList} list - The model menu's list
 * @param {{name: string, models: string[]}[]} groups - Models by provider
 * @param {string} current - Selected model
 * @param {Function} onSelect - Called with the chosen model id
 */
export function fillModelMenu(list, groups, current, onSelect) {
  list.fill(
    groups.flatMap(({ name, models }) => models.map((model) => ({
      title: modelLabel(model),
      details: name,
      inline: true,
      current: model === current,
      onActivate: () => onSelect(model),
    }))),
    "No models found"
  );
}

/**
 * Fills the library menu with the saved chats
 * @param {SearchableList} list - The library menu's list
 * @param {{id: string, title: string, model: string, updated: number}[]} chats - Saved chats, newest first
 * @param {string|null} currentId - The chat that is open, if it was saved
 * @param {object} handlers - Handlers
 * @param {Function} handlers.onOpen - Called with the id of the chat to open
 * @param {Function} handlers.onDelete - Called with the id of the chat to delete
 */
export function fillLibraryMenu(list, chats, currentId, { onOpen, onDelete }) {
  list.fill(
    chats.map((chat) => {
      const title = chat.title || "Untitled chat";
      const remove = new St.Button({
        style_class: "copilot-icon-button copilot-library-delete",
        child: new St.Icon({ icon_name: "user-trash-symbolic", icon_size: 14 }),
        accessible_name: `Delete ${title}`,
        y_align: Clutter.ActorAlign.CENTER,
      });
      remove.connect("clicked", () => onDelete(chat.id));
      const when = GLib.DateTime.new_from_unix_local(Math.floor(chat.updated / 1000)).format("%b %e, %H:%M");
      return {
        title,
        details: `${modelLabel(chat.model ?? "")} · ${when}`,
        current: chat.id === currentId,
        onActivate: () => onOpen(chat.id),
        button: remove,
      };
    }),
    "No saved chats yet. Save one with the save button."
  );
}

/**
 * A menu row with a label and a text entry that saves on Enter or focus out
 * @param {string} title - Label
 * @param {Function} getValue - Returns the current text
 * @param {Function} setValue - Saves the text
 * @returns {PopupMenu.PopupBaseMenuItem} The row
 */
function entryItem(title, getValue, setValue) {
  // Reactive (so it is not drawn greyed out) but never activated
  const item = new PopupMenu.PopupBaseMenuItem({ activate: false, hover: false, can_focus: false });
  const entry = new St.Entry({ style_class: "copilot-menu-entry", x_expand: true, can_focus: true });
  const save = () => setValue(entry.get_text());
  entry.clutter_text.connect("activate", save);
  entry.clutter_text.connect("key-focus-out", save);
  item.add_child(new St.Label({ text: title, y_align: Clutter.ActorAlign.CENTER, style_class: "copilot-menu-label" }));
  item.add_child(entry);
  item._refresh = () => entry.set_text(getValue());
  item._refresh();
  return item;
}

/**
 * Fills the settings menu
 * @param {PopupMenu.PopupMenu} menu - Menu to fill
 * @param {object} options - Options
 * @param {Gio.Settings} options.settings - Extension settings
 * @param {object} options.metadata - Extension metadata
 * @param {Function} options.onExport - Exports the chat
 * @param {Function} options.onPreferences - Opens the preferences window
 */
export function fillSettingsMenu(menu, { settings, metadata, onExport, onPreferences }) {
  const temperature = entryItem(
    "Temperature",
    () => settings.get_double("temperature").toFixed(1),
    (text) => {
      const value = Number.parseFloat(text);
      if (value >= 0 && value <= 1) settings.set_double("temperature", value);
      temperature._refresh();
    }
  );
  const prompt = entryItem(
    "Prompt",
    () => settings.get_string("model-prompt"),
    (text) => settings.set_string("model-prompt", text)
  );
  menu.addMenuItem(temperature);
  menu.addMenuItem(prompt);
  menu.connect("open-state-changed", (_menu, open) => {
    if (open) [temperature, prompt].forEach((item) => item._refresh());
  });

  menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
  menu.addAction("Export chat", onExport);
  menu.addAction("Preferences", onPreferences);

  const about = new PopupMenu.PopupSubMenuMenuItem("About");
  for (const line of [
    `${metadata.name} ${metadata["version-name"] ?? metadata.version ?? ""}`,
    "Made by theokooznetsoff. Questions: gnomelama@gmail.com",
    `Issues and pull requests are welcome at ${metadata.url}`,
  ]) {
    const item = new PopupMenu.PopupBaseMenuItem({ reactive: false });
    item.add_child(textLabel(line, "copilot-menu-about"));
    about.menu.addMenuItem(item);
  }
  menu.addMenuItem(about);
}
