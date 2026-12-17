// screenshots a saved colony (SAVEF = path to a serialized save, e.g. from bot.js with SAVE=...)
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire('C:/Users/Owner/Desktop/Zach Shirley/02 Projects/Amnesia Chess/package.json');
const { chromium } = require('playwright');
const SP = 'C:/Users/Owner/AppData/Local/Temp/claude/s/731640011789/scratchpad';
const TAG = process.env.TAG || 'mid', save = fs.readFileSync(process.env.SAVEF, 'utf8');
const browser = await chromium.launch({ args: ['--mute-audio'] });
const ctx = await browser.newContext({ viewport: { width: +(process.env.VW || 1280), height: +(process.env.VH || 800) }, deviceScaleFactor: +(process.env.DPR || 1) });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
await page.goto(process.env.URL || 'http://127.0.0.1:5877/');
await page.evaluate(sv => { window.__antNoSave = 1; localStorage.clear(); localStorage.setItem('ant-colony:save', sv); }, save);
await page.reload(); await page.evaluate(() => { window.__antNoSave = 1; });
if (await page.isVisible('#bPlay')) await page.click('#bPlay');
await page.waitForTimeout(1500);
await page.keyboard.press('Escape');
const shot = async (name, x, y, z) => { await page.evaluate(([x, y, z]) => { __ant.cam.x = x; __ant.cam.y = y; __ant.cam.z = z; }, [x, y, z]); await page.waitForTimeout(700); await page.screenshot({ path: `${SP}/${TAG}-${name}.png` }); };
if (process.env.CAM) { const [x, y, z] = process.env.CAM.split(',').map(Number); await shot('cam', x, y, z); console.log(JSON.stringify({ errs })); await browser.close(); process.exit(0); }
await shot('nest', 480, 560, 1.6);
await shot('nestz', 480, 460, 3.5);
await shot('wide', 480, 480, 0.85);
console.log(JSON.stringify({ n: await page.evaluate(() => __ant.s.n), errs }));
await browser.close();
