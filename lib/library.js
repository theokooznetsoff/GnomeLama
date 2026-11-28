/**
 * The chat library: saved conversations, one JSON file each in
 * ~/.local/share/linux-copilot/chats. Saving a chat again replaces its file.
 */
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { writeText } from "./files.js";
import "./gio.js";

Gio._promisify(Gio.File.prototype, "enumerate_children_async");
Gio._promisify(Gio.FileEnumerator.prototype, "next_files_async");
Gio._promisify(Gio.File.prototype, "delete_async");

const decoder = new TextDecoder();

/** @returns {string} The folder that holds the saved chats */
function chatsDir() {
  return GLib.build_filenamev([GLib.get_user_data_dir(), "linux-copilot", "chats"]);
}

/**
 * @param {string} id - Chat id
 * @returns {string} Its file
 */
function chatPath(id) {
  // Ids are made by newChatId, but never let one leave the folder
  return GLib.build_filenamev([chatsDir(), `${id.replace(/[^\w-]/gu, "")}.json`]);
}

/** @returns {string} An id for a chat saved for the first time */
export function newChatId() {
  return GLib.uuid_string_random();
}

/**
 * Saves a chat, replacing an earlier save with the same id
 * @param {{id: string, title: string, model: string, history: object[]}} chat - The chat
 * @returns {Promise<void>}
 */
export async function saveChat(chat) {
  GLib.mkdir_with_parents(chatsDir(), 0o700);
  await writeText(chatPath(chat.id), JSON.stringify({ ...chat, updated: Date.now() }));
}

/**
 * @param {string} id - Chat id
 * @returns {Promise<object>} The saved chat
 */
export async function loadChat(id) {
  const [bytes] = await Gio.File.new_for_path(chatPath(id)).load_contents_async(null);
  return JSON.parse(decoder.decode(bytes));
}

/**
 * @param {string} id - Chat id
 * @returns {Promise<void>}
 */
export async function deleteChat(id) {
  await Gio.File.new_for_path(chatPath(id)).delete_async(GLib.PRIORITY_DEFAULT, null);
}

/**
 * Lists the saved chats, newest first. Unreadable files are skipped.
 * @returns {Promise<{id: string, title: string, model: string, updated: number}[]>} The chats
 */
export async function listChats() {
  const dir = Gio.File.new_for_path(chatsDir());
  if (!dir.query_exists(null)) return [];

  const enumerator = await dir.enumerate_children_async("standard::name", Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null);
  const names = [];
  for (let infos; (infos = await enumerator.next_files_async(50, GLib.PRIORITY_DEFAULT, null)).length;) {
    infos.forEach((info) => {
      if (info.get_name().endsWith(".json")) names.push(info.get_name().slice(0, -5));
    });
  }

  const chats = await Promise.all(names.map(async (id) => {
    try {
      const { title, model, updated } = await loadChat(id);
      return { id, title, model, updated };
    } catch {
      return null;
    }
  }));
  return chats.filter(Boolean).sort((a, b) => b.updated - a.updated);
}
