/**
 * The "AI" button in the top bar and the chat panel it opens
 */
import Clutter from "gi://Clutter";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import St from "gi://St";
import * as Main from "resource:///org/gnome/shell/ui/main.js";
import * as PanelMenu from "resource:///org/gnome/shell/ui/panelMenu.js";
import * as PopupMenu from "resource:///org/gnome/shell/ui/popupMenu.js";

import { rgba } from "../lib/colors.js";
import { chooseSavePath, writeText } from "../lib/files.js";
import { deleteChat, listChats, loadChat, newChatId, saveChat } from "../lib/library.js";
import { SourceTracker } from "../lib/sources.js";
import { parseEdits } from "../services/chat.js";
import { modelLabel } from "../services/providers.js";
import { Composer } from "./composer.js";
import { bubbleStyle, notice, reply, userMessage } from "./conversation.js";
import { SearchableList, fillLibraryMenu, fillModelMenu, fillSettingsMenu } from "./menus.js";
import { iconButton, withChildren } from "./widgets.js";

export const Indicator = GObject.registerClass(
  class Indicator extends PanelMenu.Button {
    /**
     * @param {object} params - Dependencies
     * @param {Extension} params.extension - The extension
     * @param {Gio.Settings} params.settings - Extension settings
     * @param {ChatService} params.chat - Chat service
     */
    _init({ extension, settings, chat }) {
      super._init(0.0, extension.metadata.name, true);
      this._extension = extension;
      this._settings = settings;
      this._chat = chat;
      this._sources = new SourceTracker();
      this._notice = null;
      // The library entry of the open chat, once it has been saved
      this._savedChat = null;

      this.add_child(new St.Label({ text: "AI", y_align: Clutter.ActorAlign.CENTER, style_class: "copilot-indicator" }));
      this._buildPanel();
      this._applyStyle();

      this._settingsId = settings.connect("changed", () => this._applyStyle());
      this._monitorsId = Main.layoutManager.connect("monitors-changed", () => this._applyStyle());
    }

    vfunc_event(event) {
      const type = event.type();
      if (type === Clutter.EventType.BUTTON_PRESS || type === Clutter.EventType.TOUCH_BEGIN) {
        this.toggle();
        return Clutter.EVENT_STOP;
      }
      return Clutter.EVENT_PROPAGATE;
    }

    _buildPanel() {
      const path = this._extension.path;
      // The root stacks dialogs on top of the panel's column
      this._panel = new St.Widget({
        style_class: "copilot-panel",
        layout_manager: new Clutter.BinLayout(),
        reactive: true,
        visible: false,
        clip_to_allocation: true,
      });
      const column = new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true, y_expand: true });

      // Header: model menu, save, library, new chat, settings
      this._modelLabel = new St.Label({ text: "Loading models…", y_align: Clutter.ActorAlign.CENTER, style_class: "copilot-model-label" });
      const modelBox = withChildren(new St.BoxLayout(), [this._modelLabel, new St.Icon({ icon_name: "pan-down-symbolic", icon_size: 12 })]);
      this._modelButton = new St.Button({ style_class: "copilot-model-button", child: modelBox, x_expand: true, x_align: Clutter.ActorAlign.START, can_focus: true });
      this._saveButton = iconButton({ icon: "document-save-symbolic", label: "Save chat to library" });
      this._libraryButton = iconButton({ icon: "library-icon.svg", extensionPath: path, label: "Saved chats" });
      this._clearButton = iconButton({ icon: "trash-icon.svg", extensionPath: path, label: "New chat" });
      this._settingsButton = iconButton({ icon: "settings-icon.svg", extensionPath: path, label: "Settings" });
      this._headerButtons = [this._saveButton, this._libraryButton, this._clearButton, this._settingsButton];
      this._header = withChildren(new St.BoxLayout({ style_class: "copilot-header" }), [this._modelButton, ...this._headerButtons]);

      this._messages = new St.BoxLayout({ style_class: "copilot-messages", orientation: Clutter.Orientation.VERTICAL, x_expand: true });
      // The scrolled box must not have padding: GNOME works out which part of
      // it to redraw from its content area without shifting that area by the
      // padding, so a strip on the right was never redrawn while scrolling.
      // The padding goes on the messages box inside it instead.
      const viewport = withChildren(new St.BoxLayout({ orientation: Clutter.Orientation.VERTICAL, x_expand: true }), [this._messages]);
      this._scroll = new St.ScrollView({
        style_class: "copilot-scroll",
        hscrollbar_policy: St.PolicyType.NEVER,
        vscrollbar_policy: St.PolicyType.AUTOMATIC,
        y_expand: true,
        child: viewport,
      });

      this._composer = new Composer({
        settings: this._settings,
        extensionPath: path,
        dialogLayer: this._panel,
        onSend: (text, attachments) => this._send(text, attachments),
        onStop: () => this._chat.stop(),
        onNotice: (text) => this._showNotice(text),
      });

      column.add_child(this._header);
      column.add_child(this._scroll);
      column.add_child(this._composer.actor);
      this._panel.add_child(column);
      Main.layoutManager.addChrome(this._panel, { affectsInputRegion: true });

      this._clearButton.connect("clicked", () => this._clearChat());
      this._saveButton.connect("clicked", () => this._saveChat());
      this._createMenus();
    }

    _createMenus() {
      this._menuManager = new PopupMenu.PopupMenuManager(this._panel);
      const menuFor = (button) => {
        // Each menu belongs to its button (so hovering the other button
        // switches menus), but is placed under the whole header so it opens
        // inside the panel and is exactly as wide as it
        const menu = new PopupMenu.PopupMenu(button, 0.5, St.Side.TOP);
        const boxPointer = menu._boxPointer;
        const setPosition = boxPointer.setPosition.bind(boxPointer);
        boxPointer.setPosition = () => setPosition(this._header, 0.5);
        menu.actor.add_style_class_name("copilot-menu");
        Main.uiGroup.add_child(menu.actor);
        menu.actor.hide();
        this._menuManager.addMenu(menu);
        menu.connect("open-state-changed", (_menu, open) => {
          if (open) menu.box.width = this._header.width;
        });
        button.connect("clicked", () => menu.toggle());
        return menu;
      };

      this._modelMenu = menuFor(this._modelButton);
      this._modelList = new SearchableList(this._modelMenu, "Search models…");

      this._libraryMenu = menuFor(this._libraryButton);
      this._libraryList = new SearchableList(this._libraryMenu, "Search saved chats…");
      this._libraryMenu.connect("open-state-changed", (_menu, open) => {
        if (open) this._refreshLibrary();
      });

      this._settingsMenu = menuFor(this._settingsButton);
      fillSettingsMenu(this._settingsMenu, {
        settings: this._settings,
        metadata: this._extension.metadata,
        onExport: () => this._exportChat(),
        onPreferences: () => this._extension.openPreferences(),
      });
    }

    /** Shows or hides the chat panel */
    toggle() {
      this._panel.visible = !this._panel.visible;
      if (this._panel.visible) {
        this._applyStyle();
        this._refreshModels();
        this._composer.focus();
      } else {
        this._menuManager.activeMenu?.close();
      }
    }

    async _refreshModels() {
      const { groups, error } = await this._chat.listModels();
      if (!this._chat) return;
      const all = groups.flatMap((group) => group.models);
      if (error) {
        this._modelLabel.text = "No models found";
        this._showNotice(error);
        return;
      }
      if (!all.includes(this._chat.model)) this._chat.model = all[0];
      const select = (model) => {
        this._chat.model = model;
        this._modelLabel.text = modelLabel(model);
        fillModelMenu(this._modelList, groups, model, (choice) => {
          select(choice);
          this._modelMenu.close();
        });
      };
      select(this._chat.model);
    }

    async _send(text, attachments) {
      this._clearNotice();
      this._messages.add_child(userMessage(this._settings, text, attachments));
      const answer = reply(this._settings, attachments.some((file) => file.editable));
      this._messages.add_child(answer.actor);
      this._composer.setBusy(true);
      this._sending = true;
      this._updateSaveIcon();
      this._scrollToEnd(true);

      try {
        const result = await this._chat.send({
          text,
          attachments,
          onDelta: (partial) => {
            answer.update(partial);
            this._scrollToEnd();
          },
        });
        if (!this._chat) return;
        answer.finish(result, attachments, (message) => this._showNotice(message));
        if (result.stopped) this._showNotice("Stopped.");
      } catch (error) {
        if (!this._chat) return;
        answer.finish({ text: "" });
        this._showNotice(error.message);
      }
      this._composer.setBusy(false, this._chat.history.length > 0);
      this._sending = false;
      this._updateSaveIcon();
      this._scrollToEnd();
    }

    /**
     * Saves the chat to the library. Saving the same chat again replaces
     * its earlier save. The chat's own model then names it.
     */
    async _saveChat() {
      const history = this._chat.history;
      if (!history.length || this._sending) {
        this._showNotice(history.length ? "Wait for the reply to finish before saving." : "There is nothing to save yet.");
        return;
      }
      const firstQuestion = history.find((message) => message.role === "user")?.text ?? "";
      const chat = {
        id: this._savedChat?.id ?? newChatId(),
        // Keep the earlier name until the model has named it again
        title: this._savedChat?.title || firstQuestion.split("\n")[0].slice(0, 60),
        model: this._chat.chatModel,
        history: [...history],
      };
      try {
        await saveChat(chat);
      } catch (error) {
        this._showNotice(`Could not save the chat: ${error.message}`);
        return;
      }
      this._savedChat = { ...chat, length: history.length };
      this._updateSaveIcon();

      try {
        const title = await this._chat?.nameChat();
        if (!title || !this._chat) return;
        chat.title = title;
        await saveChat(chat);
        if (this._savedChat?.id === chat.id) this._savedChat.title = title;
        if (this._libraryMenu.isOpen) this._refreshLibrary();
      } catch (error) {
        console.warn(`Linux Copilot: could not name the chat: ${error.message}`);
      }
    }

    /**
     * The save button shows a tick while the chat matches its saved copy,
     * and the save icon again as soon as the chat moves on
     */
    _updateSaveIcon() {
      const saved = this._savedChat && !this._sending && this._savedChat.length === this._chat.history.length;
      this._saveButton.child.icon_name = saved ? "object-select-symbolic" : "document-save-symbolic";
      this._saveButton.accessible_name = saved ? "Chat saved" : "Save chat to library";
    }

    async _refreshLibrary() {
      let chats;
      try {
        chats = await listChats();
      } catch (error) {
        chats = [];
        this._showNotice(`Could not read the saved chats: ${error.message}`);
      }
      if (!this._chat) return;
      fillLibraryMenu(this._libraryList, chats, this._savedChat?.id ?? null, {
        onOpen: (id) => this._openChat(id),
        onDelete: async (id) => {
          try {
            await deleteChat(id);
          } catch (error) {
            this._showNotice(`Could not delete the chat: ${error.message}`);
          }
          if (this._savedChat?.id === id) this._savedChat = null;
          this._updateSaveIcon();
          this._refreshLibrary();
        },
      });
    }

    /**
     * Replaces the conversation with a saved chat
     * @param {string} id - Saved chat
     */
    async _openChat(id) {
      let saved;
      try {
        saved = await loadChat(id);
      } catch (error) {
        this._showNotice(`Could not open the chat: ${error.message}`);
        return;
      }
      if (!this._chat) return;
      this._clearChat();
      this._chat.load(saved.history);
      this._savedChat = { id: saved.id, title: saved.title, model: saved.model, length: saved.history.length };

      let editing = false;
      for (const message of saved.history) {
        if (message.role === "user") {
          const attachments = message.attachments ?? [];
          editing = attachments.some((file) => file.editable);
          this._messages.add_child(userMessage(this._settings, message.text, attachments));
        } else {
          const answer = reply(this._settings, false);
          this._messages.add_child(answer.actor);
          const attachments = editing ? saved.history[saved.history.indexOf(message) - 1]?.attachments ?? [] : [];
          answer.finish({ text: message.text, edits: editing ? parseEdits(message.text) : null }, attachments,
            (text) => this._showNotice(text));
        }
      }

      // Carry on with the model the chat was using
      if (saved.model) {
        this._chat.model = saved.model;
        this._modelLabel.text = modelLabel(saved.model);
      }
      this._composer.setBusy(false, true);
      this._updateSaveIcon();
      this._scrollToEnd(true);
    }

    _clearChat() {
      this._savedChat = null;
      this._chat.clear();
      this._updateSaveIcon();
      this._messages.destroy_all_children();
      this._notice = null;
      this._composer.setBusy(false, false);
    }

    _showNotice(text) {
      this._clearNotice();
      this._notice = notice(text);
      this._notice.connect("destroy", () => {
        this._notice = null;
      });
      this._messages.add_child(this._notice);
      this._scrollToEnd(true);
    }

    _clearNotice() {
      this._notice?.destroy();
    }

    /**
     * Scrolls to the newest message, unless the user scrolled up to read
     * @param {boolean} [force] - Scroll even if the user scrolled up
     */
    _scrollToEnd(force = false) {
      const adjustment = this._scroll.vadjustment;
      const atEnd = adjustment.value >= adjustment.upper - adjustment.page_size - 40;
      if (!force && !atEnd) return;
      this._sources.remove(this._scrollId);
      // Wait for the new content to be laid out
      this._scrollId = this._sources.idle(() => {
        this._scrollId = 0;
        adjustment.value = adjustment.upper - adjustment.page_size;
      });
    }

    async _exportChat() {
      const history = this._chat.history;
      if (!history.length) {
        Main.notify(this._extension.metadata.name, "There is no chat to export yet");
        return;
      }
      const prompt = this._settings.get_string("model-prompt").trim();
      const lines = prompt ? [`System prompt: ${prompt}`] : [];
      for (const message of history) {
        const files = (message.attachments ?? []).map((file) => ` [${file.name}]`).join("");
        lines.push(`${message.role === "user" ? "User" : "Assistant"}: ${message.text}${files}`);
      }
      const stamp = GLib.DateTime.new_now_local().format("%Y-%m-%d_%H-%M-%S");
      try {
        const path = await chooseSavePath(`chat_${stamp}.txt`);
        if (path) {
          await writeText(path, `${lines.join("\n\n")}\n`);
          Main.notify(this._extension.metadata.name, `Chat exported to ${path}`);
        }
      } catch (error) {
        Main.notify(this._extension.metadata.name, `Could not export the chat: ${error.message}`);
      }
    }

    /** Places the panel and applies the appearance settings */
    _applyStyle() {
      const s = this._settings;
      const { monitors, primaryMonitor } = Main.layoutManager;
      const monitor = monitors[Math.floor(s.get_double("monitor-index"))] ?? primaryMonitor;
      const top = monitor === primaryMonitor ? Main.panel.height : 0;
      const width = Math.round(monitor.width * s.get_double("panel-width-fraction"));
      const height = monitor.height - top;
      const isLeft = s.get_string("panel-position") === "left";

      this._panel.set_position(isLeft ? monitor.x : monitor.x + monitor.width - width, monitor.y + top);
      this._panel.set_size(width, height);

      const padX = Math.round(width * s.get_double("padding-fraction-x"));
      const padY = Math.round(height * s.get_double("padding-fraction-y"));
      const background = rgba(s.get_string("background-color"), s.get_double("background-opacity"));
      // The panel itself has no padding, so dialogs dim all of it and the
      // conversation's scrollbar sits on the panel's edge. The header, the
      // messages and the message box each keep their own gap instead, with
      // the same gap below the message box as on its sides.
      this._panel.set_style(
        `background-color: ${background}; color: ${s.get_string("text-color")}; ` +
        `border-${isLeft ? "right" : "left"}-width: 1px;`
      );
      this._header.set_style(`margin: ${padY}px ${padX}px 6px;`);
      // The scrollbar takes its own strip on the panel's edge, after the
      // messages' right padding
      this._messages.set_style(`padding: 8px ${padX}px;`);

      // Menus use the message box colors
      const menuBackground = rgba(s.get_string("input-container-background-color"), s.get_double("input-container-opacity"));
      // Menus have no shadow
      for (const menu of [this._modelMenu, this._libraryMenu, this._settingsMenu]) {
        menu.box.set_style(`background-color: ${menuBackground}; color: ${s.get_string("text-color")}; box-shadow: none;`);
      }
      for (const list of [this._modelList, this._libraryList]) {
        list.scroll.set_style(`max-height: ${Math.round(height * 0.6)}px;`);
      }

      const iconSize = Math.round(16 * s.get_double("button-icon-scale"));
      this._headerButtons.forEach((button) => {
        button.child.icon_size = iconSize;
      });
      this._composer.applyStyle(padX, height);
      for (const child of this._messages.get_children()) {
        if (child._isUser !== undefined) child.set_style(bubbleStyle(s, child._isUser));
      }
    }

    destroy() {
      this._sources.clear();
      this._settings.disconnect(this._settingsId);
      Main.layoutManager.disconnect(this._monitorsId);
      this._chat.stop();
      this._modelMenu.destroy();
      this._libraryMenu.destroy();
      this._settingsMenu.destroy();
      this._composer.destroy();
      Main.layoutManager.removeChrome(this._panel);
      this._panel.destroy();
      this._chat = null;
      super.destroy();
    }
  }
);
