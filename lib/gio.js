/**
 * Promise versions of the GIO and libsoup calls the extension uses.
 * Import this module once (for its side effects) before awaiting them.
 */
import Gio from "gi://Gio";
import Soup from "gi://Soup?version=3.0";

Gio._promisify(Gio.File.prototype, "load_contents_async");
Gio._promisify(Gio.File.prototype, "replace_contents_bytes_async", "replace_contents_finish");
Gio._promisify(Gio.Subprocess.prototype, "communicate_utf8_async");
Gio._promisify(Gio.DataInputStream.prototype, "read_line_async");
Gio._promisify(Soup.Session.prototype, "send_async");
Gio._promisify(Soup.Session.prototype, "send_and_read_async");

/**
 * @param {Error} error - Any error
 * @returns {boolean} Whether it is a GIO cancellation
 */
export function isCancelled(error) {
  return error?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED) ?? false;
}
