/**
 * Small HTTP client on libsoup 3
 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Soup from "gi://Soup?version=3.0";
import "../lib/gio.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * @param {string} method - HTTP method
 * @param {string} url - URL
 * @param {object} headers - Request headers
 * @param {object} [body] - JSON body
 * @returns {Soup.Message} The message
 */
function createMessage(method, url, headers, body) {
  const message = Soup.Message.new(method, url);
  if (!message) {
    throw new Error(`Invalid URL: ${url}`);
  }
  for (const [name, value] of Object.entries(headers)) {
    message.request_headers.append(name, value);
  }
  if (body) {
    message.set_request_body_from_bytes("application/json", new GLib.Bytes(encoder.encode(JSON.stringify(body))));
  }
  return message;
}

/**
 * Builds an error from a failed response, using the API's own message if any
 * @param {Soup.Message} message - Finished message
 * @param {string} text - Response body
 * @returns {Error} The error
 */
function httpError(message, text) {
  let detail = "";
  try {
    const json = JSON.parse(text);
    detail = json.error?.message ?? (typeof json.error === "string" ? json.error : "");
  } catch {
    // Not JSON
  }
  const status = `HTTP ${message.get_status()} ${message.get_reason_phrase() ?? ""}`.trim();
  return new Error(detail ? `${status}: ${detail}` : status);
}

/**
 * GETs a URL and parses the JSON reply
 * @param {string} url - URL
 * @param {object} [headers] - Request headers
 * @param {Gio.Cancellable} [cancellable] - Cancellable
 * @returns {Promise<object>} Parsed JSON
 */
export async function getJson(url, headers = {}, cancellable = null) {
  const session = new Soup.Session({ timeout: 15 });
  const message = createMessage("GET", url, headers);
  const bytes = await session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, cancellable);
  const text = decoder.decode(bytes.get_data() ?? new Uint8Array());
  if (message.get_status() !== Soup.Status.OK) {
    throw httpError(message, text);
  }
  return JSON.parse(text);
}

/**
 * POSTs JSON and passes each line of the streamed reply to onLine
 * @param {object} options - Request options
 * @param {string} options.url - URL
 * @param {object} options.headers - Request headers
 * @param {object} options.body - JSON body
 * @param {Gio.Cancellable} options.cancellable - Cancels the request
 * @param {Function} options.onLine - Called with each non-empty line
 * @returns {Promise<void>} Resolves when the stream ends
 */
export async function streamLines({ url, headers, body, cancellable, onLine }) {
  const session = new Soup.Session();
  const message = createMessage("POST", url, headers, body);
  const input = await session.send_async(message, GLib.PRIORITY_DEFAULT, cancellable);
  const stream = new Gio.DataInputStream({ base_stream: input, close_base_stream: true });

  try {
    const failed = message.get_status() !== Soup.Status.OK;
    const errorLines = [];
    for (;;) {
      const [line] = await stream.read_line_async(GLib.PRIORITY_DEFAULT, cancellable);
      if (line === null) break;
      const text = decoder.decode(line);
      if (failed) errorLines.push(text);
      else if (text.trim()) onLine(text);
    }
    if (failed) {
      throw httpError(message, errorLines.join("\n"));
    }
  } finally {
    try {
      stream.close(null);
    } catch {
      // Already closed by a cancellation
    }
  }
}
