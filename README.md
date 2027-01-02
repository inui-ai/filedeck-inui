# FileDeck

FileDeck is a Windows desktop file manager and Google Drive sync dashboard built with Electron, React, and TypeScript.

[Contributing](CONTRIBUTING.md) · [MIT License](LICENSE)

## Download

**[Download FileDeck v1.2.1 for Windows x64](https://github.com/inui-ai/filedeck-inui/releases/download/v1.2.1/FileDeck-Setup-1.2.1-x64.exe)**

Run the downloaded installer to install FileDeck. The installer is not digitally signed.

[View all releases](https://github.com/inui-ai/filedeck-inui/releases)

## Screenshots

Both themes are shown with fictional sample data. No personal files or account details are displayed.

### Dark theme

![FileDeck dark theme](docs/screenshots/filedeck-dark.png)

### Light theme

![FileDeck light theme](docs/screenshots/filedeck-light.png)

## Features

- Browse local folders, search files, and view folder counts and sizes.
- Rename, move, and organize local files automatically.
- Open the Windows Recycle Bin from the sidebar to restore deleted items.
- Browse Google Drive and manage file transfers using your own OAuth credentials.
- Use Ctrl+Z and Ctrl+Y for supported local operations during the current session.
- Switch between English and Indonesian or change the app theme.

## Getting started

Install Node.js and npm, then run the following from the project directory.

```powershell
npm ci
npm run dev
```

To build and run the production app, use `npm start`.

## Google Drive setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable the Google Drive API under **APIs & Services → Library**.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**.
4. Select **Desktop app** as the application type.
5. Enter the client ID and client secret in FileDeck's Google Drive settings, or provide them in a local `.env` file using `.env.example` as a template.
6. Connect your Google account in FileDeck and complete the browser sign-in.

## Development

```powershell
npm run typecheck
npm test
npm run build
```

To regenerate the screenshots with sample data, run `npm run build:renderer` followed by `npm exec electron -- scripts/render-previews.cjs`.

## Windows installer

Run `npm run release:win` to build the Windows x64 installer. The output is written to `release/FileDeck-Setup-<version>-x64.exe`. The `release/win-unpacked` directory contains the packaged application for local testing.

See the [Windows release test report](docs/RELEASE-TEST-1.0.0.md) for the historical 1.0.0 test results.

## Local history and deleted files

Local history lasts for the current session and covers folder creation, renaming, moving, and automatic organization. FileDeck stops an operation if an item has changed or the destination is occupied. A created folder containing files is not removed when its creation is undone.

Deleted items are sent to the Windows Recycle Bin, and deletion clears FileDeck's local history. Restore deleted items from the Recycle Bin. Google Drive operations are outside this history.

## License and attribution

FileDeck is available under the [MIT License](LICENSE). File and folder icons use [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme). Its license is included in [public/licenses](public/licenses/material-icon-theme.txt).
