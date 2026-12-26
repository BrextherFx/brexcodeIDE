import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = path.join(repoRoot, 'resources', 'icons');
const winIconsDir = path.join(iconsDir, 'win32');
const serverIconsDir = path.join(iconsDir, 'server');
fs.mkdirSync(winIconsDir, { recursive: true });
fs.mkdirSync(serverIconsDir, { recursive: true });

const e2eRequire = createRequire(path.join(repoRoot, 'tests', 'e2e', 'package.json'));
const { chromium } = e2eRequire('playwright-core');

function findBrowserExecutable() {
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.find((p) => fs.existsSync(p));
}

const logoSvg = fs.readFileSync(path.join(iconsDir, 'brexcode-logo.svg'), 'utf8');
const bannerSvg = fs.readFileSync(path.join(iconsDir, 'brexcode-banner.svg'), 'utf8');
const logo1024Path = path.join(iconsDir, 'brexcode-1024.png');
const bannerPngPath = path.join(iconsDir, 'brexcode-banner.png');

const browserExe = findBrowserExecutable();
if (!browserExe) {
  throw new Error('Chrome or Edge executable not found for SVG rasterization');
}
const browser = await chromium.launch({ executablePath: browserExe, headless: true });
try {
  // 1. Render crisp 1024x1024 transparent PNG of the 乙-B emblem
  const iconPage = await browser.newPage({
    viewport: { width: 1024, height: 1024 },
    deviceScaleFactor: 1,
  });
  await iconPage.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent;display:flex;align-items:center;justify-content:center;width:1024px;height:1024px;">${logoSvg}</body></html>`
  );
  await iconPage.evaluate(() => {
    const svg = document.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', '1024');
      svg.setAttribute('height', '1024');
    }
  });
  await iconPage.screenshot({ path: logo1024Path, omitBackground: true });
  await iconPage.close();

  // 2. Render 1280x340 banner PNG for README showcase
  const bannerPage = await browser.newPage({
    viewport: { width: 1280, height: 340 },
    deviceScaleFactor: 1,
  });
  await bannerPage.setContent(
    `<!doctype html><html><body style="margin:0;background:transparent;width:1280px;height:340px;">${bannerSvg}</body></html>`
  );
  await bannerPage.evaluate(() => {
    const svg = document.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', '1280');
      svg.setAttribute('height', '340');
    }
  });
  await bannerPage.screenshot({ path: bannerPngPath, omitBackground: true });
  await bannerPage.close();
} finally {
  await browser.close();
}

// 3. Generate multi-res Windows .ico, Start Menu tiles, server PNGs, and Inno Setup BMPs via Python Pillow
const pyScript = `
import os
from PIL import Image, ImageDraw

icons_dir = ${JSON.stringify(iconsDir)}
win_dir = ${JSON.stringify(winIconsDir)}
srv_dir = ${JSON.stringify(serverIconsDir)}
src = Image.open(${JSON.stringify(logo1024Path)}).convert("RGBA")

# Windows ICO with full 16..256 sizes
ico_path = os.path.join(icons_dir, "brexcode.ico")
src.save(ico_path, format="ICO", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])

# Windows Start Menu tiles
for sz, name in [(150, "code_150x150.png"), (70, "code_70x70.png")]:
    tile = Image.new("RGBA", (sz, sz), (0, 0, 0, 0))
    inset = max(4, int(sz * 0.14))
    mark = src.resize((sz - inset * 2, sz - inset * 2), Image.Resampling.LANCZOS)
    tile.paste(mark, (inset, inset), mark)
    tile.save(os.path.join(win_dir, name))

# Linux / Server PNGs
for sz, target in [
    (1024, os.path.join(icons_dir, "brexcode-linux.png")),
    (192, os.path.join(srv_dir, "code-192.png")),
    (512, os.path.join(srv_dir, "code-512.png")),
]:
    src.resize((sz, sz), Image.Resampling.LANCZOS).save(target)
src.save(os.path.join(srv_dir, "favicon.ico"), format="ICO", sizes=[(16,16),(32,32),(48,48)])

# Inno Setup large sidebar banners & small header squares (Graphite #161618 -> #111113)
big_sizes = {
    "100": (164, 314),
    "125": (192, 386),
    "150": (246, 459),
    "175": (273, 556),
    "200": (328, 604),
    "225": (355, 700),
    "250": (410, 797),
}
small_sizes = {
    "100": (55, 55),
    "125": (64, 68),
    "150": (83, 80),
    "175": (92, 97),
    "200": (110, 106),
    "225": (119, 123),
    "250": (138, 140),
}

for k, (w, h) in big_sizes.items():
    img = Image.new("RGB", (w, h), (17, 17, 19))
    draw = ImageDraw.Draw(img)
    # Vertical Graphite sheen + right hairline separator
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(22 - 5 * t)
        g = int(22 - 5 * t)
        b = int(25 - 6 * t)
        draw.line([(0, y), (w - 1, y)], fill=(r, g, b))
    draw.line([(w - 1, 0), (w - 1, h - 1)], fill=(45, 45, 52))
    draw.rectangle([(0, 0), (w - 1, max(2, h // 120))], fill=(59, 130, 246))
    mark_sz = int(w * 0.62)
    mark = src.resize((mark_sz, mark_sz), Image.Resampling.LANCZOS)
    img.paste(mark, ((w - mark_sz) // 2, int(h * 0.28)), mark)
    img.save(os.path.join(win_dir, f"inno-big-{k}.bmp"), format="BMP")

for k, (w, h) in small_sizes.items():
    img = Image.new("RGB", (w, h), (22, 22, 24))
    mark_sz = int(min(w, h) * 0.86)
    mark = src.resize((mark_sz, mark_sz), Image.Resampling.LANCZOS)
    img.paste(mark, ((w - mark_sz) // 2, (h - mark_sz) // 2), mark)
    img.save(os.path.join(win_dir, f"inno-small-{k}.bmp"), format="BMP")

print("BRAND_ASSETS_GENERATED_OK")
`;

execFileSync('python', ['-c', pyScript], { stdio: 'inherit' });
console.log('[BrexCode] Generated all icon, tile, banner, and Inno Setup assets under resources/icons.');
