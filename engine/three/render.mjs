// Usage: node render.mjs timeline.json video out.mp4      -> silent 1080x1920 30fps video
//        node render.mjs timeline.json stills outdir i:t ...  -> PNG frames
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process';
import { serve } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [tlPath, mode, out, ...rest] = process.argv.slice(2);
const tl = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
const srv = await serve(); const port = srv.address().port;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
page.on('pageerror', e => { console.error('PAGE ERROR', e.message); process.exit(2); });
page.on('console', m => { if (m.type() === 'error') console.error('console:', m.text()); });
await page.goto(`http://localhost:${port}/index.html`); await page.waitForFunction('window.ready === true', null, { timeout: 60000 });
await page.evaluate(tl => window.setupTL(tl), tl);
const FPS = 30;
if (mode === 'stills') {
  fs.mkdirSync(out, { recursive: true });
  for (const spec of rest) { const [i, t] = spec.split(':').map(Number);
    const [d] = await page.evaluate(([i, t]) => window.renderBatch([[i, t]], 'image/png'), [i, t]);
    const f = path.join(out, `still3d_${String(i).padStart(2, '0')}_${t.toFixed(2)}.png`); fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')); console.log(f); }
} else {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const frames = []; tl.scenes.forEach((sc, i) => { const n = Math.round(sc.dur * FPS); for (let f = 0; f < n; f++) frames.push([i, f / FPS]); });
  const t0 = Date.now(); const B = 6;
  for (let k = 0; k < frames.length; k += B) {
    const imgs = await page.evaluate(list => window.renderBatch(list, 'image/jpeg', 0.93), frames.slice(k, k + B));
    for (const d of imgs) { if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise(r => ff.stdin.once('drain', r)); }
    if ((k / B) % 50 === 0) console.log(`  frame ${k}/${frames.length}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end(); await new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg ' + c))));
  console.log(`  ${frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
await browser.close(); srv.close();
