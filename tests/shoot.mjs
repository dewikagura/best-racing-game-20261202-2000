// Takes the four real screenshots: ?shot=start|play|end|overtake, one per
// shots.json entry, at 1280x720, into screenshots/. Expects the game served at
// http://localhost:8901 (run `node serve.ts --port 8901` first).
// Run: node tests/shoot.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const { chromium } = await import(
  `${process.env.HOME}/workspace/motion-test/pw/node_modules/playwright-core/index.mjs`
);

const shots = JSON.parse(readFileSync(new URL('../shots.json', import.meta.url), 'utf8'));
const executablePath = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;

const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
});
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
page.on('requestfailed', (req) => errors.push(`requestfailed: ${req.url()}`));

for (const shot of shots) {
  const url = `http://localhost:8901/?shot=${shot.shot}&seed=${shot.seed}`;
  await page.goto(url, { waitUntil: 'load' });
  try {
    await page.waitForFunction(() => window.__shotReady === true, { timeout: 30000 });
  } catch {
    console.error(`TIMEOUT waiting for __shotReady on ${shot.shot}`);
    process.exitCode = 1;
  }
  const out = new URL(`../screenshots/${shot.name}`, import.meta.url);
  await page.screenshot({ path: out.pathname, type: 'jpeg', quality: 82 });
  const size = (await import('node:fs')).statSync(out.pathname).size;
  console.log(`${shot.name} ${size} bytes (${shot.caption})`);
}
console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no console/page/request errors');
await browser.close();
process.exit(errors.length ? 1 : 0);
