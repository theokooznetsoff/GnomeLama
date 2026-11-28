/**
 * Chat service: owns the conversation and talks to the providers.
 * Created in the extension's enable() and destroyed in disable().
 */
import Gio from "gi://Gio";
import { streamLines } from "./http.js";
import { PROVIDERS } from "./providers.js";
import { isCancelled } from "../lib/gio.js";
import { parseMarkdown } from "../lib/markdown.js";

// Reply format when the user attaches editable files
const EDIT_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    files: {
      type: "array",
      items: {
        type: "object",
        properties: { filename: { type: "string" }, content: { type: "string" } },
        required: ["filename", "content"],
        additionalProperties: false,
      },
    },
  },
  required: ["summary", "files"],
  additionalProperties: false,
};

const EDIT_INSTRUCTIONS =
  "Some attached files are marked editable. Reply with a short summary of what you changed " +
  "and, in files, the complete new content of every file you changed, using its exact name. " +
  "Leave files empty if no change is needed and explain why in the summary.";

const TITLE_PROMPT =
  "Write a short title of 2 to 6 words for the conversation below. " +
  "Reply with only the title: no quotes, no punctuation at the end.";
// How much of the conversation is sent when asking for a title
const TITLE_CONTEXT_LENGTH = 4000;

export class ChatService {
  /**
   * @param {Gio.Settings} settings - Extension settings
   */
  constructor(settings) {
    this._settings = settings;
    this._history = [];
    this._providers = new Map(); // model id -> provider
    this._cancellable = null;
    this._listCancellable = null;
  }

  /** @returns {object[]} The conversation so far */
  get history() {
    return this._history;
  }

  /** @returns {boolean} Whether a reply is streaming */
  get busy() {
    return this._cancellable !== null;
  }

  /** @returns {string} The selected model */
  get model() {
    return this._settings.get_string("default-model");
  }

  set model(id) {
    this._settings.set_string("default-model", id);
  }

  /**
   * Lists the models of every provider that is reachable or configured
   * @returns {Promise<{groups: {name: string, models: string[]}[], error: string|null}>} Models by provider
   */
  async listModels() {
    this._listCancellable?.cancel();
    const cancellable = (this._listCancellable = new Gio.Cancellable());
    const results = await Promise.allSettled(
      PROVIDERS.map((provider) => provider.listModels(this._settings, cancellable))
    );

    this._providers.clear();
    const groups = [];
    results.forEach((result, i) => {
      const models = result.status === "fulfilled" ? result.value : [];
      models.forEach((model) => this._providers.set(model, PROVIDERS[i]));
      if (models.length) groups.push({ name: PROVIDERS[i].name, models });
    });

    return {
      groups,
      error: groups.length
        ? null
        : "No models found. Check that Ollama is running with a model installed, or add an API key in the preferences.",
    };
  }

  /**
   * Sends a message and streams the reply.
   *
   * When editable files are attached the reply is requested as JSON
   * `{summary, files: [{filename, content}]}` and returned parsed as `edits`.
   * @param {object} options - Message
   * @param {string} options.text - What the user typed
   * @param {object[]} options.attachments - Attached files
   * @param {Function} options.onDelta - Called with the reply so far
   * @returns {Promise<{text: string, edits: object|null, stopped: boolean}>} The reply
   */
  async send({ text, attachments, onDelta }) {
    const model = this.model;
    const provider = this._providerFor(model);
    const editing = attachments.some((file) => file.editable);
    const system = [this._settings.get_string("model-prompt").trim(), editing ? EDIT_INSTRUCTIONS : ""]
      .filter(Boolean)
      .join("\n\n");

    const message = { role: "user", text, attachments };
    const cancellable = (this._cancellable = new Gio.Cancellable());
    let reply = "";

    try {
      const request = provider.request(this._settings, {
        model,
        system,
        messages: [...this._history, message],
        schema: editing ? EDIT_SCHEMA : null,
      });
      await streamLines({
        ...request,
        cancellable,
        onLine: (line) => {
          const delta = provider.parse(line);
          if (delta) {
            reply += delta;
            onDelta(reply);
          }
        },
      });
    } catch (error) {
      if (!isCancelled(error)) {
        throw new Error(`${provider.name} (${model}): ${error.message || provider.hint}`);
      }
    } finally {
      if (this._cancellable === cancellable) this._cancellable = null;
    }

    const stopped = cancellable.is_cancelled();
    this._history.push(message);
    if (reply) this._history.push({ role: "assistant", text: reply, model });
    return { text: reply, edits: editing ? parseEdits(reply) : null, stopped };
  }

  /**
   * @param {string} model - Model id
   * @returns {object} The provider that serves it
   */
  _providerFor(model) {
    // Before the models are listed, guess the provider from the id
    return this._providers.get(model) ?? PROVIDERS.find((p) => p.owns?.(model)) ?? PROVIDERS[0];
  }

  /** @returns {string} The model that wrote the latest reply, or the selected one */
  get chatModel() {
    return this._history.findLast((message) => message.model)?.model ?? this.model;
  }

  /**
   * Replaces the conversation with a saved one
   * @param {object[]} history - Saved messages
   */
  load(history) {
    this.stop();
    this._history = history;
  }

  /**
   * Asks the model used in the conversation for a short title. Attachments
   * are left out; only the text is sent.
   * @returns {Promise<string>} The title, or "" if the model gave none
   */
  async nameChat() {
    const model = this.chatModel;
    const provider = this._providerFor(model);
    const transcript = this._history
      .map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${message.text}`)
      .join("\n\n")
      .slice(0, TITLE_CONTEXT_LENGTH);
    const request = provider.request(this._settings, {
      model,
      system: TITLE_PROMPT,
      messages: [{ role: "user", text: transcript, attachments: [] }],
      schema: null,
    });

    let reply = "";
    const cancellable = (this._titleCancellable = new Gio.Cancellable());
    try {
      await streamLines({
        ...request,
        cancellable,
        onLine: (line) => {
          reply += provider.parse(line) ?? "";
        },
      });
    } finally {
      if (this._titleCancellable === cancellable) this._titleCancellable = null;
    }

    // Drop any reasoning, markdown and quotes around the title
    const text = parseMarkdown(reply).find((block) => block.text)?.text ?? "";
    return text.split("\n")[0].replace(/[*_#`"“”]/gu, "").replace(/^title:\s*/iu, "").replace(/[.!]+$/u, "").trim().slice(0, 80);
  }

  /** Stops the reply that is streaming */
  stop() {
    this._cancellable?.cancel();
    this._cancellable = null;
  }

  /** Starts a new conversation */
  clear() {
    this.stop();
    this._history = [];
  }

  destroy() {
    this.clear();
    this._listCancellable?.cancel();
    this._titleCancellable?.cancel();
    this._settings = null;
  }
}

/**
 * Reads the JSON edit reply. Models without schema support sometimes wrap
 * it in a code fence, so that is accepted too.
 * @param {string} text - Reply text
 * @returns {object|null} `{summary, files}` or null if it is not JSON
 */
export function parseEdits(text) {
  const json = /```(?:json)?\s*([\s\S]*?)```/u.exec(text)?.[1] ?? text;
  try {
    const edits = JSON.parse(json.slice(json.indexOf("{"), json.lastIndexOf("}") + 1));
    return Array.isArray(edits.files) ? edits : null;
  } catch {
    return null;
  }
}
