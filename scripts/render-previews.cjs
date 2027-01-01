// Run after npm run build:renderer with: npm exec electron -- scripts/render-previews.cjs
// Renders the real React UI with an isolated, fictional desktop bridge.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
app.on('window-all-closed', () => {});

async function main() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'filedeck-preview-'));
  app.setPath('userData', profile);
  await app.whenReady();
  {
    const output = path.resolve('docs/screenshots');
    await fs.mkdir(output, { recursive: true });
    for (const theme of ['dark', 'light']) {
      const win = new BrowserWindow({
        width: 1600, height: 1000, useContentSize: true, show: false,
        webPreferences: {
          preload: path.join(__dirname, 'preview-preload.cjs'),
          contextIsolation: true, nodeIntegration: false, sandbox: false,
          backgroundThrottling: false, offscreen: true, partition: `preview-${theme}`,
        },
      });
      try {
        await win.loadFile(path.resolve('dist/index.html'));
        await win.webContents.executeJavaScript(`localStorage.setItem('filedeck.theme', '${theme}'); localStorage.setItem('filedeck.language', 'en');`);
        await new Promise((resolve) => {
          win.webContents.once('did-finish-load', resolve);
          win.webContents.reload();
        });
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
          const ready = await win.webContents.executeJavaScript(`document.documentElement.dataset.theme === '${theme}' && document.querySelectorAll('.folder-card').length === 3 && document.body.innerText.includes('Brand Guide.pdf') && !document.body.innerText.includes('Calculating folder contents')`);
          if (ready) break;
          await new Promise((resolve) => setTimeout(resolve, 150));
        }
        const ready = await win.webContents.executeJavaScript(`document.body.innerText.includes('Brand Guide.pdf') && !document.body.innerText.includes('Calculating folder contents')`);
        if (!ready) throw new Error('Preview did not finish rendering');
        win.webContents.invalidate();
        await new Promise((resolve) => setTimeout(resolve, 1000));
        const image = await win.webContents.capturePage();
        await fs.writeFile(path.join(output, `filedeck-${theme}.png`), image.toPNG());
      } finally {
        win.destroy();
      }
    }
  }
}

main().then(() => app.quit()).catch((error) => {
  console.error(error);
  app.exit(1);
});
