// Talep analizini bellek ve süre sınırlı bir iş parçacığında çalıştırır.
import { Worker } from 'node:worker_threads';

export const IZOLE = { sureMs: 25000, bellekMb: 640 };

// İş parçacığı kodu ayrı dosya değil (Vercel paketine dahil edilmeme riski olmasın); analiz.js zaten pakette.
const ISCI = `
const { parentPort, workerData } = require('node:worker_threads');
const { buf, ext, text, taban, ogrenilen, mod } = workerData;
import(mod).then(async ({ talepAnaliz }) => {
  const a = await talepAnaliz(text ? { text } : { buf: Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength), ext }, taban, { ogrenilen });
  parentPort.postMessage({ ok: true, a });
}).catch(e => parentPort.postMessage({ ok: false, hata: String((e && e.message) || e).slice(0, 300) }));
`;

export function izoleAnaliz(girdi, taban, ogrenilen, { sureMs = IZOLE.sureMs, bellekMb = IZOLE.bellekMb } = {}) {
  return new Promise((ok, no) => {
    let bitti = false;
    const w = new Worker(ISCI, {
      eval: true,
      workerData: { ...girdi, taban, ogrenilen, mod: new URL('./analiz.js', import.meta.url).href },
      resourceLimits: { maxOldGenerationSizeMb: bellekMb, maxYoungGenerationSizeMb: 48, stackSizeMb: 4 },
    });
    const son = (f, v) => { if (bitti) return; bitti = true; clearTimeout(t); w.terminate().catch(() => {}); f(v); };
    const t = setTimeout(() => son(no, Object.assign(new Error('zaman aşımı'), { kod: 'sure' })), sureMs);
    w.once('message', m => m.ok ? son(ok, m.a) : son(no, Object.assign(new Error(m.hata), { kod: 'hata' })));
    w.once('error', e => son(no, Object.assign(new Error(/heap|memory|ERR_WORKER_OUT_OF_MEMORY/i.test(`${e?.code} ${e?.message}`) ? 'bellek sınırı' : String(e?.message || e)), { kod: /heap|memory|OUT_OF_MEMORY/i.test(`${e?.code} ${e?.message}`) ? 'bellek' : 'hata' })));
    w.once('exit', c => son(no, Object.assign(new Error(`analiz sonlandı (${c})`), { kod: 'cikis' })));
  });
}
