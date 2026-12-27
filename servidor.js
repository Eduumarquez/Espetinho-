// Servidor do espetinho na rede da loja. Sem dependências: node servidor.js
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const L = require('./logica.js');
const PASTA = process.env.DADOS || path.join(__dirname, 'dados');
const PORTA = Number(process.env.PORTA || 4321);
const ARQ = path.join(PASTA, 'registros.jsonl'), CFG = path.join(PASTA, 'config.json');
const PAGINAS = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/logica.js': ['logica.js', 'text/javascript'], '/estilo.css': ['estilo.css', 'text/css'], '/qr.js': ['qr.js', 'text/javascript'], '/nuvem.js': ['nuvem.js', 'text/javascript'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'], '/icone-192.png': ['icone-192.png', 'image/png'], '/icone-512.png': ['icone-512.png', 'image/png'], '/logo.webp': ['logo.webp', 'image/webp'] };
fs.readdirSync(path.join(__dirname, 'fontes')).filter((f) => f.endsWith('.woff2')).forEach((f) => { PAGINAS['/fontes/' + f] = ['fontes/' + f, 'font/woff2']; });

fs.mkdirSync(PASTA, { recursive: true });
if (!fs.existsSync(CFG)) {
  const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const chave = Array.from({ length: 8 }, () => letras[crypto.randomInt(letras.length)]).join('');
  fs.writeFileSync(CFG, JSON.stringify({ loja: crypto.randomUUID(), chave }), { mode: 0o600 });
}
const { loja, chave } = JSON.parse(fs.readFileSync(CFG, 'utf8'));
const ops = [];
if (fs.existsSync(ARQ)) {
  const texto = fs.readFileSync(ARQ, 'utf8'), linhas = texto.split('\n');
  const resto = linhas.pop(); // queda de energia no meio da gravação: a última linha fica sem fim
  linhas.filter(Boolean).forEach((l) => ops.push(JSON.parse(l)));
  if (resto) fs.truncateSync(ARQ, Buffer.byteLength(texto) - Buffer.byteLength(resto));
}
const vistos = new Set(ops.map((o) => o.id));
const enderecos = () => Object.values(os.networkInterfaces()).flat().filter((i) => i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${PORTA}/#${chave}`);

// Muda sempre que o sistema é atualizado. Os aparelhos abertos percebem e recarregam sozinhos.
const versao = () => crypto.createHash('sha256').update(['index.html', 'app.js', 'nuvem.js', 'logica.js', 'estilo.css'].map((f) => fs.statSync(path.join(__dirname, f)).mtimeMs).join()).digest('hex').slice(0, 12);

const servidor = http.createServer((req, res) => {
  const enviar = (codigo, corpo, tipo = 'application/json') => { res.writeHead(codigo, { 'Content-Type': /^(font|image)/.test(tipo) ? tipo : tipo + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(corpo); };
  const pagina = PAGINAS[req.url.split('?')[0]];
  if (req.method === 'GET' && pagina) {
    const corpo = fs.readFileSync(path.join(__dirname, pagina[0]));
    return enviar(200, pagina[0] === 'index.html' ? corpo.toString('utf8').replace('__VERSAO__', versao()) : corpo, pagina[1]);
  }
  if (req.method !== 'POST' || req.url !== '/sync') return enviar(404, '{}');
  if (req.headers['x-chave'] !== chave) return enviar(403, '{"erro":"chave"}');
  let partes = [], tamanho = 0;
  req.on('data', (d) => { tamanho += d.length; if (tamanho > 2e7) req.destroy(); else partes.push(d); });
  req.on('end', () => {
    try {
      const p = JSON.parse(Buffer.concat(partes).toString('utf8'));
      const novas = [];
      for (const o of p.ops || []) {
        if (!o || typeof o.id !== 'string' || !Object.hasOwn(L.OPS, o.tipo) || vistos.has(o.id) || novas.some((n) => n.id === o.id)) continue;
        novas.push({ id: o.id, tipo: o.tipo, a: o.a, em: o.em, rotulo: o.rotulo });
      }
      if (novas.length) {
        const fd = fs.openSync(ARQ, 'a'); // só confirma depois de gravado no disco
        try { fs.writeSync(fd, novas.map((o) => JSON.stringify(o) + '\n').join('')); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
        novas.forEach((o) => { vistos.add(o.id); ops.push(o); });
      }
      const desde = p.loja === loja && Number.isInteger(p.desde) && p.desde >= 0 && p.desde <= ops.length ? p.desde : 0;
      enviar(200, JSON.stringify({ loja, versao: versao(), desde, ops: ops.slice(desde), enderecos: enderecos() }));
    } catch (erro) { console.error(erro.message); enviar(400, '{"erro":"pedido"}'); }
  });
});
servidor.listen(PORTA, () => {
  console.log('Espetinho ligado. Neste computador: http://localhost:' + PORTA + '/#' + chave);
  enderecos().forEach((u) => console.log('Nos celulares, no mesmo Wi-Fi: ' + u));
});
