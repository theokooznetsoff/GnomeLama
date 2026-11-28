import Adw from "gi://Adw";
import Gdk from "gi://Gdk";
import Gio from "gi://Gio";
import Gtk from "gi://Gtk";
import {
  ExtensionPreferences,
  gettext as _,
} from "resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js";

// Panel position values; titles are translated when the row is built,
// because gettext only works after the preferences object exists.
const PANEL_POSITIONS = ["left", "right"];

/**
 * Convert a #RRGGBB string to Gdk.RGBA
 * @param {string} hex - Hex color
 * @returns {Gdk.RGBA} Color
 */
function hexToRGBA(hex) {
  const rgba = new Gdk.RGBA();
  if (!rgba.parse(hex)) {
    rgba.parse("#000000");
  }
  rgba.alpha = 1;
  return rgba;
}

/**
 * Convert Gdk.RGBA to a #RRGGBB string
 * @param {Gdk.RGBA} rgba - Color
 * @returns {string} Hex color
 */
function rgbaToHex(rgba) {
  const channel = (value) => Math.round(value * 255).toString(16).padStart(2, "0");
  return `#${channel(rgba.red)}${channel(rgba.green)}${channel(rgba.blue)}`;
}

export default class GnomeLamaPreferences extends ExtensionPreferences {
  fillPreferencesWindow(window) {
    const settings = this.getSettings();
    // Keep the settings object alive as long as the window
    window._settings = settings;
    window.set_default_size(720, 760);

    window.add(this._createAppearancePage(window, settings));
    window.add(this._createColorsPage(window, settings));
    window.add(this._createApiPage(window, settings));
  }

  // ---------------------------------------------------------------- pages

  _createAppearancePage(window, settings) {
    const page = new Adw.PreferencesPage({
      title: _("Appearance"),
      icon_name: "preferences-desktop-appearance-symbolic",
    });
    const keys = [];

    const layout = this._addGroup(page, _("Layout"));
    keys.push(
      this._addSpinRow(layout, settings, "panel-width-fraction", _("Panel Width"),
        _("Fraction of screen width occupied by the panel"), 0.05, 0.5, 0.01, 2),
      this._addSpinRow(layout, settings, "file-box-size", _("Image Preview Size"),
        _("Size of attached image previews in pixels"), 32, 160, 8, 0)
    );

    const padding = this._addGroup(page, _("Padding"));
    keys.push(
      this._addSpinRow(padding, settings, "padding-fraction-x", _("Horizontal Padding"),
        _("Horizontal padding as a fraction of the panel width"), 0.005, 0.05, 0.005, 3),
      this._addSpinRow(padding, settings, "padding-fraction-y", _("Vertical Padding"),
        _("Vertical padding as a fraction of the panel height"), 0.005, 0.05, 0.005, 3)
    );

    const icons = this._addGroup(page, _("Icons"));
    keys.push(
      this._addSpinRow(icons, settings, "button-icon-scale", _("Button Icon Scale"),
        _("Scale factor for the new chat, attach and settings icons"), 0.5, 1.5, 0.1, 1),
      this._addSpinRow(icons, settings, "send-button-icon-scale", _("Send Button Icon Scale"),
        _("Scale factor for the send button icon"), 0.5, 1.5, 0.1, 1)
    );

    const shortcuts = this._addGroup(page, _("Keyboard Shortcut"));
    keys.push(this._addShortcutRow(window, shortcuts, settings, "toggle-panel-shortcut",
      _("Open and Close Panel"), _("Opens the chat panel, or closes it when it is open")));

    const display = this._addGroup(page, _("Display Position"));
    keys.push(
      this._addSpinRow(display, settings, "monitor-index", _("Monitor"),
        _("Monitor index to display the panel on (0 = first monitor)"), 0, 10, 1, 0),
      this._addPositionRow(display, settings)
    );

    this._addRestoreDefaultsGroup(page, window, settings, keys, _("appearance"));
    return page;
  }

  _createColorsPage(window, settings) {
    const page = new Adw.PreferencesPage({
      title: _("Colors"),
      icon_name: "preferences-color-symbolic",
    });
    const keys = [];

    const messages = this._addGroup(page, _("Message Colors"));
    keys.push(
      this._addColorRow(messages, settings, "user-message-color", _("User Message Color"),
        _("Color of user messages")),
      this._addColorRow(messages, settings, "ai-message-color", _("AI Message Color"),
        _("Color of AI assistant messages")),
      this._addSpinRow(messages, settings, "message-opacity", _("Message Opacity"),
        _("Background opacity of all messages"), 0, 1, 0.05, 2)
    );

    const ui = this._addGroup(page, _("UI Colors"));
    keys.push(
      this._addColorRow(ui, settings, "background-color", _("Background Color"),
        _("Background color of the panel")),
      this._addColorRow(ui, settings, "input-container-background-color", _("Input Container Color"),
        _("Background color of the input container")),
      this._addColorRow(ui, settings, "text-color", _("Text Color"),
        _("Default text color for the panel")),
      this._addSpinRow(ui, settings, "background-opacity", _("Background Opacity"),
        _("Background opacity of the panel"), 0, 1, 0.05, 2),
      this._addSpinRow(ui, settings, "input-container-opacity", _("Input Container Opacity"),
        _("Background opacity of the input container"), 0, 1, 0.05, 2)
    );

    for (const [prefix, title] of [
      ["shadow", _("UI Shadow Effects")],
      ["message-shadow", _("Message Shadow Effects")],
    ]) {
      const group = this._addGroup(page, title);
      keys.push(
        this._addColorRow(group, settings, `${prefix}-color`, _("Shadow Color"), ""),
        this._addSpinRow(group, settings, `${prefix}-opacity`, _("Shadow Opacity"), "", 0, 1, 0.05, 2),
        this._addSpinRow(group, settings, `${prefix}-blur`, _("Shadow Blur"),
          _("Blur radius in pixels"), 0, 50, 1, 1),
        this._addSpinRow(group, settings, `${prefix}-offset-x`, _("Shadow Offset X"),
          _("Horizontal offset in pixels"), -20, 20, 0.5, 1),
        this._addSpinRow(group, settings, `${prefix}-offset-y`, _("Shadow Offset Y"),
          _("Vertical offset in pixels"), -20, 20, 0.5, 1)
      );
    }

    this._addRestoreDefaultsGroup(page, window, settings, keys, _("color"));
    return page;
  }

  _createApiPage(window, settings) {
    const page = new Adw.PreferencesPage({
      title: _("API Settings"),
      icon_name: "network-server-symbolic",
    });
    const keys = [];

    const general = this._addGroup(page, _("General Settings"));
    keys.push(
      this._addEntryRow(general, settings, "default-model", _("Default Model")),
      this._addSpinRow(general, settings, "temperature", _("Temperature"),
        _("Controls randomness of responses"), 0, 1, 0.1, 1),
      this._addEntryRow(general, settings, "model-prompt", _("Model Prompt"))
    );

    const ollama = this._addGroup(page, _("Ollama"));
    keys.push(
      this._addEntryRow(ollama, settings, "api-endpoint", _("Ollama URL"))
    );

    const openai = this._addGroup(page, _("OpenAI"),
      _("Your key is stored in GSettings and only sent to api.openai.com"));
    keys.push(this._addEntryRow(openai, settings, "openai-api-key", _("API Key"), true));

    const gemini = this._addGroup(page, _("Google Gemini"),
      _("Your key is stored in GSettings and only sent to generativelanguage.googleapis.com"));
    keys.push(this._addEntryRow(gemini, settings, "gemini-api-key", _("API Key"), true));

    this._addRestoreDefaultsGroup(page, window, settings, keys, _("API"));
    return page;
  }

  // ---------------------------------------------------------------- rows

  _addGroup(page, title, description = null) {
    const group = new Adw.PreferencesGroup({ title });
    if (description) {
      group.description = description;
    }
    page.add(group);
    return group;
  }

  _addSpinRow(group, settings, key, title, subtitle, min, max, step, digits) {
    const row = new Adw.SpinRow({
      title,
      subtitle,
      digits,
      adjustment: new Gtk.Adjustment({
        lower: min,
        upper: max,
        step_increment: step,
        page_increment: step * 10,
      }),
    });
    settings.bind(key, row, "value", Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
    return key;
  }

  _addEntryRow(group, settings, key, title, isSecret = false) {
    const row = isSecret
      ? new Adw.PasswordEntryRow({ title })
      : new Adw.EntryRow({ title });
    settings.bind(key, row, "text", Gio.SettingsBindFlags.DEFAULT);
    group.add(row);
    return key;
  }

  _addColorRow(group, settings, key, title, subtitle) {
    const button = new Gtk.ColorDialogButton({
      dialog: new Gtk.ColorDialog({ with_alpha: false }),
      rgba: hexToRGBA(settings.get_string(key)),
      valign: Gtk.Align.CENTER,
    });

    let updating = false;
    button.connect("notify::rgba", () => {
      if (!updating) {
        settings.set_string(key, rgbaToHex(button.rgba));
      }
    });
    const changedId = settings.connect(`changed::${key}`, () => {
      updating = true;
      button.rgba = hexToRGBA(settings.get_string(key));
      updating = false;
    });
    button.connect("destroy", () => settings.disconnect(changedId));

    const row = new Adw.ActionRow({ title, subtitle, activatable_widget: button });
    row.add_suffix(button);
    group.add(row);
    return key;
  }

  /**
   * A row showing a keyboard shortcut. Clicking it asks for a new one.
   * @param {Adw.PreferencesWindow} window - Preferences window
   * @param {Adw.PreferencesGroup} group - Group to add the row to
   * @param {Gio.Settings} settings - Extension settings
   * @param {string} key - String-array setting holding the shortcut
   * @param {string} title - Row title
   * @param {string} subtitle - Row subtitle
   * @returns {string} The key
   */
  _addShortcutRow(window, group, settings, key, title, subtitle) {
    const label = new Gtk.ShortcutLabel({ disabled_text: _("Disabled"), valign: Gtk.Align.CENTER });
    const sync = () => {
      label.accelerator = settings.get_strv(key)[0] ?? "";
    };
    sync();
    const changedId = settings.connect(`changed::${key}`, sync);
    label.connect("destroy", () => settings.disconnect(changedId));

    const row = new Adw.ActionRow({ title, subtitle, activatable: true });
    row.add_suffix(label);
    row.connect("activated", () => this._askForShortcut(window, settings, key, title));
    group.add(row);
    return key;
  }

  /**
   * Waits for the user to press a new shortcut. Escape cancels and
   * Backspace disables the shortcut.
   */
  _askForShortcut(window, settings, key, title) {
    const status = new Adw.StatusPage({
      icon_name: "preferences-desktop-keyboard-shortcuts-symbolic",
      title: _("Press a new shortcut"),
      description: _("Press Esc to cancel or Backspace to turn the shortcut off"),
    });
    const dialog = new Adw.Dialog({ title, content_width: 400, child: status });

    const controller = new Gtk.EventControllerKey();
    controller.connect("key-pressed", (_controller, keyval, keycode, state) => {
      const mods = state & Gtk.accelerator_get_default_mod_mask();
      if (!mods && keyval === Gdk.KEY_Escape) {
        dialog.close();
        return Gdk.EVENT_STOP;
      }
      if (!mods && keyval === Gdk.KEY_BackSpace) {
        settings.set_strv(key, []);
        dialog.close();
        return Gdk.EVENT_STOP;
      }
      // Wait for a real key, not just Ctrl, Super, …; plain letters need a modifier
      const lower = Gdk.keyval_to_lower(keyval);
      if (!Gtk.accelerator_valid(lower, mods) || (!mods && Gdk.keyval_to_unicode(lower))) {
        return Gdk.EVENT_STOP;
      }
      settings.set_strv(key, [Gtk.accelerator_name_with_keycode(null, lower, keycode, mods)]);
      dialog.close();
      return Gdk.EVENT_STOP;
    });
    dialog.add_controller(controller);
    dialog.present(window);
  }

  _addPositionRow(group, settings) {
    const key = "panel-position";
    const row = new Adw.ComboRow({
      title: _("Panel Position"),
      subtitle: _("Which side of the monitor to position the panel"),
      model: Gtk.StringList.new([_("Left"), _("Right")]),
    });

    const sync = () => {
      const index = PANEL_POSITIONS.indexOf(settings.get_string(key));
      row.selected = Math.max(index, 0);
    };
    sync();

    row.connect("notify::selected", () => {
      const value = PANEL_POSITIONS[row.selected];
      if (value && value !== settings.get_string(key)) {
        settings.set_string(key, value);
      }
    });
    const changedId = settings.connect(`changed::${key}`, sync);
    row.connect("destroy", () => settings.disconnect(changedId));

    group.add(row);
    return key;
  }

  _addRestoreDefaultsGroup(page, window, settings, keys, pageName) {
    const group = this._addGroup(page, "");
    const button = new Gtk.Button({
      label: _("Restore to Defaults"),
      valign: Gtk.Align.CENTER,
      css_classes: ["destructive-action"],
    });
    button.connect("clicked", () => {
      const dialog = new Adw.AlertDialog({
        heading: _("Restore to Defaults"),
        body: _("Restore all %s settings to their default values? This cannot be undone.").replace("%s", pageName),
        default_response: "cancel",
        close_response: "cancel",
      });
      dialog.add_response("cancel", _("Cancel"));
      dialog.add_response("restore", _("Restore"));
      dialog.set_response_appearance("restore", Adw.ResponseAppearance.DESTRUCTIVE);
      dialog.connect("response", (_dialog, response) => {
        if (response === "restore") {
          keys.forEach((key) => settings.reset(key));
        }
      });
      dialog.present(window);
    });

    const row = new Adw.ActionRow({
      title: _("Reset Settings"),
      subtitle: _("Restore all settings on this page to their default values"),
      activatable_widget: button,
    });
    row.add_suffix(button);
    group.add(row);
  }
}
