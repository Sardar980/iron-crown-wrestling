import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RENDERS_DIR = path.join(__dirname, 'renders');
fs.mkdirSync(RENDERS_DIR, { recursive: true });

const STARS = [
  { id: 'vektor-kron', outfit: 'ppv_grand_crown' },
  { id: 'valeria-sterling', outfit: 'ppv_grand_crown' },
  { id: 'marcus-vance', outfit: 'street_hardcore' },
  { id: 'tariq-al-mansoor', outfit: 'ppv_grand_crown' },
  { id: 'darius-cole', outfit: 'default' },
  { id: 'julian-mercer', outfit: 'default' },
  { id: 'nadia-volkov', outfit: 'ppv_grand_crown' },
  { id: 'sora-hayashi', outfit: 'default' },
  { id: 'callum-macleod', outfit: 'street_hardcore' },
  { id: 'zane-morales', outfit: 'default' },
  { id: 'kenji-takahashi', outfit: 'default' },
];

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Preview server did not start on ${url}`);
}

async function run() {
  const port = 4181;
  const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: ROOT,
    stdio: 'pipe',
  });

  try {
    await waitForServer(`http://127.0.0.1:${port}`);
    const pyCode = `
import json, os
from playwright.sync_api import sync_playwright

url = "http://127.0.0.1:${port}"
out_dir = "${RENDERS_DIR}"
stars = json.loads('${JSON.stringify(STARS)}')

with sync_playwright() as p:
    browser = p.chromium.launch(
        headless=True,
        args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
    )
    page = browser.new_page(viewport={"width": 720, "height": 960})
    page.goto(url, wait_until="networkidle")
    page.wait_for_function("() => Boolean(window.__IRON_CROWN__)", timeout=20000)
    page.evaluate("() => { document.getElementById('ui-root').style.display = 'none'; }")
    for s in stars:
        page.evaluate("async ([id, outfit]) => { await window.__IRON_CROWN__.engine.renderStudioPortrait(id, outfit); }", [s["id"], s["outfit"]])
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(out_dir, f"{s['id']}.png"))
        print(f"  [RENDER] {s['id']} ({s['outfit']})")
    browser.close()
`;
    const py = spawn('python3', ['-c', pyCode], { cwd: ROOT, stdio: 'inherit' });
    const code = await new Promise((resolve) => py.on('close', resolve));
    if (code !== 0) process.exit(code);
  } finally {
    server.kill('SIGKILL');
  }
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
