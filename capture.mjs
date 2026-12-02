// capture.mjs — takes the screenshots listed in shots.json with headless
// Chromium over the DevTools protocol (Node standard library only).
// Serves game/ with serve.ts, opens each deterministic ?shot= scene at
// 1280x720, saves a JPEG, and reports page errors. Also smoke-tests play
// mode (Enter to start, drive a few seconds) and counts page exceptions.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const shots = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
const exe =
  process.env.HOME +
  '/.cache/puppeteer/chrome-headless-shell/linux-158.0.8127.91/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 8124;
const DEBUG = 9334;

if (!existsSync(exe)) {
  console.error('headless shell not found at', exe);
  process.exit(1);
}

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'ignore' });
const chrome = spawn(exe, [
  '--headless',
  '--disable-gpu',
  '--no-sandbox',
  `--remote-debugging-port=${DEBUG}`,
  '--window-size=1280,720',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://localhost:${DEBUG}/json/version`);
      const info = await res.json();
      return new WebSocket(info.webSocketDebuggerUrl);
    } catch {
      await sleep(250);
    }
  }
  throw new Error('chromium debug port never came up');
}

try {
  const ws = await connect();
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let nextId = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener('message', (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data.result);
      pending.delete(data.id);
    } else if (data.method) {
      events.push(data);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);

  const errorList = () =>
    events
      .filter(
        (e) =>
          e.method === 'Runtime.exceptionThrown' ||
          (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error'),
      )
      .map((e) => e.params.exceptionDetails?.exception?.description || e.params.args?.map((a) => a.value).join(' '));

  for (const shot of shots) {
    events.length = 0;
    await send('Page.navigate', { url: `http://localhost:${PORT}/${shot.query}` }, sessionId);
    await sleep(900);
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }, sessionId);
    const bytes = Buffer.from(data, 'base64');
    writeFileSync(join(here, 'screenshots', shot.name), bytes);
    console.log('shot', shot.name, bytes.length, 'bytes; errors:', errorList().length);
  }

  // Play-mode smoke test: menu -> Enter -> drive a few seconds.
  events.length = 0;
  await send('Page.navigate', { url: `http://localhost:${PORT}/` }, sessionId);
  await sleep(500);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter' }, sessionId);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter' }, sessionId);
  await sleep(3500); // countdown
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp' }, sessionId);
  await sleep(4000);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft' }, sessionId);
  await sleep(1200);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft' }, sessionId);
  await sleep(1500);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp' }, sessionId);
  const errs = errorList();
  console.log('play-mode errors:', errs.length, errs.slice(0, 3));
  const hud = await send(
    'Runtime.evaluate',
    {
      expression: `(()=>{const c=document.querySelector('#game'); return c ? 'canvas ok' : 'no canvas'})()`,
      returnByValue: true,
    },
    sessionId,
  );
  console.log('canvas:', hud?.result?.value);
  ws.close();
} finally {
  chrome.kill();
  server.kill();
}
