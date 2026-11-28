/**
 * Linux Copilot (GnomeLama) - GNOME Shell Extension
 *
 * Integrates AI chat into the desktop. Supports local models via Ollama and
 * cloud models via OpenAI and Google Gemini.
 *
 * @author theokooznetsoff
 * @license MIT
 */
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
  }

  disable() {
    this._indicator?.destroy();
    this._indicator = null;

    this._chat?.destroy();
    this._chat = null;

    this._settings = null;
  }
}
