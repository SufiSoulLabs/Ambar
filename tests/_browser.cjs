// Shared Playwright + static HTTP server + visual-sheet helper for AMBAR tests.
// Uses pre-installed /usr/bin/google-chrome + /home/antigravity/work-ambar tooling
// so zero Chromium re-downloads or external servers are needed.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('/home/antigravity/work-ambar/node_modules/playwright');

const AMBAR_ROOT = path.resolve(__dirname, '..');
const WORK_DIR = '/home/antigravity/work-ambar';
const PYTHON_BIN = path.join(WORK_DIR, 'py/bin/python');
const CHROME_BIN = '/usr/bin/google-chrome';
const VESPER_SCRIPTS = '/home/antigravity/SufiSoulLabs/vesper/.claude/skills/game-floor/scripts';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
};

const LAUNCH_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--autoplay-policy=no-user-gesture-required',
  '--no-sandbox',
];

function startStaticServer(root = AMBAR_ROOT) {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    if (cleanUrl === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    const rel = decodeURIComponent(cleanUrl === '/' ? '/index.html' : cleanUrl);
    const full = path.resolve(root, '.' + rel);
    if (!full.startsWith(root) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found: ' + rel);
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        url: `http://127.0.0.1:${port}/`,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

async function launchChrome() {
  return chromium.launch({
    executablePath: CHROME_BIN,
    args: LAUNCH_ARGS,
  });
}

// Opens a clean browser context + page with pointerlock stub, error collector,
// and optional deterministic virtual rAF stepper (__hold / __step(n)).
async function openGamePage(
  browser,
  url,
  {
    viewport = { width: 960, height: 540 },
    hasTouch = false,
    isMobile = false,
    reducedMotion = 'no-preference',
    virtualClock = false,
    extraInitScript = null,
    timeoutMs = 90000,
  } = {},
) {
  const context = await browser.newContext({
    viewport,
    hasTouch,
    isMobile,
    reducedMotion,
  });
  const page = await context.newPage();
  const errors = [];

  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text().slice(0, 400)}`);
    }
  });

  await page.addInitScript((useClock) => {
    Element.prototype.requestPointerLock = () => Promise.resolve();
    if (!useClock) return;
    let now = performance.now();
    const realRaf = window.requestAnimationFrame.bind(window);
    const queue = [];
    window.__hold = false;
    window.requestAnimationFrame = (cb) => {
      if (window.__hold) {
        queue.push(cb);
        return queue.length;
      }
      return realRaf((ts) => {
        now = ts;
        cb(ts);
      });
    };
    window.__holdClock = () =>
      new Promise((resolve) => {
        window.__hold = true;
        const poll = () => {
          if (queue.length > 0) resolve(queue.length);
          else realRaf(poll);
        };
        poll();
      });
    window.__skipGlDraw = false;
    const wrapGl = (proto) => {
      if (!proto || proto.__ambarSkipWrapped) return;
      proto.__ambarSkipWrapped = true;
      for (const fn of [
        'drawElements',
        'drawArrays',
        'drawElementsInstanced',
        'drawArraysInstanced',
        'clear',
      ]) {
        const orig = proto[fn];
        if (typeof orig !== 'function') continue;
        proto[fn] = function (...args) {
          if (window.__skipGlDraw) return;
          return orig.apply(this, args);
        };
      }
    };
    if (typeof WebGL2RenderingContext !== 'undefined') wrapGl(WebGL2RenderingContext.prototype);
    if (typeof WebGLRenderingContext !== 'undefined') wrapGl(WebGLRenderingContext.prototype);
    window.__step = (frames = 1, dtMs = 1000 / 60) => {
      for (let i = 0; i < frames; i++) {
        now += dtMs;
        const batch = queue.splice(0, queue.length);
        for (let j = 0; j < batch.length; j++) batch[j](now);
      }
    };
  }, virtualClock);

  if (extraInitScript) {
    await page.addInitScript(extraInitScript);
  }

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
  await page.waitForFunction(
    () => Boolean(window.ambar && window.ambar.now && window.ambar.now.ready),
    null,
    { timeout: timeoutMs, polling: 50 },
  );

  return { context, page, errors };
}

// Safely pause real rAF and wait until the game loop has re-queued into virtual queue.
async function holdClock(page) {
  await page.evaluate(() => {
    if (typeof window.__holdClock === 'function') return window.__holdClock();
    window.__hold = true;
    return 0;
  });
}

// Start the game cleanly via QA hook or primary title button.
async function startGame(page) {
  await page.evaluate(() => {
    if (window.ambar?.qa?.start) {
      window.ambar.qa.start();
    } else {
      const btn = document.querySelector('#begin, #go, button[data-action="begin"], button');
      if (btn) btn.click();
    }
  });
  await page.waitForFunction(
    () => Boolean(window.ambar?.now?.started),
    null,
    { timeout: 15000, polling: 30 },
  );
}

// Step N virtual frames cleanly without saturating SwiftShader's GPU queue:
// - When virtualClock is held & renderLast=true (default), mutes rasterization for
//   the first (N-1) frames (chunked with event-loop yields) and draws the final frame.
// - Pass { renderLast: false } to fast-forward pure physics without drawing.
// - Pass { drawEvery: true } to draw every frame in chunk=2 yielded bursts.
async function advanceFrames(page, count = 1, { renderLast = true, drawEvery = false } = {}) {
  await page.evaluate(
    async ({ n, drawEnd, every }) => {
      if (window.__hold && typeof window.__step === 'function') {
        if (every) {
          window.__skipGlDraw = false;
          for (let done = 0; done < n; done += 2) {
            window.__step(Math.min(2, n - done));
            await new Promise((r) => setTimeout(r, 0));
          }
          return;
        }
        const skip = drawEnd ? Math.max(0, n - 1) : n;
        if (skip > 0) {
          window.__skipGlDraw = true;
          for (let done = 0; done < skip; done += 2) {
            window.__step(Math.min(2, skip - done));
            if (done % 16 === 0) await new Promise((r) => setTimeout(r, 0));
          }
        }
        window.__skipGlDraw = false;
        if (drawEnd && n > 0) {
          window.__step(1);
          await new Promise((r) => setTimeout(r, 0));
        }
        return;
      }
      for (let i = 0; i < n; i++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    },
    { n: count, drawEnd: renderLast, every: drawEvery },
  );
}

// Screenshot helper with generous SwiftShader default timeout (90s).
async function snap(page, filePath, opts = {}) {
  return page.screenshot({ path: filePath, timeout: 90000, ...opts });
}

// Build side-by-side contact sheet via Vesper's read-only sheet.py.
function makeContactSheet(outPng, inputPngs, cols = 3) {
  if (!inputPngs.length) return null;
  execFileSync(PYTHON_BIN, [path.join(VESPER_SCRIPTS, 'sheet.py'), outPng, ...inputPngs], {
    env: { ...process.env, COLS: String(cols) },
    stdio: 'inherit',
  });
  return outPng;
}

// Build colour + greyscale + 160px thumbnail comparison sheet via Vesper's read-only value.py.
function makeValueSheet(outPng, inputPngs) {
  if (!inputPngs.length) return null;
  execFileSync(PYTHON_BIN, [path.join(VESPER_SCRIPTS, 'value.py'), outPng, ...inputPngs], {
    stdio: 'inherit',
  });
  return outPng;
}

// Check that a saved PNG is not blank/flat (single solid color).
function measureImageStats(pngPath) {
  const out = execFileSync(
    PYTHON_BIN,
    [
      '-c',
      `import sys, numpy as np; from PIL import Image; ` +
        `im = np.asarray(Image.open(sys.argv[1]).convert('RGB'), dtype=np.float32); ` +
        `print(f'{im.mean():.2f} {im.std():.2f} {im.shape[1]} {im.shape[0]}')`,
      pngPath,
    ],
    { encoding: 'utf8' },
  ).trim();
  const [mean, std, w, h] = out.split(/\s+/).map(Number);
  return { mean, std, width: w, height: h };
}

// Parse optional CLI flags: `--url http://...` and positional output dir.
function parseCli(argv, defaultOut) {
  let url = null;
  const positional = [];
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--url' && argv[i + 1]) {
      url = argv[++i];
    } else {
      positional.push(argv[i]);
    }
  }
  const outDir = path.resolve(positional[0] || defaultOut);
  fs.mkdirSync(outDir, { recursive: true });
  return { url, outDir, positional };
}

module.exports = {
  AMBAR_ROOT,
  WORK_DIR,
  PYTHON_BIN,
  CHROME_BIN,
  VESPER_SCRIPTS,
  startStaticServer,
  launchChrome,
  openGamePage,
  holdClock,
  startGame,
  advanceFrames,
  snap,
  makeContactSheet,
  makeValueSheet,
  measureImageStats,
  parseCli,
};
