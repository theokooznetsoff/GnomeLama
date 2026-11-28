![GnomeLama4](https://github.com/user-attachments/assets/64b8c9e7-cd14-4adf-92d4-e92d7aac13d9)

# GnomeLama (Linux Copilot)

> [!WARNING]
> **This project is no longer maintained.** Due to a lack of time, I am no longer updating this repository, and it may not work with the latest versions of GNOME. 
> 
> **Feel free to fork this project** and continue development on your own copy if you want to bring it up to date.

GnomeLama is an integration between Ollama (the open source local ai project) and gnome. Trying to bring windows copilot to linux with more functionality.

## Features
- Chat panel with streamed replies from Ollama, OpenAI (Responses API) or Google Gemini
- Model picker grouped by provider, new chat, quick settings and chat export
- Attach text files, documents (PDF, Word, ODT, RTF) and images; images are sent to the model as real images
- Paste long text with Ctrl+V to attach it as a file
- Let the model edit attached files: it returns the new content, which you can copy, save or apply
- Copy code blocks, and run bash blocks in a terminal with Execute

## Known Issues

If you find an issue, please open one in the issues tab.

## Installation

> [!NOTE]
> This extension is only for GNOME (desktop environment) on Linux. It supports GNOME Shell 48, 49, 50 and 51.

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

## Screenshots

![image](https://github.com/user-attachments/assets/311f6fe3-bd67-41a3-841b-c43ab9110d39)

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
