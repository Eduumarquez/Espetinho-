// Monta a pasta publico/ para a Vercel, só com o que vai para a internet.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
// Endereço e chave publicável: feitos para aparecer no navegador. Quem protege os dados são as regras do banco.
const NUVEM = 'https://gsigilzmfktubdmxhwtp.supabase.co|sb_publishable_Ae_I44IRV6SqvDMep4yKFA_Zw_csGfY';
const ARQUIVOS = ['index.html', 'app.js', 'nuvem.js', 'logica.js', 'estilo.css', 'qr.js', 'sw.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png', 'logo.webp'];
const fontes = fs.readdirSync(path.join(__dirname, 'fontes')).map((f) => 'fontes/' + f);
const soma = crypto.createHash('sha256');
[...ARQUIVOS, ...fontes].forEach((f) => soma.update(fs.readFileSync(path.join(__dirname, f))));
const versao = soma.digest('hex').slice(0, 12), saida = path.join(__dirname, 'publico');
fs.rmSync(saida, { recursive: true, force: true });
fs.mkdirSync(path.join(saida, 'fontes'), { recursive: true });
[...ARQUIVOS, ...fontes].forEach((f) => fs.copyFileSync(path.join(__dirname, f), path.join(saida, f)));
['index.html', 'sw.js'].forEach((f) => { const p = path.join(saida, f); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('__VERSAO__', versao).replace('name="nuvem" content=""', `name="nuvem" content="${NUVEM}"`)); });
fs.writeFileSync(path.join(saida, 'versao.txt'), versao);
console.log('publico/ pronto, versao ' + versao);
