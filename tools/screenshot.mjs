/**
 * Headless-скриншоты dev-сборки (меню → создание персонажа → игра).
 *
 * Зачем: у агента в песочнице нет системного Chrome и нельзя докачать его с CDN,
 * но есть @sparticuz/chromium — self-contained сборка для serverless.
 * Она собрана под Amazon Linux 2023, поэтому притворяемся Lambda
 * (AWS_EXECUTION_ENV=AWS_Lambda_nodejs22.x), иначе не доизвлекаются системные .so.
 *
 * Установка (НЕ в package.json — это инструмент, не зависимость продукта):
 *   npm i --no-save @sparticuz/chromium puppeteer-core
 * Запуск (нужен живой dev-сервер на :5173):
 *   AWS_EXECUTION_ENV=AWS_Lambda_nodejs22.x node tools/screenshot.mjs
 * SHOT_DIR=/path/to/dir — куда класть png (по умолчанию /tmp/shots).
 *
 * Замечания: WebGL идёт через SwiftShader (софтверно, ~20 FPS в кадре) —
 * абсолютные числа кадров к реальной машине отношения не имеют.
 * Янтарь/туман/окна сверять по скриншоту можно, тени — с оговорками.
 */
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const OUT = 'process.env.SHOT_DIR ?? "/tmp/shots"';
mkdirSync(OUT, { recursive: true });

const executablePath = await chromium.executablePath();
console.log('chromium:', executablePath);

const browser = await puppeteer.launch({
  executablePath,
  headless: 'shell',
  args: [
    ...chromium.args,
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--window-size=1600,900',
  ],
  defaultViewport: { width: 1600, height: 900, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') console.log(`[console.${t}]`, m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));

await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForSelector('h1', { timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: OUT + '/1-menu.png' });
console.log('menu saved');

// Новая игра → экран создания персонажа
const clicked = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => x.textContent?.includes('Новая игра'));
  if (b) { b.click(); return true; }
  return false;
});
console.log('clicked Новая игра:', clicked);
await new Promise((r) => setTimeout(r, 1500));
await page.screenshot({ path: OUT + '/2-create.png' });
console.log('create saved');

// Попробуем пройти создание: жмём последнюю/подходящую кнопку старта
const started = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => /в пустошь|начать|выйти|в игру/i.test(x.textContent ?? ''));
  if (b) { b.click(); return b.textContent; }
  return null;
});
console.log('start button:', JSON.stringify(started));
await new Promise((r) => setTimeout(r, 12000)); // rapier wasm + первая сборка чанков
await page.screenshot({ path: OUT + '/3-game.png' });
console.log('game saved');

await browser.close();
console.log('done');
