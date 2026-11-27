// Pilota o Chrome headless pelo DevTools Protocol: roda um roteiro de passos sobre a interface do PhysicsTEX.
// Uso: node tests/cdp.mjs roteiro.json   (veja tests/rodar.sh)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const roteiro = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const largura = roteiro.largura || 1480, altura = roteiro.altura || 920;
const perfil = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'ptex-chrome-'));
const porta = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('google-chrome-stable', ['--headless=new', `--remote-debugging-port=${porta}`, `--user-data-dir=${perfil}`,
  `--window-size=${largura},${altura}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars=false', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
let alvo;
for (let i = 0; i < 60 && !alvo; i++) {
  await dormir(150);
  try { alvo = (await (await fetch(`http://127.0.0.1:${porta}/json`)).json()).find((t) => t.type === 'page'); } catch {}
}
const ws = new WebSocket(alvo.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pendentes = new Map();
const erros = [];
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pendentes.has(d.id)) { pendentes.get(d.id)(d); pendentes.delete(d.id); return; }
  if (d.method === 'Runtime.consoleAPICalled') {
    const txt = d.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
    if (d.params.type === 'error' || d.params.type === 'warning') erros.push(`[${d.params.type}] ${txt}`);
    else if (roteiro.verConsole) console.log('[console]', txt);
  }
  if (d.method === 'Runtime.exceptionThrown') erros.push('[exceção] ' + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text));
  if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') erros.push('[log] ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
});
const cmd = (method, params = {}) => new Promise((r) => { const n = ++id; pendentes.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
await cmd('Runtime.enable'); await cmd('Log.enable'); await cmd('Page.enable');
await cmd('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: roteiro.escala || 1, mobile: false });
const avaliar = async (expr) => {
  const r = await cmd('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const MODS = { Control: 2, Shift: 8, Alt: 1 };
const CODIGOS = { Enter: 13, Tab: 9, Escape: 27, Backspace: 8, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, F2: 113, F11: 122, Delete: 46, PageDown: 34, PageUp: 33 };
async function tecla(comb) {
  const partes = comb.split('+');
  const k = partes.pop();
  const mod = partes.reduce((s, p) => s | (MODS[p] || 0), 0);
  const tecla = k.length === 1 ? k : k;
  const code = CODIGOS[k] || k.toUpperCase().charCodeAt(0);
  const texto = k.length === 1 && !(mod & 3) ? k : undefined;
  await cmd('Input.dispatchKeyEvent', { type: texto ? 'keyDown' : 'rawKeyDown', modifiers: mod, key: tecla, windowsVirtualKeyCode: code, code: k.length === 1 ? 'Key' + k.toUpperCase() : k, text: texto });
  await cmd('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: mod, key: tecla, windowsVirtualKeyCode: code });
}
async function clicar(x, y, { botao = 'left', vezes = 1, mod = 0 } = {}) {
  await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, modifiers: mod });
  for (let c = 1; c <= vezes; c++) {
    await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: botao, clickCount: c, modifiers: mod });
    await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: botao, clickCount: c, modifiers: mod });
  }
}
async function centro(sel) {
  const r = await avaliar(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2];`);
  if (!r) throw new Error('não achei ' + sel);
  return r;
}

let codigo = 0;
try {
  await cmd('Page.navigate', { url: roteiro.url });
  for (const p of roteiro.passos) {
    if (p.esperar) await dormir(p.esperar);
    else if (p.esperarJs) {
      const t0 = Date.now();
      while (!(await avaliar(`return !!(${p.esperarJs})`))) { if (Date.now() - t0 > (p.max || 15000)) throw new Error('tempo esgotado esperando: ' + p.esperarJs); await dormir(150); }
    } else if (p.js) { const v = await avaliar(p.js); if (v !== undefined) console.log((p.rotulo || 'js') + ':', typeof v === 'string' ? v : JSON.stringify(v)); }
    else if (p.tecla) await tecla(p.tecla);
    else if (p.digitar) await cmd('Input.insertText', { text: p.digitar });
    else if (p.digitarTeclas) { for (const ch of p.digitarTeclas) { await tecla(ch); await dormir(25); } }
    else if (p.clique) await clicar(p.clique[0], p.clique[1], { vezes: p.vezes || 1, mod: p.ctrl ? 2 : 0 });
    else if (p.cliqueEm) { const [x, y] = await centro(p.cliqueEm); await clicar(x + (p.dx || 0), y + (p.dy || 0), { vezes: p.vezes || 1, botao: p.direito ? 'right' : 'left', mod: p.ctrl ? 2 : 0 }); }
    else if (p.arrastar || p.arrastarEm) {   // arrastar: [[x, y], ...]; arrastarEm: seletor + pontos em frações do elemento
      let pts = p.arrastar;
      if (p.arrastarEm) {
        const r = await avaliar(`const e = document.querySelector(${JSON.stringify(p.arrastarEm)}); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height];`);
        if (!r) throw new Error('não achei ' + p.arrastarEm);
        pts = p.pontos.map(([fx, fy]) => [r[0] + fx * r[2], r[1] + fy * r[3]]);
      }
      await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0][0], y: pts[0][1] });
      await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0][0], y: pts[0][1], button: 'left', buttons: 1, clickCount: 1 });
      for (const [x, y] of pts.slice(1)) { await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 }); await dormir(16); }
      const [x, y] = pts[pts.length - 1];
      await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
    }
    else if (p.mover) { const [x, y] = p.mover.length ? p.mover : await centro(p.moverEm); await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); }
    else if (p.moverEm) { let c; try { c = await centro(p.moverEm); } catch (e) { if (p.opcional) continue; throw e; } const [x, y] = c; await cmd('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + (p.dx || 0), y: y + (p.dy || 0) }); }
    else if (p.print) { const r = await cmd('Page.captureScreenshot', { format: 'png' }); writeFileSync(p.print, Buffer.from(r.result.data, 'base64')); console.log('print:', p.print); }
  }
} catch (e) { console.log('FALHOU:', e.message); codigo = 1; }
const filtrados = erros.filter((e) => !(roteiro.ignorarErros || []).some((x) => e.includes(x)));
console.log(filtrados.length ? 'ERROS NO CONSOLE:\n' + filtrados.join('\n') : 'console sem erros');
ws.close();
// o perfil do Chrome (dezenas de MB) sai junto: antes ficava em /tmp a cada roteiro
await new Promise((ok) => { chrome.once('exit', ok); chrome.kill(); setTimeout(ok, 3000); });
try { rmSync(perfil, { recursive: true, force: true }); } catch { /* fica para o sistema limpar */ }
process.exit(codigo || (filtrados.length ? 2 : 0));
