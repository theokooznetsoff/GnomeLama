![GnomeLama4](https://github.com/user-attachments/assets/64b8c9e7-cd14-4adf-92d4-e92d7aac13d9)

# GnomeLama (Linux Copilot)

GnomeLama is an AI chat panel for the GNOME desktop, in the spirit of Windows Copilot. Click **AI** in the top bar to open a panel at the side of the screen, where you can chat with local models through [Ollama](https://ollama.com/), or with OpenAI and Google Gemini using your own API key.

![GnomeLama chat panel next to the desktop](docs/screenshot.png)

## Features

### Chat
- Replies stream in as they are written, with a indicator while the model is thinking
- Markdown in replies: headings, lists, quotes, bold, italics and inline code
- Code blocks with syntax colors and a **Copy** button; bash blocks also get **Execute**, which runs them in a terminal (only when you press it)
- Long messages grow the message box, then scroll; Shift+Enter or Ctrl+Enter adds a new line

### Models
- Ollama models, plus OpenAI and Gemini when an API key is set, all in one model menu
- Search the model menu by model or provider name
- A temperature and a system prompt you can change from the settings menu in the panel

### Chat library
- Save a chat with the save button in the panel header. The button shows a tick while the chat matches its saved copy
- Saving the same chat again replaces its earlier save
- Each saved chat is named automatically by the model used in that chat
- Open the library to search, reopen or delete saved chats. Reopened chats carry on with the model they were using
- Chats are stored as JSON files in `~/.local/share/linux-copilot/chats/`

### Attachments
- Attach text files, documents (PDF, Word, ODT, RTF) and images with the paperclip; images are sent to vision models as real images
- Copy files in your file manager and press Ctrl+V in the message box to attach them
- Pasting long text attaches it as a file instead of filling the message box
- Let the model edit attached files: it returns the new content, which you can copy, save or apply to the file

### Customisation
- Panel width, position (left or right), monitor, padding and icon sizes
- Colors and opacity of the panel, message box and both kinds of message, and message shadows
- Export a chat as a text file

## Known Issues

If you find an issue, please open one in the issues tab.

## Installation

> [!NOTE]
> This extension is only for GNOME (desktop environment) on Linux. It supports and has been tested on GNOME Shell 48, 49, 50 and 51.

1. Clone this repository to your GNOME extensions directory:
   ```bash
   git clone https://github.com/theokooznetsoff/GnomeLama.git ~/.local/share/gnome-shell/extensions/linux-copilot@theokooznetsoff
   ```
2. Compile the settings schema:
   ```bash
   glib-compile-schemas ~/.local/share/gnome-shell/extensions/linux-copilot@theokooznetsoff/schemas/
   ```
3. Log out and back in (on Wayland GNOME Shell only picks up new extensions after a new login).
4. Enable the extension:
   ```bash
   gnome-extensions enable linux-copilot@theokooznetsoff
   ```

The file picker and "Save As" use `zenity`, and the "Execute" button for bash code blocks opens Ptyxis, GNOME Console, GNOME Terminal or `x-terminal-emulator`, whichever is installed.

### Upgrading from `linux-copilot@TheoThePerson`

The extension ID and settings schema changed (`org.gnome.shell.extensions.gnomelama` is now `org.gnome.shell.extensions.linux-copilot`). To keep your old settings, run this once after installing the new version:

```bash
dconf dump /org/gnome/shell/extensions/gnomelama/ | dconf load /org/gnome/shell/extensions/linux-copilot/
```

Then disable and remove the old `linux-copilot@TheoThePerson` extension.

### Packaging for extensions.gnome.org

```bash
gnome-extensions pack --force \
  --extra-source=lib --extra-source=services \
  --extra-source=ui --extra-source=icons
```

This leaves out the development files (`README.md`, `eslint.config.mjs`).

## Attachments

Click the paperclip to attach a file. Text files can be attached read-only, or with edits allowed: the model then answers with the full new content of each file it changed, and an **Apply** button writes it back. Images (PNG, JPEG, WebP, GIF, and BMP/SVG/TIFF converted to PNG) are sent to vision models directly. Documents are converted to text first:

- Text files (.txt, .md, .json, .xml, .html, etc.)
- Word documents (.doc, .docx)
- OpenDocument Text (.odt)
- PDF documents (.pdf)
- Rich Text Format (.rtf)

### File Upload

To enable using these documents with the extension you need to install:

- For .docx files: `docx2txt`
- For .odt files: `odt2txt`
- For .doc files: `catdoc`
- For .rtf files: `unrtf`
- For .pdf files: `pdftotext` (usually part of the `poppler-utils` package)

On Debian/Ubuntu-based systems, you can install these with:

```bash
sudo apt install docx2txt odt2txt catdoc unrtf poppler-utils
```

On Fedora/RHEL-based systems:

```bash
sudo dnf install docx2txt odt2txt catdoc unrtf poppler-utils
```

On Arch Linux:

```bash
sudo pacman -S catdoc poppler
yay -S docx2txt odt2txt unrtf
```

### PDF Handling

For PDF files, the extension uses `pdftotext` to extract text content. Please note:

- PDF files that are primarily image-based (scanned documents) may not show any text content
- Password-protected PDFs cannot be displayed
- Some PDFs with complex layouts may not convert perfectly
- Converting large PDFs may take a moment

## Contributing

1. Fork this repository.
2. Create a new branch (`git checkout -b feature-branch`).
3. Commit your changes (`git commit -am 'Add new feature'`).
4. Push to the branch (`git push origin feature-branch`).
5. Create a new Pull Request.

If you want a model or platform integrated that is not available yet, please feel free to request it in the issues tab.

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=theokooznetsoff/GnomeLama&type=Date)](https://star-history.com/#theokooznetsoff/GnomeLama&Date)


## License

This project is licensed under the MIT License.
