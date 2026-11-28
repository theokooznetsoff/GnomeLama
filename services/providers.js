/**
 * The model providers. Each one lists its models, turns the conversation
 * into its own chat request, and reads text out of its streamed reply.
 *
 * Conversation messages are `{role: "user" | "assistant", text, attachments}`.
 * Text attachments are sent as tagged text, images as native image parts.
 */
import { getJson } from "./http.js";

const OPENAI_URL = "https://api.openai.com/v1";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";
const GEMINI_PREFIX = "gemini:";

/**
 * The message text with its text attachments appended
 * @param {object} message - Conversation message
 * @returns {string} Text sent to the model
 */
function messageText(message) {
  const files = (message.attachments ?? [])
    .filter((file) => file.kind === "text")
    .map((file) => `<file name="${file.name}"${file.editable ? ' editable="true"' : ""}>\n${file.text}\n</file>`);
  return [message.text, ...files].filter(Boolean).join("\n\n");
}

/**
 * @param {object} message - Conversation message
 * @returns {object[]} Its image attachments
 */
function images(message) {
  return (message.attachments ?? []).filter((file) => file.kind === "image");
}

/**
 * Reads a server-sent events line
 * @param {string} line - Raw line
 * @returns {object|null} The event's JSON data
 */
function sseData(line) {
  if (!line.startsWith("data:")) return null;
  const data = line.slice(5).trim();
  return data && data !== "[DONE]" ? JSON.parse(data) : null;
}

/**
 * Gemini's schema dialect: upper-case types and no additionalProperties
 * @param {object} schema - JSON schema
 * @returns {object} Gemini schema
 */
function geminiSchema(schema) {
  const { additionalProperties: _unused, ...rest } = schema;
  const result = { ...rest, type: rest.type.toUpperCase() };
  if (rest.properties) {
    result.properties = Object.fromEntries(
      Object.entries(rest.properties).map(([key, value]) => [key, geminiSchema(value)])
    );
  }
  if (rest.items) result.items = geminiSchema(rest.items);
  return result;
}

const ollama = {
  name: "Ollama",
  hint: "Please check that Ollama is installed and running.",

  baseUrl(settings) {
    // Older versions stored the full /api/generate endpoint here
    return settings.get_string("api-endpoint").trim().replace(/\/(api\/.*)?$/u, "");
  },

  async listModels(settings, cancellable) {
    const data = await getJson(`${this.baseUrl(settings)}/api/tags`, {}, cancellable);
    return (data.models ?? []).map((model) => model.name).sort();
  },

  request(settings, { model, system, messages, schema }) {
    const chat = messages.map((message) => ({
      role: message.role,
      content: messageText(message),
      images: images(message).map((image) => image.data),
    }));
    return {
      url: `${this.baseUrl(settings)}/api/chat`,
      headers: { "Content-Type": "application/json" },
      body: {
        model,
        stream: true,
        messages: system ? [{ role: "system", content: system }, ...chat] : chat,
        options: { temperature: settings.get_double("temperature") },
        ...(schema && { format: schema }),
      },
    };
  },

  parse(line) {
    const json = JSON.parse(line);
    if (json.error) throw new Error(json.error);
    return json.message?.content ?? null;
  },
};

const openai = {
  name: "OpenAI",
  hint: "Please check your OpenAI API key in the preferences.",
  owns: (model) => /^(gpt|o\d)/u.test(model),

  apiKey(settings) {
    const key = settings.get_string("openai-api-key").trim();
    if (!key) throw new Error("No OpenAI API key is set");
    return key;
  },

  async listModels(settings, cancellable) {
    if (!settings.get_string("openai-api-key").trim()) return [];
    const data = await getJson(`${OPENAI_URL}/models`, { Authorization: `Bearer ${this.apiKey(settings)}` }, cancellable);
    // Chat models only, without dated snapshots
    return (data.data ?? [])
      .map((model) => model.id)
      .filter((id) => id.includes("gpt") && !/instruct|audio|realtime|search|transcribe|tts|image|-\d{4}/u.test(id))
      .sort();
  },

  request(settings, { model, system, messages, schema }) {
    const input = messages.map((message) =>
      message.role === "assistant"
        ? { role: "assistant", content: message.text }
        : {
            role: "user",
            content: [
              { type: "input_text", text: messageText(message) },
              ...images(message).map((image) => ({
                type: "input_image",
                image_url: `data:${image.mime};base64,${image.data}`,
              })),
            ],
          }
    );
    // Reasoning models do not accept a temperature
    const reasoning = /^(o\d|gpt-5)/u.test(model);
    return {
      url: `${OPENAI_URL}/responses`,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey(settings)}` },
      body: {
        model,
        input,
        stream: true,
        store: false,
        ...(system && { instructions: system }),
        ...(!reasoning && { temperature: settings.get_double("temperature") }),
        ...(schema && { text: { format: { type: "json_schema", name: "file_edits", schema, strict: true } } }),
      },
    };
  },

  parse(line) {
    const event = sseData(line);
    if (!event) return null;
    if (event.type === "error" || event.type === "response.failed") {
      throw new Error(event.message ?? event.response?.error?.message ?? "The request failed");
    }
    return event.type === "response.output_text.delta" ? event.delta : null;
  },
};

const gemini = {
  name: "Gemini",
  hint: "Please check your Gemini API key in the preferences.",
  owns: (model) => model.startsWith(GEMINI_PREFIX),

  apiKey(settings) {
    const key = settings.get_string("gemini-api-key").trim();
    if (!key) throw new Error("No Gemini API key is set");
    return key;
  },

  async listModels(settings, cancellable) {
    if (!settings.get_string("gemini-api-key").trim()) return [];
    const data = await getJson(`${GEMINI_URL}/models`, { "x-goog-api-key": this.apiKey(settings) }, cancellable);
    // Keep one id per model family, preferring the one without a version suffix
    const families = new Map();
    for (const model of data.models ?? []) {
      const id = model.name.replace(/^models\//u, "");
      if (!id.includes("gemini") || /embedding|vision|tts|image/u.test(id)) continue;
      if (!(model.supportedGenerationMethods ?? ["generateContent"]).includes("generateContent")) continue;
      const family = id.replace(/-(\d{3}|latest|exp.*|preview.*|\d{2}-\d{2}.*)$/u, "");
      if (!families.has(family) || id === family) families.set(family, id);
    }
    return [...families.values()].map((id) => GEMINI_PREFIX + id).sort();
  },

  request(settings, { model, system, messages, schema }) {
    const contents = messages.map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [
        { text: messageText(message) },
        ...images(message).map((image) => ({ inline_data: { mime_type: image.mime, data: image.data } })),
      ],
    }));
    const id = encodeURIComponent(model.slice(GEMINI_PREFIX.length));
    return {
      url: `${GEMINI_URL}/models/${id}:streamGenerateContent?alt=sse`,
      // The key goes in a header so it never shows up in URLs or logs
      headers: { "Content-Type": "application/json", "x-goog-api-key": this.apiKey(settings) },
      body: {
        contents,
        ...(system && { systemInstruction: { parts: [{ text: system }] } }),
        generationConfig: {
          temperature: settings.get_double("temperature"),
          ...(schema && { responseMimeType: "application/json", responseSchema: geminiSchema(schema) }),
        },
      },
    };
  },

  parse(line) {
    const event = sseData(line);
    if (!event) return null;
    if (event.error) throw new Error(event.error.message ?? "The request failed");
    return (event.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("") || null;
  },
};

/** All providers, in the order their models are listed */
export const PROVIDERS = [ollama, openai, gemini];

/**
 * @param {string} model - Model id
 * @returns {string} Name shown in the model menu
 */
export function modelLabel(model) {
  return model.startsWith(GEMINI_PREFIX) ? model.slice(GEMINI_PREFIX.length) : model;
}
