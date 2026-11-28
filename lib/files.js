/**
 * Reading attachments, file pickers and writing files
 */
import GdkPixbuf from "gi://GdkPixbuf";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import "./gio.js";

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "json", "xml", "html", "htm", "css", "js", "ts", "py", "sh", "c", "cpp", "h",
  "java", "rs", "go", "log", "ini", "toml", "csv", "yaml", "yml",
]);

// Images every provider accepts as they are; other formats are sent as PNG
const IMAGE_MIME_TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const CONVERTED_IMAGES = new Set(["bmp", "svg", "tif", "tiff"]);

// Documents are turned into text by a command line tool: [argv, package]
const DOCUMENTS = {
  pdf: [(path) => ["pdftotext", "-layout", "-q", path, "-"], "poppler-utils"],
  docx: [(path) => ["docx2txt", path, "-"], "docx2txt"],
  odt: [(path) => ["odt2txt", path], "odt2txt"],
  doc: [(path) => ["catdoc", path], "catdoc"],
  rtf: [(path) => ["unrtf", "--text", path], "unrtf"],
};

const SUPPORTED_PATTERNS = [
  ...TEXT_EXTENSIONS, ...Object.keys(IMAGE_MIME_TYPES), ...CONVERTED_IMAGES, ...Object.keys(DOCUMENTS),
].map((ext) => `*.${ext}`);

const openDialogs = new Set();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Runs a command and returns its standard output
 * @param {string[]} argv - Command and arguments
 * @returns {Promise<string>} Output
 */
async function run(argv) {
  const proc = Gio.Subprocess.new(argv, Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
  const [stdout, stderr] = await proc.communicate_utf8_async(null, null);
  if (!proc.get_successful()) {
    throw new Error(stderr?.trim() || `${argv[0]} failed`);
  }
  return stdout ?? "";
}

/**
 * Loads a file the user attached.
 *
 * Text files and documents become `{kind: "text", text}`; images become
 * `{kind: "image", mime, data}` with base64 data. `writable` marks files
 * whose edited content can be written back to the same path.
 * @param {string} path - File path
 * @returns {Promise<object>} The attachment
 */
export async function loadAttachment(path) {
  const file = Gio.File.new_for_path(path);
  const name = file.get_basename();
  const ext = name.includes(".") ? name.split(".").pop().toLowerCase() : "";

  if (IMAGE_MIME_TYPES[ext]) {
    const [bytes] = await file.load_contents_async(null);
    return { kind: "image", name, path, mime: IMAGE_MIME_TYPES[ext], data: GLib.base64_encode(bytes) };
  }
  if (CONVERTED_IMAGES.has(ext)) {
    const [, png] = GdkPixbuf.Pixbuf.new_from_file(path).save_to_bufferv("png", [], []);
    return { kind: "image", name, path, mime: "image/png", data: GLib.base64_encode(png) };
  }
  if (DOCUMENTS[ext]) {
    const [argv, pkg] = DOCUMENTS[ext];
    const command = argv(path);
    if (!GLib.find_program_in_path(command[0])) {
      throw new Error(`Opening .${ext} files needs ${command[0]}. Install it with your package manager, e.g. sudo apt install ${pkg}`);
    }
    const text = (await run(command)).trim();
    if (!text) {
      throw new Error(`No text could be read from ${name}. It may be empty, protected or only contain images.`);
    }
    return { kind: "text", name, path, text, writable: false };
  }

  const [bytes] = await file.load_contents_async(null);
  if (!TEXT_EXTENSIONS.has(ext) && bytes.includes(0)) {
    throw new Error(`Unsupported file format: ${name}`);
  }
  return { kind: "text", name, path, text: decoder.decode(bytes), writable: true };
}

/**
 * Writes text to a file, replacing it
 * @param {string} path - Destination
 * @param {string} text - Content
 * @returns {Promise<void>}
 */
export async function writeText(path, text) {
  const bytes = new GLib.Bytes(encoder.encode(text));
  await Gio.File.new_for_path(path).replace_contents_bytes_async(
    bytes, null, false, Gio.FileCreateFlags.REPLACE_DESTINATION, null
  );
}

/**
 * Shows a zenity file dialog
 * @param {string[]} args - Extra zenity arguments
 * @returns {Promise<string|null>} The chosen path, or null if cancelled
 */
async function zenity(args) {
  if (!GLib.find_program_in_path("zenity")) {
    throw new Error("The file dialog needs zenity. Install it with your package manager, e.g. sudo apt install zenity");
  }
  const proc = Gio.Subprocess.new(["zenity", "--file-selection", ...args], Gio.SubprocessFlags.STDOUT_PIPE);
  openDialogs.add(proc);
  try {
    const [stdout] = await proc.communicate_utf8_async(null, null);
    return proc.get_successful() && stdout?.trim() ? stdout.trim() : null;
  } finally {
    openDialogs.delete(proc);
  }
}

/** Closes any file dialog that is still open, so none outlives the extension */
export function closeFileDialogs() {
  openDialogs.forEach((proc) => proc.force_exit());
  openDialogs.clear();
}

/**
 * @returns {Promise<string|null>} A file to attach, or null
 */
export function chooseFile() {
  return zenity(["--title=Attach a file", `--file-filter=Supported files | ${SUPPORTED_PATTERNS.join(" ")}`]);
}

/**
 * @param {string} fileName - Suggested file name in the home folder
 * @returns {Promise<string|null>} Where to save, or null
 */
export function chooseSavePath(fileName) {
  const suggested = GLib.build_filenamev([GLib.get_home_dir(), fileName]);
  return zenity(["--save", "--confirm-overwrite", "--title=Save file", `--filename=${suggested}`]);
}
