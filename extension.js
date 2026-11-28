/**
 * Linux Copilot (GnomeLama) - GNOME Shell Extension
 *
 * Integrates AI chat into the desktop. Supports local models via Ollama and
 * cloud models via OpenAI and Google Gemini.
 *
 * @author theokooznetsoff
 * @license MIT
 */
import Meta from "gi://Meta";
import Shell from "gi://Shell";
import { Extension } from "resource:///org/gnome/shell/extensions/extension.js";
import * as Main from "resource:///org/gnome/shell/ui/main.js";

import { ChatService } from "./services/chat.js";
import { Indicator } from "./ui/indicator.js";

export default class LinuxCopilotExtension extends Extension {
  enable() {
    this._settings = this.getSettings();
    this._chat = new ChatService(this._settings);
    this._indicator = new Indicator({
      extension: this,
      settings: this._settings,
      chat: this._chat,
    });
    Main.panel.addToStatusArea(this.uuid, this._indicator);

    // The shortcut opens the panel, or closes it when it is open. GNOME
    // follows changes to the setting by itself.
    Main.wm.addKeybinding(
      "toggle-panel-shortcut",
      this._settings,
      Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
      Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
      () => this._indicator?.toggle()
    );
  }

  disable() {
    Main.wm.removeKeybinding("toggle-panel-shortcut");

    this._indicator?.destroy();
    this._indicator = null;

    this._chat?.destroy();
    this._chat = null;

    this._settings = null;
  }
}
