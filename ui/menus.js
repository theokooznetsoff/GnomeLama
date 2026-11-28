/**
 * The model menu and the settings menu in the panel header
 */
import Clutter from "gi://Clutter";
import St from "gi://St";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";
import { modelLabel } from "../services/providers.js";
import { textLabel } from "./widgets.js";

/**
 * Fills the model menu, grouped by provider
 * @param {PopupMenu.PopupMenuSection} menu - Menu section to fill
 * @param {{name: string, models: string[]}[]} groups - Models by provider
 * @param {string} current - Selected model
 * @param {Function} onSelect - Called with the chosen model id
 */
export function fillModelMenu(menu, groups, current, onSelect) {
  menu.removeAll();
  for (const { name, models } of groups) {
    if (groups.length > 1) menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem(name));
    for (const model of models) {
      const item = new PopupMenu.PopupMenuItem(modelLabel(model));
      item.setOrnament(model === current ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
      item.connect("activate", () => onSelect(model));
      menu.addMenuItem(item);
    }
  }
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
