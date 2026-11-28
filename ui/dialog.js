/**
 * A small question dialog shown on top of the chat panel
 */
import Clutter from "gi://Clutter";
import St from "gi://St";
import { textLabel } from "./widgets.js";

/**
 * Shows a dialog and waits for an answer. Clicking outside the dialog, or
 * the panel going away, answers "cancel".
 * @param {St.Widget} layer - Widget the dialog covers (uses a BinLayout)
 * @param {object} options - Dialog content
 * @param {string} options.title - Title
 * @param {string} options.message - Message
 * @param {{label: string, action: string}[]} options.buttons - Buttons
 * @returns {Promise<string>} The chosen action
 */
export function showDialog(layer, { title, message, buttons }) {
  return new Promise((resolve) => {
    const overlay = new St.Widget({
      style_class: "copilot-dialog-overlay",
      reactive: true,
      x_expand: true,
      y_expand: true,
      layout_manager: new Clutter.BinLayout(),
    });
    const dialog = new St.BoxLayout({
      style_class: "copilot-dialog",
      orientation: Clutter.Orientation.VERTICAL,
      reactive: true,
      x_align: Clutter.ActorAlign.CENTER,
      y_align: Clutter.ActorAlign.CENTER,
    });
    dialog.add_child(new St.Label({ text: title, style_class: "copilot-dialog-title" }));
    dialog.add_child(textLabel(message, "copilot-dialog-message"));

    const row = new St.BoxLayout({ style_class: "copilot-dialog-buttons", x_align: Clutter.ActorAlign.END });
    let answer = "cancel";
    for (const { label, action } of buttons) {
      const button = new St.Button({ label, style_class: "copilot-dialog-button", can_focus: true });
      button.connect("clicked", () => {
        answer = action;
        overlay.destroy();
      });
      row.add_child(button);
    }
    dialog.add_child(row);

    overlay.connect("button-press-event", (_actor, event) => {
      if (global.stage.get_event_actor(event) === overlay) overlay.destroy();
      return Clutter.EVENT_STOP;
    });
    overlay.connect("destroy", () => resolve(answer));

    overlay.add_child(dialog);
    layer.add_child(overlay);
    row.get_last_child()?.grab_key_focus();
  });
}
