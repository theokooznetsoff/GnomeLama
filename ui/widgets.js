/**
 * Small widget helpers shared by the panel
 */
import Clutter from "gi://Clutter";
import Gio from "gi://Gio";
import Pango from "gi://Pango";
import St from "gi://St";
import { trackerForActor } from "../lib/sources.js";

/**
 * A wrapping, selectable label
 * @param {string} text - Text
 * @param {string} [styleClass] - Style class
 * @returns {St.Label} The label
 */
export function textLabel(text, styleClass = "copilot-text") {
  const label = new St.Label({ text, style_class: styleClass, x_expand: true });
  const clutterText = label.clutter_text;
  clutterText.line_wrap = true;
  clutterText.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
  clutterText.ellipsize = Pango.EllipsizeMode.NONE;
  clutterText.selectable = true;
  return label;
}

/**
 * Three dots that pulse one after another while the model is writing
 * @param {string} [text] - Optional words before the dots
 * @returns {St.BoxLayout} The indicator
 */
export function typingIndicator(text = "") {
  const box = new St.BoxLayout({ style_class: "copilot-typing" });
  if (text) box.add_child(new St.Label({ text, style_class: "copilot-typing-text", y_align: Clutter.ActorAlign.CENTER }));
  for (let i = 0; i < 3; i++) {
    const dot = new St.Widget({ style_class: "copilot-typing-dot", y_align: Clutter.ActorAlign.CENTER, opacity: 70 });
    box.add_child(dot);
    // Stagger the dots, then pulse each one forever
    dot.ease({
      opacity: 255,
      duration: 450,
      delay: i * 150,
      mode: Clutter.AnimationMode.EASE_IN_OUT_SINE,
      repeatCount: -1,
      autoReverse: true,
    });
  }
  return box;
}

/**
 * A round button with one of the extension's icons or a theme icon
 * @param {object} options - Options
 * @param {string} options.icon - File in icons/ (with extensionPath) or a theme icon name
 * @param {string} [options.extensionPath] - Extension folder for file icons
 * @param {string} options.label - Accessible name and tooltip text
 * @param {string} [options.styleClass] - Extra style class
 * @returns {St.Button} The button
 */
export function iconButton({ icon, extensionPath, label, styleClass = "" }) {
  const gicon = extensionPath
    ? Gio.icon_new_for_string(`${extensionPath}/icons/${icon}`)
    : Gio.ThemedIcon.new(icon);
  return new St.Button({
    style_class: `copilot-icon-button ${styleClass}`.trim(),
    child: new St.Icon({ gicon, icon_size: 16 }),
    accessible_name: label,
    can_focus: true,
    y_align: Clutter.ActorAlign.CENTER,
  });
}

/**
 * A small text button, as used in code block headers
 * @param {string} label - Label
 * @param {Function} onClick - Click handler
 * @param {string} [styleClass] - Extra style class
 * @returns {St.Button} The button
 */
export function smallButton(label, onClick, styleClass = "") {
  const button = new St.Button({ label, style_class: `copilot-small-button ${styleClass}`.trim(), can_focus: true });
  button.connect("clicked", () => onClick(button));
  return button;
}

/**
 * Shows another label on a button for a moment
 * @param {St.Button} button - Button
 * @param {string} text - Temporary label
 * @param {number} [ms] - Duration
 */
export function flashLabel(button, text, ms = 1200) {
  const tracker = trackerForActor(button);
  button._restoreLabel ??= button.label;
  button.label = text;
  tracker.remove(button._flashId);
  button._flashId = tracker.timeout(ms, () => {
    button._flashId = 0;
    button.label = button._restoreLabel;
  });
}

/**
 * The icon for an attached file
 * @param {object} file - Attachment
 * @param {number} size - Icon size
 * @returns {St.Icon} The icon
 */
export function fileIcon(file, size) {
  const name = file.kind === "image" ? "image-x-generic-symbolic"
    : file.editable ? "document-edit-symbolic" : "text-x-generic-symbolic";
  return new St.Icon({ icon_name: name, icon_size: size, x_align: Clutter.ActorAlign.CENTER, y_align: Clutter.ActorAlign.CENTER });
}

/**
 * An icon and name for an attached file
 * @param {object} file - Attachment
 * @param {string} [styleClass] - Style class
 * @returns {St.BoxLayout} The label
 */
export function fileLabel(file, styleClass = "copilot-file-label") {
  return withChildren(new St.BoxLayout({ style_class: styleClass, y_align: Clutter.ActorAlign.CENTER }), [
    fileIcon(file, 12),
    new St.Label({ text: file.name, y_align: Clutter.ActorAlign.CENTER }),
  ]);
}

/**
 * Adds children to a container and returns it
 * @param {Clutter.Actor} container - Container
 * @param {Clutter.Actor[]} children - Children, in order
 * @returns {Clutter.Actor} The container
 */
export function withChildren(container, children) {
  children.forEach((child) => container.add_child(child));
  return container;
}

/**
 * Copies text to the clipboard
 * @param {string} text - Text
 */
export function copyText(text) {
  St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text);
}
