// Telas. As regras ficam em logica.js.
const CHAVE = 'espetinho-v1';
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const rs = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (t) => { t = String(t).trim(); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); return t === '' ? NaN : Number(t); };
const cent = (t) => Math.round(num(t) * 100);
const dec = (c) => (c / 100).toFixed(2).replace('.', ',');

let estado, aba = 'vender', atual = null, bloqueado = false;

// Aberto pelo servidor: vários aparelhos. Aberto direto do arquivo: só este aparelho.
const EM_REDE = location.protocol.startsWith('http') && !Demo.ligada;
const chaveRede = () => (Nuvem ? 'espetinho-nuvem-' + Nuvem.sessao().usuario : 'espetinho-rede-v1');
let acessoNuvem = 'ok'; // na internet: 'entrar', 'semloja' ou 'ok'
const NOME = $('meta[name=marca]').content; // nome da casa enquanto ninguém mudar em Minha espetaria
const VERSAO = $('meta[name=versao]').content;
let base, desde = 0, loja = null, pend = [], acesso = '', conectado = null, enderecos = [], sincronizando = false, jaSincronizou = false;

// Cada aparelho pode ter uma função: tudo, só comandas ou só churrasqueira.
const FUNCOES = {
  tudo: ['Tudo', 'Pedidos, churrasqueira, fiado e gestão. Para o dono ou quem trabalha sozinho.'],
  comanda: ['Comanda', 'Abre pedidos e recebe. Avisa quando o espeto fica pronto.'],
  brasa: ['Churrasqueira', 'Só a fila do que assar. Toca um som quando chega pedido.'],
};
let funcao = 'tudo';
try { funcao = localStorage.getItem('espetinho-funcao') || 'tudo'; } catch { /* sem armazenamento: usa tudo */ }
if (!FUNCOES[funcao]) funcao = 'tudo';
function usarFuncao(f) { funcao = f; try { localStorage.setItem('espetinho-funcao', f); } catch { /* vale até fechar a página */ } }

// Som: o navegador só deixa tocar depois de um toque na tela.
let som = null;
const somLigado = () => !!som && som.state === 'running';
async function ligarSom() {
  try { som ||= new (window.AudioContext || window.webkitAudioContext)(); if (som.state !== 'running') await som.resume(); } catch { /* aparelho sem som */ }
}
function tocar(notas) {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!somLigado()) return;
  notas.forEach((hz, n) => {
    const o = som.createOscillator(), g = som.createGain(), t = som.currentTime + n * 0.22;
    o.type = 'square'; o.frequency.value = hz; g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(som.destination); o.start(t); o.stop(t + 0.2);
  });
}

const copiar = (x) => JSON.parse(JSON.stringify(x));
const novoId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const refazer = () => { estado = pend.reduce((e, op) => L.repetir(e, op), base); };
const gravar = (b = base, p = pend) => localStorage.setItem(EM_REDE ? chaveRede() : CHAVE, JSON.stringify(EM_REDE ? { regras: L.REGRAS, base: b, desde, loja, pend: p } : b));

// Só na demonstração: três semanas inventadas para mostrar o fechamento e a sugestão de produção.
function comHistorico(e) {
  const forca = [0.7, 0, 0.5, 0.6, 0.8, 1.4, 1.5], venda = [38, 30, 22, 34, 15, 9];
  for (let n = 21; n >= 1; n--) {
    const em = new Date(); em.setDate(em.getDate() - n); em.setHours(23, 0, 0, 0);
    const f = forca[em.getDay()]; if (!f) continue;
    const itens = {}; let vendido = 0, custo = 0;
    e.produtos.forEach((p, k) => { const q = Math.round(venda[k] * f * (0.9 + ((n * 7 + k * 3) % 5) / 20)); itens[p.id] = q; vendido += q * p.preco; custo += q * p.custo; });
    e.dias.push({ data: em.toLocaleDateString('pt-BR'), em: +em, vendas: Math.round(vendido / 3500), vendido, custo, perdas: 0, taxas: 0, sobra: vendido - custo, porForma: { Pix: vendido }, fiadoRecebido: 0, dinheiro: 0, itens });
  }
  return e;
}

// Só na demonstração: uma noite no meio do movimento, para quem abre já ver o sistema em uso.
function noiteEmAndamento(e) {
  const agora = Date.now(), M = 60000; let n = 0;
  const op = (tipo, a, min) => L.executar(e, { id: 'demo' + ++n, tipo, a, em: agora - min * M }, true);
  const mesa = (nome, itens, min) => { const id = 9000 + ++n; op('abrir', { nome, novoId: id }, min); itens.forEach(([p, q]) => { for (let k = 0; k < q; k++) op('adicionar', { comanda: id, produto: e.produtos[p].id }, min); }); return id; };
  op('loja', { nome: NOME, mesas: 12 }, 90); op('taxas', { Pix: 0, 'Débito': 150, 'Crédito': 350 }, 90);
  const paga = mesa('Mesa 1', [[0, 3], [1, 2], [3, 2]], 70); op('pronto', { comanda: paga }, 60); op('pagar', { comanda: paga, forma: 'Crédito', recebido: 0, total: 5000 }, 30);
  const quatro = mesa('Mesa 4', [[0, 3], [1, 1], [3, 2]], 40); op('pronto', { comanda: quatro }, 28);
  const sete = mesa('Mesa 7', [[0, 2], [2, 2], [5, 1]], 17); op('recado', { comanda: sete, texto: 'Bem passado' }, 17);
  mesa('Mesa 2', [[1, 3], [4, 1]], 4);
  e.fiados.push({ nome: 'João', fone: '', lancamentos: [{ em: agora - 9 * 86400000, valor: 4200, oque: 'Mesa 6' }] });
  return e;
}

function carregar() {
  if (EM_REDE) {
    const [h, f] = location.hash.slice(1).trim().toUpperCase().split('-');
    if (f && FUNCOES[f.toLowerCase()]) { usarFuncao(f.toLowerCase()); if (!Nuvem) history.replaceState(null, '', '#' + h); } // o QR code já traz a função
    if (Nuvem) {
      if (location.hash) history.replaceState(null, '', location.pathname);
      if (!Nuvem.sessao()) { acessoNuvem = 'entrar'; base = L.exemplo(); estado = copiar(base); return; }
    } else try { if (h) localStorage.setItem('espetinho-acesso', h); acesso = h || localStorage.getItem('espetinho-acesso') || ''; } catch { acesso = h; }
  }
  try {
    const salvo = localStorage.getItem(EM_REDE ? chaveRede() : CHAVE);
    if (!salvo) base = Demo.ligada ? noiteEmAndamento(comHistorico(L.exemplo())) : L.exemplo();
    else if (EM_REDE) { const s = JSON.parse(salvo); base = L.validar(s.base); desde = s.desde; pend = s.pend; loja = s.regras === L.REGRAS ? s.loja : null; } // regras novas: refaz tudo a partir do servidor
    else base = L.validar(JSON.parse(salvo));
    refazer();
  } catch (erro) {
    bloqueado = true; // não sobrescreve dados que não conseguimos ler
    base = L.vazio(); pend = []; estado = copiar(base);
    avisar('Não consegui ler os dados salvos. Nada será gravado até você restaurar uma cópia ou começar do zero.');
  }
}

function avisar(msg, desfazer) {
  const a = $('#aviso'); a.textContent = msg; a.hidden = false; avisar.desfazer = desfazer;
  if (desfazer) a.insertAdjacentHTML('beforeend', '<button data-desfazer>Desfazer</button>');
  clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), desfazer ? 7000 : 4500);
}

// Faz uma ação. Se der erro, nada muda. Em rede, ela fica guardada até o servidor confirmar.
function agir(tipo, a = {}, rotulo = '', antesDeDesenhar) {
  if (bloqueado) return avisar('Os dados salvos estão com problema. Vá em Gestão, Cópia dos dados, e restaure uma cópia.');
  try {
    const op = { id: novoId() + '-' + Math.random().toString(36).slice(2, 10), tipo, a, em: Date.now(), rotulo };
    const teste = L.copiaLeve(estado), r = L.executar(teste, op, false);
    if (EM_REDE) { gravar(base, [...pend, op]); pend.push(op); refazer(); }
    else { gravar(teste); base = teste; estado = teste; }
    if (antesDeDesenhar) antesDeDesenhar();
    desenhar(); sincronizar();
    return r === undefined ? true : r;
  } catch (erro) {
    avisar(erro.name === 'QuotaExceededError' ? 'Sem espaço no aparelho. Nada foi salvo.' : erro.message);
  }
}

let faltaBaixar = false, versaoVista = VERSAO, versaoEm = 0;
// Na internet, olha de minuto em minuto se saiu versão nova.
async function versaoPublicada() {
  if (Date.now() - versaoEm > 60000) {
    versaoEm = Date.now();
    try { const r = await fetch('/versao.txt', { cache: 'no-store', signal: AbortSignal.timeout(5000) }), t = (await r.text()).trim(); if (r.ok && /^[0-9a-f]{12}$/.test(t)) versaoVista = t; } catch { /* tenta no próximo minuto */ }
  }
  return versaoVista;
}
// No máximo uma vez por minuto, para nunca ficar recarregando sem parar.
function recarregar() {
  let ultima = 0; try { ultima = +sessionStorage.getItem('espetinho-recarga') || 0; sessionStorage.setItem('espetinho-recarga', Date.now()); } catch { return; }
  if (Date.now() - ultima > 60000) location.reload(); else sessionStorage.setItem('espetinho-recarga', ultima);
}
function mudarConta(nova) {
  if (acessoNuvem === nova) return;
  acessoNuvem = nova; folha = null; desenhar();
}

async function sincronizar() {
  if (!EM_REDE || bloqueado || sincronizando || acessoNuvem === 'entrar') return;
  sincronizando = true;
  const enviados = pend.length;
  try {
    let d;
    if (Nuvem) {
      const quem = Nuvem.sessao().usuario, r = await Nuvem.sincronizar({ loja, desde, ops: pend });
      if (!Nuvem.sessao() || Nuvem.sessao().usuario !== quem || r.situacao !== 'ok') { if (r.situacao !== 'ok') mudarConta(r.situacao); return; }
      d = { ...r.d, versao: await versaoPublicada(), enderecos: [location.origin + '/#'] };
      mudarConta('ok');
    } else {
    const r = await fetch('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chave': acesso }, body: JSON.stringify({ loja, desde, ops: pend }), signal: AbortSignal.timeout(8000) });
    if (r.status === 403) { mostrarConexao('chave'); return; }
    if (!r.ok) throw new Error('servidor');
    d = await r.json();
    }
    const feitas = new Set(d.ops.map((o) => o.id));
    enderecos = d.enderecos;
    if (d.versao !== VERSAO) { // o sistema foi atualizado: recarrega assim que a pessoa não estiver no meio de algo
      if (!folha && !(document.activeElement && document.activeElement.matches('input, select'))) recarregar();
      return;
    }
    if (d.ops.length || d.loja !== loja || d.desde !== desde) {
      const antes = estado.conflitos.length, meus = new Set(pend.map((o) => o.id)), filaAntes = estado.fila;
      const novidades = d.loja === loja && d.desde === desde && jaSincronizou ? d.ops.filter((o) => !meus.has(o.id)) : []; // ao abrir a página, nada é novidade
      let b = d.loja === loja && d.desde === desde ? base : L.exemplo(); // outro servidor: refaz desde o início
      d.ops.forEach((op) => { b = L.repetir(b, op); });
      base = b; loja = d.loja; desde = d.desde + d.ops.length;
      pend = pend.filter((o) => !feitas.has(o.id));
      refazer(); gravar(); redesenhar(); contarNovidades(novidades, filaAntes);
      if (estado.conflitos.length > antes) avisar('Uma ação não pôde ser feita porque outro aparelho mudou antes. Veja em Gestão, Fechar o dia.');
    }
    faltaBaixar = d.total > desde;
    if (!faltaBaixar) jaSincronizou = true;
    mostrarConexao(true);
  } catch (erro) { mostrarConexao(false); }
  finally { sincronizando = false; }
  if (conectado === true && acessoNuvem === 'ok' && ((pend.length && enviados !== pend.length) || faltaBaixar)) sincronizar();
}

// Pedido novo avisa a churrasqueira; espeto pronto avisa quem está com a comanda.
function contarNovidades(ops, filaAntes) {
  const nomes = (lista) => [...new Set(lista.filter(Boolean))].join(', ');
  if (funcao === 'brasa') {
    const n = nomes(ops.filter((o) => o.tipo === 'adicionar').map((o) => (estado.fila.find((f) => f.comandaId === o.a.comanda && f.produtoId === o.a.produto) || {}).comanda));
    const r = ops.filter((o) => o.tipo === 'recado' && estado.recados[o.a.comanda]).at(-1);
    if (r) avisar('Recado de ' + (estado.fila.find((f) => f.comandaId === r.a.comanda) || {}).comanda + ': ' + estado.recados[r.a.comanda]);
    else if (n) avisar('Pedido novo: ' + n + '.');
    if (n || r) tocar([660, 880, 660, 880]);
  } else {
    const n = nomes(ops.filter((o) => o.tipo === 'pronto').map((o) => (filaAntes.find((f) => f.comandaId === o.a.comanda) || {}).comanda));
    if (n) { avisar('Pronto para entregar: ' + n + '.'); tocar([880, 1175]); }
  }
}

function mostrarConexao(c) {
  if (acessoNuvem !== 'ok') return;
  const mudou = conectado !== c; conectado = c;
  const s = $('#conexao'); s.hidden = c === true; // só aparece quando há problema
  if (mudou && (aba === 'gestao' || aba === 'conectar')) redesenhar();
  s.textContent = c === 'chave' ? 'Código de acesso inválido. Abra pelo link do computador.' : 'Sem conexão. ' + (pend.length ? pend.length + (pend.length > 1 ? ' ações guardadas' : ' ação guardada') + ' neste aparelho.' : 'Pode continuar vendendo.');
}

// Redesenha por causa de outro aparelho sem apagar o que a pessoa está digitando.
// Com o dedo na tela, espera soltar: trocar o botão no meio do toque faria o toque se perder.
let tocando = false, adiado = false;
addEventListener('pointerdown', () => { tocando = true; }, true);
['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, () => { tocando = false; setTimeout(() => { if (adiado && !tocando) { adiado = false; redesenhar(); } }, 60); }, true));
// Só mexe na página quando o conteúdo mudou de verdade.
const ultimoHtml = {};
function trocar(seletor, html) {
  const el = $(seletor);
  if (ultimoHtml[seletor] === html && el.firstChild) return;
  ultimoHtml[seletor] = html; el.innerHTML = html;
}
function redesenhar() {
  if (tocando) { adiado = true; return; }
  const chaveDe = (el) => (el.form && el.name ? el.form.dataset.form + '/' + el.name + (el.type === 'radio' ? '/' + el.value : '') : null);
  const campos = () => [...document.querySelectorAll('form [name]')];
  const mexeu = (el) => (el.type === 'radio' ? el.checked && !el.defaultChecked : el.tagName === 'SELECT' ? el.dataset.mexido : el.value !== el.defaultValue);
  const mexidos = campos().filter(mexeu).map((el) => [chaveDe(el), el.value]);
  const ativo = document.activeElement, foco = ativo && chaveDe(ativo), pos = foco && ativo.type === 'text' ? ativo.selectionStart : null, y = scrollY, yf = $('#folha').scrollTop;
  desenhar();
  campos().forEach((el) => {
    const m = mexidos.find(([k]) => k === chaveDe(el));
    if (m) { if (el.type === 'radio') el.checked = true; else { el.value = m[1]; el.dataset.mexido = '1'; } }
    if (foco && chaveDe(el) === foco) { el.focus({ preventScroll: true }); if (pos != null) el.setSelectionRange(pos, pos); }
  });
  ajustarPagamento();
  scrollTo(0, y); $('#folha').scrollTop = yf;
}

const campo = (rotulo, nome, valor = '', modo = 'decimal', dica = '') =>
  `<label>${rotulo}<input name="${nome}" value="${esc(valor)}" inputmode="${modo}" placeholder="${esc(dica)}" autocomplete="off"></label>`;
const opcoes = (lista, sel) => lista.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
const linha = (a, b, classe = '') => `<div class="linha ${classe}"><span>${a}</span><b>${b}</b></div>`;
const hora = (em) => new Date(em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const naBrasa = (c) => estado.fila.filter((f) => f.comandaId === c.id).reduce((s, f) => s + f.qtd, 0);
const logo = () => `<img src="${esc(estado.loja.logo || 'logo.webp')}" alt="">`;
const marca = () => `<div class="marca">${logo()}<span class="placa">${esc(estado.loja.nome || NOME)}</span></div>`;
const esperando = (c) => { const d = estado.fila.filter((f) => f.comandaId === c.id).map((f) => f.desde); return d.length ? Math.floor((Date.now() - Math.min(...d)) / 60000) : 0; };
const vaiNaBrasa = (id) => (estado.produtos.find((p) => p.id === id) || {}).categoria !== 'Bebidas';
const foiFiado = (v) => (v.pagos || []).some((p) => p.forma === 'Fiado');
const resumoItens = (c) => c.itens.map((i) => i.qtd + 'x ' + esc(i.nome)).join(', ');
const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
const acabando = () => estado.produtos.filter((p) => p.estoque <= p.minimo);
const telaConta = {
  entrar: () => `<div class="entrada"><img src="logo.webp" alt="" width="640" height="640"><h1>${esc(NOME)}</h1>
    <form data-form="entrar"><label>E-mail<input name="email" type="email" autocomplete="username" autocapitalize="none" required></label>
      <label>Senha<input name="senha" type="password" autocomplete="current-password" minlength="8" required></label>
      <button class="principal grande" value="entrar">Entrar</button><button class="grande" value="criar">Criar conta</button></form>
    <button class="simples" data-demo="ligar">Ver demonstração sem conta</button></div>`,
  semloja: () => `<div class="entrada"><img src="logo.webp" alt="" width="640" height="640"><h1 class="aberto">Conta criada</h1>
    <p>Falta liberar ${esc(Nuvem.sessao().email)} para a sua espetaria. Assim que liberarem, esta tela abre sozinha.</p><button class="grande" data-sair>Sair</button></div>`,
};
const seta = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>';
const voltarGestao = (titulo) => `<div class="topo"><button class="volta" data-aba="gestao" aria-label="Voltar para Gestão">${seta}</button><h1>${titulo}</h1></div>`;
const formas = (lista) => `<fieldset><legend>Como vai pagar</legend><div class="formas ${lista.length === 4 ? 'quatro' : ''}">${lista.map((f, n) => `<label><input type="radio" name="forma" value="${f}" ${n ? '' : 'checked'}><span>${f}</span></label>`).join('')}</div></fieldset>`;
const espeto = '<svg viewBox="0 0 11 36" aria-hidden="true"><path d="M5.5 0v36" stroke="#c4cecb" stroke-width="1.5"/><g fill="#ff7a4d"><rect x="1" y="4" width="9" height="7" rx="2"/><rect x="1" y="12.500" width="9" height="7" rx="2"/><rect x="1" y="21" width="9" height="7" rx="2"/></g></svg>';

const LARGO = matchMedia('(min-width: 900px)');
let semanaVista = null;
// Decidida ao abrir o pedido e fixa até sair dele: nada muda de lugar enquanto a pessoa toca nos produtos.
let rodadaAberta = null;
const ultimaRodada = (c) => (c && c.rodada && Object.keys(c.rodada.itens).length && Date.now() - c.rodada.em > L.RODADA ? { ...c.rodada.itens } : null);
const SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
let verPagas = false, conectarComo = 'comanda';
let folha = null; // o que está aberto na folha que sobe do rodapé
let parteAberta = false; // mostra os campos de dividir ou pagar parte
let divisao = { comanda: null, n: 1 };
const pessoas = () => (divisao.comanda === atual ? divisao.n : 1);

// Itens, divisão e pagamento. Na folha no celular, ao lado dos produtos no computador.
function conta(c) {
  const falta = L.falta(c), n = pessoas(), parte = parteAberta || n > 1;
  if (!c.itens.length) return '<p class="apoio">Toque nos produtos para começar. A conta aparece aqui.</p><button class="simples perigo" data-cancelar>Cancelar pedido</button>';
  return `<form data-form="pagar"><div class="itens">${c.itens.map((i, k) => `<div><span>${esc(i.nome)}<br><small>${rs(i.preco)} cada</small></span>
      <span class="passo"><button type="button" data-tirar="${k}" aria-label="Tirar um ${esc(i.nome)}">−</button><b>${i.qtd}</b><button type="button" data-add="${i.produtoId}" aria-label="Mais um ${esc(i.nome)}">+</button></span><b>${rs(i.preco * i.qtd)}</b></div>`).join('')}</div>
    ${(c.pagos || []).map((p) => linha('Já pago em ' + esc(p.forma), '− ' + rs(p.valor))).join('')}
    <div class="total"><span>${L.pago(c) ? 'Falta' : 'Total'}</span><span>${rs(falta)}</span></div>
    ${formas([...L.FORMAS, 'Fiado'])}
    <div data-so="Dinheiro">${campo('Dinheiro entregue (R$)', 'recebido', '', 'decimal', 'Valor certo')}
      <div class="rapidos">${[20, 50, 100, 200].map((x) => `<button type="button" data-nota="${x}">R$ ${x}</button>`).join('')}</div>
      <div class="troco" data-troco hidden></div></div>
    <div data-so="Fiado">${campo('Nome de quem vai ficar devendo', 'cliente', '', 'text')}
      ${estado.fiados.length ? `<div class="rapidos">${estado.fiados.map((f) => `<button type="button" data-cliente="${esc(f.nome)}">${esc(f.nome)}</button>`).join('')}</div>` : ''}
      ${campo('WhatsApp com DDD (opcional)', 'fone', '', 'tel')}</div>
    ${parte ? '' : '<button type="button" class="simples" data-parte>Dividir a conta ou pagar só uma parte</button>'}
    <div class="parte" ${parte ? '' : 'hidden'}><div class="linha"><b>Dividir entre</b><span class="passo"><button type="button" data-pessoas="${n - 1}" ${n < 2 ? 'disabled' : ''} aria-label="Menos uma pessoa">−</button><b>${n}</b><button type="button" data-pessoas="${n + 1}" aria-label="Mais uma pessoa">+</button></span></div>
      ${campo(n > 1 ? 'Parte desta pessoa (R$)' : 'Valor a pagar agora (R$)', 'valor', dec(Math.ceil(falta / n)))}</div>
    <button type="button" class="simples" data-papel="conta">Imprimir a conta</button>
    ${L.pago(c) ? '' : '<button type="button" class="simples perigo" data-cancelar>Cancelar pedido</button>'}
    <div class="rodape">${LARGO.matches ? '<button type="button" class="grande" data-depois>Pagar depois</button>' : ''}<button class="principal grande" data-receber>Receber</button></div>
  </form>`;
}

// Compara com o último dia igual da semana, que é a comparação justa para quem vende mais na sexta.
function comparar(r) {
  const hoje = L.semanaDoDia({ em: Date.now() }), antes = estado.dias.filter((d) => L.semanaDoDia(d) === hoje).at(-1);
  if (!antes) return '';
  const dif = r.vendido - antes.vendido, dia = SEMANA[hoje].toLowerCase(), qual = hoje === 0 || hoje === 6 ? 'No último ' + dia : 'Na última ' + dia;
  return `<p class="comparar">${qual} vendeu ${rs(antes.vendido)}. ${dif >= 0 ? 'Hoje já passou em ' + rs(dif) + '.' : 'Faltam ' + rs(-dif) + ' para alcançar.'}</p>`;
}

const telas = {
  vender() {
    const c = comandaAtual();
    if (!c) {
      const aberto = estado.comandas.reduce((t, x) => t + L.falta(x), 0), pagas = estado.vendas.map((v, k) => ({ v, k })).reverse();
      const vazio = (t, p) => `<div class="vazio"><h2>${t}</h2><p>${p}</p></div>`;
      const situacao = (x) => { const q = naBrasa(x), min = esperando(x); return q ? (min >= 15 ? `<span class="demora">Esperando há ${min} min</span>` : q + ' na brasa') : x.itens.some((i) => vaiNaBrasa(i.produtoId)) ? 'Tudo pronto' : ''; };
      return `${marca()}<div class="topo"><h1>Pedidos</h1><div class="acao"><button class="principal grande" data-folha="abrir">Novo pedido</button></div></div>
        <div class="troca" role="group" aria-label="Quais pedidos mostrar"><button data-ver="pagar" aria-pressed="${!verPagas}">A pagar (${estado.comandas.length})</button><button data-ver="pagas" aria-pressed="${verPagas}">Encerrados (${pagas.length})</button></div>
        ${verPagas ? (pagas.length ? `<div class="lista">${pagas.map(({ v, k }) => `<button data-folha="venda" data-id="${k + 1}"><span class="linha"><span><b>${esc(v.nome)}</b><small>${[(foiFiado(v) ? 'No fiado' : 'Pago') + (v.em ? ' às ' + hora(v.em) : ''), v.id && naBrasa(v) ? naBrasa(v) + ' ainda na brasa' : ''].filter(Boolean).join(', ')}</small></span><span class="valor">${rs(v.total)}</span></span></button>`).join('')}</div>` : vazio('Nenhum pedido encerrado hoje', 'Os pedidos aparecem aqui depois que você recebe ou anota no fiado.'))
          : estado.comandas.length ? `<p class="linha"><span>Total para receber</span><b class="placa" style="font-size:24px">${rs(aberto)}</b></p><div class="mesas">${estado.comandas.map((x) => `<button class="mesa" data-abrir="${x.id}"><span class="linha cheia"><span class="placa">${esc(x.nome)}</span><small>${x.em ? hora(x.em) : ''}</small></span>
            <span class="resumo">${resumoItens(x) || 'Sem itens ainda'}</span><span class="linha cheia fim"><span class="valor">${rs(L.falta(x))}</span><small><b>${L.pago(x) ? 'Pagou parte' : situacao(x)}</b></small></span></button>`).join('')}</div>`
          : vazio('Nenhum pedido esperando pagamento', 'Abra um pedido. Ele fica guardado aqui até o cliente pagar.')}`;
    }
    const cats = [...new Set(estado.produtos.map((p) => p.categoria))];
    return `<div class="topo"><button class="volta" data-voltar aria-label="Voltar para Pedidos">${seta}</button><h1>${esc(c.nome)}</h1></div>
      <div class="venda"><div>
      ${rodadaAberta ? `<button class="chamada" data-rodada><span><b>Mais uma rodada</b><small>${Object.entries(rodadaAberta).map(([id, q]) => q + 'x ' + esc(nomeProduto(+id))).join(', ')}</small></span><span class="valor">Repetir</span></button>` : ''}
      <div class="extras"><button data-folha="recado" ${naBrasa(c) ? '' : 'disabled'}>${estado.recados[c.id] ? 'Recado: ' + esc(estado.recados[c.id]) : 'Recado para a brasa'}</button><button data-folha="mover">Trocar de mesa</button></div>
      ${estado.produtos.length > 8 && cats.length > 1 ? `<div class="atalhos">${cats.map((cat, k) => `<button data-cat="${k}">${esc(cat)}</button>`).join('')}</div>` : ''}
      ${cats.map((cat, k) => `<h2 id="cat${k}" ${k ? '' : 'style="margin-top:0"'}>${esc(cat)}</h2><div class="grade">${estado.produtos.filter((p) => p.categoria === cat).map((p) => {
        const q = c.itens.reduce((s, i) => s + (i.produtoId === p.id ? i.qtd : 0), 0), k2 = c.itens.findLastIndex((i) => i.produtoId === p.id);
        return `<div class="produto ${q ? 'tem' : ''}"><button class="por" data-add="${p.id}" data-area ${p.estoque > 0 ? '' : 'disabled'}><span>${esc(p.nome)}</span><span class="valor">${rs(p.preco)}</span>${p.estoque > p.minimo ? '' : `<small class="baixo">${p.estoque > 0 ? (p.estoque === 1 ? 'Resta 1' : 'Restam ' + p.estoque) : 'Acabou'}</small>`}</button>
          <div class="tira">${q ? `<button data-tirar="${k2}" aria-label="Tirar um ${esc(p.nome)}">−</button><b aria-label="${q} no pedido">${q}</b>` : ''}<button data-add="${p.id}" ${p.estoque > 0 ? '' : 'disabled'} aria-label="Mais um ${esc(p.nome)}">+</button></div></div>`; }).join('')}</div>`).join('') || '<div class="vazio">Cadastre os produtos em Gestão, Preços e taxas.</div>'}</div>
        ${LARGO.matches ? `<aside class="conta"><h2 style="margin-top:0">Conta</h2>${conta(c)}</aside>` : ''}</div>`;
  },
  fiado() {
    const devem = estado.fiados.filter((f) => L.saldo(f) > 0).sort((a, b) => L.saldo(b) - L.saldo(a));
    const total = devem.reduce((s, f) => s + L.saldo(f), 0);
    return `<div class="estreita"><div class="topo"><h1>Fiado</h1>${total ? `<span class="placa" style="font-size:26px">${rs(total)}</span>` : ''}</div>
      ${devem.length ? `<div class="lista">${devem.map((f) => `<button data-folha="fiado" data-nome="${esc(f.nome)}"><span class="linha"><span><b>${esc(f.nome)}</b><small>desde ${new Date(f.lancamentos[0].em).toLocaleDateString('pt-BR')}</small></span><span class="valor">${rs(L.saldo(f))}</span></span></button>`).join('')}</div>`
        : '<div class="vazio"><h2>Ninguém devendo</h2><p>Para vender fiado, escolha "Fiado" na hora de receber o pedido.</p></div>'}</div>`;
  },
  brasa() {
    const pedidos = L.pedidosNaFila(estado), somas = {};
    estado.fila.forEach((f) => { (somas[f.nome] ||= { qtd: 0, id: f.produtoId }).qtd += f.qtd; });
    const trocar = funcao === 'brasa' ? '<button data-folha="funcao" aria-label="Trocar a função deste aparelho">Trocar</button>' : '';
    const semSom = funcao === 'brasa' && !somLigado() ? '<button class="grande chamar" data-som>Toque aqui para ligar o som</button>' : '';
    if (!pedidos.length) return `<div class="topo"><h1>Churrasqueira</h1>${trocar}</div>${semSom}<div class="vazio"><h2>Nada para assar</h2><p>Os pedidos aparecem aqui assim que são lançados.</p></div>`;
    const ehEspeto = (id) => (estado.produtos.find((p) => p.id === id) || {}).categoria === 'Espetos';
    return `<div class="topo"><h1>Para assar agora</h1>${trocar}</div>${semSom}
      <div class="assar">${Object.entries(somas).map(([n, s]) => `<div><span class="qtd">${s.qtd}</span><span class="nome">${esc(n)}</span></div>`).join('')}</div>
      <h2>${plural(pedidos.length, 'pedido', 'pedidos')} na fila</h2>
      <div class="pedidos">${pedidos.map((p) => { const min = Math.max(0, Math.floor((Date.now() - p.desde) / 60000));
        return `<div class="pedido ${min >= 15 ? 'atraso' : min >= 8 ? 'espera' : ''}"><div class="linha"><h3>${esc(p.comanda)}</h3><span class="tempo">${min >= 15 ? 'Atrasado, ' : ''}${min ? min + ' min' : 'agora'}</span></div>${p.recado ? `<p class="recado">${esc(p.recado)}</p>` : ''}
          <ul>${p.itens.map((i) => `<li><b>${i.qtd}</b><span>${esc(i.nome)}${ehEspeto(i.produtoId) ? `<span class="espetos">${espeto.repeat(Math.min(i.qtd, 20))}</span>` : ''}</span></li>`).join('')}</ul><button class="grande" data-pronto="${p.comandaId}">Pronto</button></div>`; }).join('')}</div>`;
  },
  gestao() {
    const lj = estado.loja;
    const r = L.resumo(estado), a = acabando().length, item = (alvo, nome, sub, valor = '') => `<button data-aba="${alvo}"><span class="linha"><span><b>${nome}</b><small>${sub}</small></span><span class="valor">${valor}</span></span></button>`;
    const passos = Demo.ligada ? [] : [[lj.nome, 'Colocar o nome e as mesas', 'data-folha="loja"'], [estado.produtos.length && !estado.produtos.some(L.igualExemplo), 'Cadastrar os seus produtos', 'data-aba="precos"'], [Object.keys(estado.taxas).length, 'Informar as taxas da maquininha', 'data-folha="taxas"']];
    const falta = passos.filter((p) => !p[0]);
    return `<div class="estreita"><div class="topo"><h1>Gestão</h1></div>
      ${falta.length ? `<div class="lista comecar"><h3>Para começar a usar</h3>${falta.map((p) => `<button ${p[2]}><span class="linha"><b>${p[1]}</b><span class="valor">Fazer</span></span></button>`).join('')}</div>` : ''}
      <div class="lista">${item('dia', 'Fechar o dia', estado.conflitos.length ? `<span class="baixo">${plural(estado.conflitos.length, 'caso', 'casos')} para conferir</span>` : plural(r.vendas, 'venda', 'vendas') + ' hoje', rs(r.vendido))}
      ${item('estoque', 'Estoque', a ? `<span class="baixo">${plural(a, 'produto acabando', 'produtos acabando')}</span>` : 'Tudo em ordem')}
      ${item('precos', 'Preços e taxas', plural(estado.produtos.length, 'produto', 'produtos'))}
      ${EM_REDE ? item('conectar', 'Conectar celular', conectado === true ? 'Este aparelho está sincronizado' : 'Este aparelho está sem conexão') : ''}
      <button data-folha="loja"><span class="linha"><span><b>Minha espetaria</b><small>${lj.nome ? esc(lj.nome) + ', ' : 'Nome, logo e '}${lj.mesas ? plural(lj.mesas, 'mesa', 'mesas') : 'sem mesas'}</small></span></span></button>
      <button data-folha="funcao"><span class="linha"><span><b>Função deste aparelho</b><small>Comanda, churrasqueira ou tudo</small></span><span class="valor">${FUNCOES[funcao][0]}</span></span></button>
      ${item('copia', 'Cópia dos dados', 'Guardar ou restaurar')}</div></div>`;
  },
  estoque() {
    return `<div class="estreita">${voltarGestao('Estoque')}
      <div class="acao tres-acoes"><button data-folha="perda">Registrar perda</button><button data-folha="comprar">Comprei carne</button><button class="principal" data-folha="montar">Montei espetos</button></div>
      <button class="chamada" data-aba="producao"><span><b>Quanto montar</b><small>Sugestão pelas vendas de cada dia da semana</small></span><span class="valor">Ver</span></button>
      <h2>Pronto para vender</h2><div class="lista">${estado.produtos.slice().sort((a, b) => (b.estoque <= b.minimo) - (a.estoque <= a.minimo)).map((p) => `<div class="linha"><span>${esc(p.nome)}${p.estoque <= p.minimo ? `<br><small class="baixo">${p.estoque > 0 ? 'Acabando' : 'Acabou'}</small>` : ''}</span><span class="valor">${p.estoque}</span></div>`).join('') || '<p>Sem produtos. Cadastre em Preços e taxas.</p>'}</div>
      <h2>Carne crua</h2><div class="lista">${estado.carnes.map((c) => `<div class="linha"><span>${esc(c.nome)}<br><small>${rs(c.custoKg)} o quilo</small></span><span class="valor">${c.kg.toLocaleString('pt-BR')} kg</span></div>`).join('') || '<p>Nenhuma compra registrada.</p>'}</div></div>`;
  },
  producao() {
    const s = semanaVista ?? new Date(Date.now() + 18 * 3600000).getDay(), g = L.sugestao(estado, s), monta = g.produtos.filter((p) => p.media || p.faltam).sort((a, b) => b.faltam - a.faltam);
    return `<div class="estreita"><div class="topo"><button class="volta" data-aba="estoque" aria-label="Voltar para Estoque">${seta}</button><h1>Quanto montar</h1></div>
      <div class="atalhos dias">${SEMANA.map((n, k) => `<button data-semana="${k}" aria-pressed="${k === s}" aria-label="${n}">${n.slice(0, 3)}</button>`).join('')}</div>
      ${monta.length ? `<p class="apoio">${g.mesmoDia ? `Pela média de ${g.dias === 1 ? 'um dia' : g.dias + ' dias'} de ${SEMANA[s].toLowerCase()}` : `Ainda sem ${SEMANA[s].toLowerCase()} no histórico. Pela média ${g.dias === 1 ? 'do último dia' : 'dos últimos ' + g.dias + ' dias'}`}, com 10% de folga.</p>
        <div class="lista">${monta.map((p) => `<div class="linha"><span><b>${esc(p.nome)}</b><br><small>Vende ${p.media}, tem ${Math.max(0, p.tem)}</small></span><span class="valor">${p.faltam ? (p.categoria === 'Espetos' ? 'Montar ' : 'Repor ') + p.faltam : 'Já tem'}</span></div>`).join('')}</div>
        <p class="apoio">Se um produto acabou cedo nesses dias, a procura era maior do que a conta mostra. Monte um pouco mais.</p>`
        : '<div class="vazio"><h2>Ainda sem histórico</h2><p>A sugestão aparece depois do primeiro dia fechado e melhora a cada semana.</p></div>'}</div>`;
  },
  precos() {
    return `<div class="estreita">${voltarGestao('Preços e taxas')}${estado.produtos.some(L.igualExemplo) && !Demo.ligada ? '<button class="chamada" data-tirar-exemplos><span><b>Estes produtos são de exemplo</b><small>Tire todos e cadastre os seus, ou toque em cada um para adaptar</small></span><span class="valor">Tirar</span></button>' : ''}<div class="acao"><button class="principal grande" data-folha="produto">Novo produto</button></div>
      <h2 style="margin-top:0">Produtos</h2><div class="lista">${estado.produtos.map((x) => { const s = x.preco - x.custo; return `<button data-folha="produto" data-id="${x.id}"><span class="linha"><span><b>${esc(x.nome)}</b><small class="${s <= 0 ? 'baixo' : ''}">Custa ${rs(x.custo)}, sobra ${rs(s)}</small></span><span class="valor">${rs(x.preco)}</span></span></button>`; }).join('') || '<p>Nenhum produto ainda.</p>'}</div>
      <p class="apoio">A sobra ainda não desconta aluguel, ajudante e taxa da maquininha.</p>
      <h2>Taxas da maquininha</h2><div class="lista"><button data-folha="taxas"><span class="linha"><span>${['Pix', 'Débito', 'Crédito'].map((k) => k + ' ' + dec(estado.taxas[k] || 0) + '%').join(', ')}</span><b style="font-size:17px">Mudar</b></span></button></div></div>`;
  },
  dia() {
    const r = L.resumo(estado);
    return `<div class="estreita">${voltarGestao('Fechar o dia')}
      ${estado.conflitos.length ? `<div class="lista" style="margin-bottom:16px"><h3 class="baixo">Para conferir</h3>${estado.conflitos.map((c) => `<div><b>${esc(c.oque)} às ${hora(c.em)} não foi feito</b><br>${esc(c.detalhe)}</div>`).join('')}</div>` : ''}
      <div class="sobra"><span>Sobrou hoje</span><div class="placa">${rs(r.sobra)}</div><small>Antes de aluguel, ajudante e outras despesas</small></div>
      ${comparar(r)}
      <h2>Como chegou nesse valor</h2><div class="lista">${linha('Vendido', rs(r.vendido))}${linha('Custo do que vendeu', '− ' + rs(r.custo))}${linha('Perdas', '− ' + rs(r.perdas))}${linha('Taxas da maquininha', '− ' + rs(r.taxas))}</div>
      <h2>Por onde entrou</h2><div class="lista">${Object.entries(r.porForma).map(([f, v]) => linha(f === 'Fiado' ? 'Fiado (ainda não entrou)' : f, rs(v))).join('') || '<p>Nenhuma venda ainda.</p>'}${r.fiadoRecebido ? linha('Fiado antigo recebido', rs(r.fiadoRecebido)) : ''}${linha('Dinheiro que deve ter na gaveta, fora o troco inicial', rs(r.dinheiro))}</div>
      <div class="acao"><button class="principal grande" data-fechar>Fechar o dia</button></div>
      <h2>Dias anteriores</h2><div class="lista">${estado.dias.slice().reverse().map((d) => `<div class="linha"><span>${esc(d.data)}<br><small>Vendeu ${rs(d.vendido)}</small></span><span class="valor">${rs(d.sobra)}</span></div>`).join('') || '<p>O primeiro fechamento aparece aqui.</p>'}</div></div>`;
  },
  conectar() {
    const qr = (u) => { const q = qrcode(0, 'M'); q.addData(u); q.make(); return q.createSvgTag({ scalable: true, margin: 2 }); };
    return `<div class="estreita">${voltarGestao('Conectar celular')}
      ${conectado === true ? `<p>O que esse celular vai fazer?</p><div class="troca tres" role="group" aria-label="Função do celular">${['comanda', 'brasa', 'tudo'].map((k) => `<button data-como="${k}" aria-pressed="${k === conectarComo}">${FUNCOES[k][0]}</button>`).join('')}</div><p class="apoio">${FUNCOES[conectarComo][1]}</p>` + enderecos.map((e) => e + '-' + conectarComo.toUpperCase()).map((u) => `<div class="qr">${qr(u)}<b class="link" style="color:#1c130d">${esc(u)}</b></div>`).join('') || '<div class="vazio">O computador está sem Wi-Fi.</div>' : `<div class="vazio">${Nuvem ? 'Sem conexão com a internet.' : 'Sem conexão com o computador da loja.'}</div>`}
      ${Nuvem ? '<p>Aponte a câmera do celular para o código e entre com o mesmo e-mail e senha.</p><p class="apoio">Para abrir como aplicativo, use "Adicionar à tela de início" no menu do navegador.</p>' : '<p>Coloque o celular no mesmo Wi-Fi e aponte a câmera para o código.</p><p class="apoio">Mostre só para a equipe: quem tem este código pode ver e mudar tudo.</p>'}</div>`;
  },
  copia() {
    return `<div class="estreita">${voltarGestao('Cópia dos dados')}<p>${Nuvem ? 'Os dados ficam na internet, na sua conta.' : EM_REDE ? 'Os dados ficam no computador da loja.' : 'Os dados ficam só neste aparelho.'} Guarde uma cópia toda semana.</p>
      <p><button class="principal grande" data-baixar>Baixar cópia</button></p><h2>Restaurar</h2><label>Escolha a cópia que você baixou<input type="file" id="restaurar" accept=".json"></label>
      <h2>Apagar tudo</h2><button class="perigo" data-zerar>Começar do zero</button></div>`;
  },
};

function mesasLivres() {
  const abertas = new Set(estado.comandas.map((c) => c.nome.toLowerCase()));
  return Array.from({ length: estado.loja.mesas }, (_, i) => 'Mesa ' + (i + 1)).filter((m) => !abertas.has(m.toLowerCase()));
}

const folhas = {
  abrir() {
    const mesas = mesasLivres();
    return ['Novo pedido', `<div class="rapidos">${mesas.map((m) => `<button data-mesa="${m}">${m}</button>`).join('')}</div>
      ${mesas.length ? '<h3 style="margin:20px 0 8px">Ou pelo nome</h3>' : ''}<form data-form="abrir">${campo('Nome do cliente (opcional)', 'nome', '', 'text')}<div class="rodape"><button class="principal grande">Abrir pedido</button></div></form>`];
  },
  recado() {
    const c = comandaAtual(); if (!c || !naBrasa(c)) return null;
    return ['Recado para a brasa', `<form data-form="recado"><div class="rapidos">${['Mal passado', 'Ao ponto', 'Bem passado', 'Para viagem', 'Sem sal'].map((t) => `<button type="button" data-frase="${t}">${t}</button>`).join('')}</div>
      <label>Recado<input name="texto" value="${esc(estado.recados[c.id] || '')}" maxlength="80" autocomplete="off"></label><p class="apoio">Aparece no pedido, na tela da churrasqueira.</p>
      <div class="rodape"><button class="principal grande">Enviar para a brasa</button></div></form>`];
  },
  mover() {
    const c = comandaAtual(); if (!c) return null;
    return ['Trocar de mesa', `<p class="apoio">${esc(c.nome)} vai para:</p><div class="rapidos">${mesasLivres().map((m) => `<button data-mover="${m}">${m}</button>`).join('')}</div>
      <form data-form="mover" style="margin-top:18px">${campo('Ou escreva o nome', 'nome', '', 'text')}<div class="rodape"><button class="principal grande">Trocar</button></div></form>`];
  },
  conta() { const c = comandaAtual(); return c && !LARGO.matches ? [esc(c.nome), conta(c)] : null; },
  fiado({ nome }) {
    const f = estado.fiados.find((x) => x.nome === nome); if (!f || !L.saldo(f)) return null;
    const fone = f.fone.length === 10 || f.fone.length === 11 ? '55' + f.fone : f.fone;
    const texto = `Oi, ${f.nome}! Tudo bem? Passando para lembrar do seu fiado${' no ' + (estado.loja.nome || NOME)}: ${rs(L.saldo(f))}. Quando puder acertar, me avisa por aqui. Obrigado!`;
    return [esc(f.nome), `<div class="total" style="margin-top:4px"><span>Deve</span><span>${rs(L.saldo(f))}</span></div>
      <a class="botao" target="_blank" rel="noopener" href="https://wa.me/${fone}?text=${encodeURIComponent(texto)}">Cobrar no WhatsApp</a>
      <h3 style="margin:22px 0 10px">Receber</h3><form data-form="quitar" data-nome="${esc(f.nome)}">${formas(L.FORMAS)}${campo('Quanto pagou (R$)', 'valor', dec(L.saldo(f)))}<div class="rodape"><button class="principal grande">Receber</button></div></form>
      <h3 style="margin:22px 0 4px">Histórico</h3><div class="itens">${f.lancamentos.map((l) => `<div><span>${l.valor < 0 ? 'Pagou em ' : ''}${esc(l.oque)}<br><small>${new Date(l.em).toLocaleDateString('pt-BR')}</small></span><span></span><b>${rs(l.valor)}</b></div>`).join('')}</div>`];
  },
  loja() {
    const l = estado.loja, img = (folha.logo === undefined ? l.logo : folha.logo) || 'logo.webp', proprio = img !== 'logo.webp';
    return ['Minha espetaria', `<form data-form="loja">${campo('Nome da espetaria', 'nome', l.nome || NOME, 'text')}
      ${campo('Quantas mesas (0 se não usa mesa)', 'mesas', l.mesas, 'numeric')}
      <div class="escolher-logo">${img ? `<img src="${esc(img)}" alt="Logo escolhido">` : '<span class="sem-logo">Sem logo</span>'}
        <div><label class="botao">${img ? 'Trocar logo' : 'Escolher logo'}<input type="file" id="logo" accept="image/*"></label>${proprio ? '<button type="button" class="simples perigo" data-tirar-logo>Voltar ao logo da casa</button>' : ''}</div></div>
      <div class="rodape"><button class="principal grande">Salvar</button></div></form>`];
  },
  funcao: () => ['Função deste aparelho', `<div class="lista">${Object.entries(FUNCOES).map(([k, [nome, sub]]) => `<button data-funcao="${k}" aria-pressed="${k === funcao}"><span class="linha"><span><b>${nome}</b><small>${sub}</small></span><span class="valor">${k === funcao ? 'Em uso' : ''}</span></span></button>`).join('')}</div>${Nuvem ? `<p class="apoio">Conta: ${esc(Nuvem.sessao().email)}</p><button class="grande" data-sair>Sair da conta</button>` : ''}`],
  venda({ id }) {
    const v = estado.vendas[id - 1]; if (!v) return null;
    return [esc(v.nome), `<div class="itens">${v.itens.map((i) => `<div><span>${i.qtd} ${esc(i.nome)}</span><span></span><b>${rs(i.preco * i.qtd)}</b></div>`).join('')}</div>
      <div class="total"><span>Total</span><span>${rs(v.total)}</span></div>${(v.pagos || [{ forma: v.forma, valor: v.total }]).map((p) => linha(esc(p.forma), rs(p.valor))).join('')}
      <div class="rodape"><button data-zap="${id}">Enviar no WhatsApp</button><button data-papel="${id}">Imprimir</button></div>`];
  },
  comprar: () => ['Comprei carne', `<form data-form="comprar">${campo('Qual carne', 'nome', '', 'text')}
    ${estado.carnes.length ? `<div class="rapidos">${estado.carnes.map((c) => `<button type="button" data-carne="${esc(c.nome)}">${esc(c.nome)}</button>`).join('')}</div>` : ''}
    <div class="dupla">${campo('Quantos kg', 'kg')}${campo('Total pago (R$)', 'valor')}</div><div class="rodape"><button class="principal grande">Guardar compra</button></div></form>`],
  montar: () => ['Montei espetos', estado.carnes.length ? `<form data-form="montar"><label>Carne usada<select name="carne">${opcoes(estado.carnes)}</select></label>
    <label>Virou qual espeto<select name="produto">${opcoes(estado.produtos.filter((p) => p.categoria === 'Espetos'))}</select></label>
    <div class="dupla">${campo('Kg usados', 'kg')}${campo('Quantos espetos', 'qtd', '', 'numeric')}</div>${campo('Palito, tempero, carvão e embalagem, por espeto (R$)', 'extra', '0,80')}
    <div class="rodape"><button class="principal grande">Guardar espetos</button></div></form>` : '<p>Registre primeiro a compra da carne.</p><button class="grande" data-folha="comprar">Comprei carne</button>'],
  perda: () => ['Registrar perda', `<form data-form="perda"><label>O que foi perdido<select name="produto">${opcoes(estado.produtos)}</select></label>${campo('Quantos', 'qtd', '', 'numeric')}<div class="rodape"><button class="principal grande">Registrar perda</button></div></form>`],
  taxas: () => ['Taxas da maquininha', `<p class="apoio">Veja no aplicativo da sua maquininha. Vale para os próximos pagamentos.</p><form data-form="taxas">${['Pix', 'Débito', 'Crédito'].map((k) => campo(k + ' (%)', k, dec(estado.taxas[k] || 0))).join('')}<div class="rodape"><button class="principal grande">Salvar taxas</button></div></form>`],
  produto({ id }) {
    const p = id ? estado.produtos.find((x) => x.id === id) : {}; if (!p) return null;
    return [id ? 'Editar produto' : 'Novo produto', `<form data-form="produto">${campo('Nome', 'nome', p.nome, 'text')}
      <label>Categoria<select name="categoria">${['Espetos', 'Bebidas', 'Porções'].map((c) => `<option ${c === p.categoria ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <div class="dupla">${campo('Preço de venda (R$)', 'preco', id ? dec(p.preco) : '')}${campo('Custo (R$)', 'custo', id ? dec(p.custo) : '')}</div>
      <div class="dupla">${campo('Tem no estoque', 'estoque', p.estoque, 'numeric')}${campo('Avisar quando restar', 'minimo', p.minimo, 'numeric')}</div>
      ${id ? '<button type="button" class="simples perigo" data-excluir>Excluir produto</button>' : ''}<div class="rodape"><button class="principal grande">Salvar produto</button></div></form>`];
  },
  confirmar: ({ titulo, texto, botao, perigo }) => [titulo, `<p>${texto}</p><div class="rodape"><button class="grande" data-fechar-folha>Voltar</button><button class="principal grande ${perigo ? 'perigo' : ''}" data-confirmar>${botao}</button></div>`],
};

const comandaAtual = () => estado.comandas.find((c) => c.id === atual);
const nomeProduto = (id) => (estado.produtos.find((p) => p.id === id) || {}).nome || '';
const nomeComanda = () => (comandaAtual() || {}).nome || '';
const faltaAtual = () => (comandaAtual() ? L.falta(comandaAtual()) : 0);
// Diminui a imagem no próprio aparelho: o logo viaja leve entre os celulares.
async function reduzirImagem(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const i = new Image(); i.src = url; await i.decode();
    const w = i.naturalWidth || 256, h = i.naturalHeight || 256, k = Math.min(1, 256 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}
// Linhas da conta, para imprimir ou mandar por mensagem. Não é nota fiscal, e diz isso.
function conteudoConta(qual) {
  const v = qual === 'conta' ? comandaAtual() : estado.vendas[+qual - 1], pagos = v.pagos || (v.forma ? [{ forma: v.forma, valor: v.total }] : []);
  return [estado.loja.nome || NOME, v.nome + ', ' + new Date(v.em || Date.now()).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
    ...v.itens.map((i) => [i.qtd + 'x ' + i.nome, rs(i.preco * i.qtd)]), ['Total', rs(L.total(v))], ...pagos.map((p) => [p.forma, rs(p.valor)]),
    ...(qual === 'conta' && pagos.length ? [['Falta', rs(L.falta(v))]] : []), 'Não é documento fiscal'];
}
const abrirFolha = (tipo, dados = {}) => { folha = { tipo, ...dados }; desenhar(); $('#folha').scrollTop = 0; };
const fecharFolha = () => { folha = null; desenhar(); };
const confirmar = (titulo, texto, botao, acao, perigo = false) => abrirFolha('confirmar', { titulo, texto, botao, acao, perigo });

// Mostra os campos da forma escolhida, o troco e o valor no botão.
function ajustarPagamento() {
  const f = $('[data-form=pagar]'); if (!f) return;
  const forma = f.elements.forma.value, valor = cent(f.elements.valor.value) || 0, dado = cent(f.elements.recebido.value);
  f.querySelectorAll('[data-so]').forEach((el) => { el.hidden = el.dataset.so !== forma; });
  const t = f.querySelector('[data-troco]'); t.hidden = !(dado > valor);
  t.innerHTML = `<span>Troco</span><span>${rs(dado - valor || 0)}</span>`;
  f.querySelector('[data-receber]').textContent = forma === 'Fiado' ? `Anotar ${rs(valor)} no fiado` : `Receber ${rs(valor)}`;
}

function desenhar() {
  const focoBotao = document.activeElement && document.activeElement.tagName === 'BUTTON' ? JSON.stringify(document.activeElement.dataset) : null;
  const fora = acessoNuvem !== 'ok';
  document.body.classList.toggle('sem-nav', fora); document.body.classList.toggle('fora', fora);
  if (fora) {
    trocar('#tela', telaConta[acessoNuvem]()); $('nav').hidden = true; $('#barra').hidden = true; $('#conexao').hidden = true; document.body.classList.add('noite');
    const dlg = $('#folha'); if (dlg.open) dlg.close(); document.body.append($('#aviso'));
    return;
  }
  const podem = { tudo: null, comanda: ['vender', 'fiado'], brasa: ['brasa'] }[funcao];
  if (podem && !podem.includes(aba)) aba = podem[0];
  document.querySelectorAll('nav button').forEach((b) => { b.hidden = b.dataset.folha ? funcao !== 'comanda' : !!podem && !podem.includes(b.dataset.aba); });
  document.body.classList.toggle('sem-nav', funcao === 'brasa');
  trocar('#tela', telas[aba]());
  const c = aba === 'vender' && comandaAtual(), gestao = ['gestao', 'estoque', 'producao', 'precos', 'dia', 'conectar', 'copia'].includes(aba);
  const qtd = c ? c.itens.reduce((s, i) => s + i.qtd, 0) : 0, barra = !!c && !LARGO.matches;
  $('#barra').hidden = !barra; $('nav').hidden = barra || funcao === 'brasa';
  if (barra) trocar('#barra', qtd ? `<div class="acoes"><button class="grande" data-depois>Pagar depois</button><button class="principal grande" data-folha="conta"><span>Receber ${rs(L.falta(c))}</span><small>Ver conta, ${plural(qtd, 'item', 'itens')}</small></button></div>` : '<p class="apoio" style="text-align:center">Toque nos produtos para montar o pedido.</p>');
  document.body.classList.toggle('noite', aba === 'brasa');
  document.title = estado.loja.nome || NOME;
  const icone = $('link[rel=icon]'), img = estado.loja.logo || 'icone-192.png'; if (icone.getAttribute('href') !== img) icone.href = img;

  const dlg = $('#folha'), corpo = folha && folhas[folha.tipo](folha);
  if (corpo) {
    trocar('#folha-corpo', `<div class="topo"><h2 id="folha-titulo" style="margin:0">${corpo[0]}</h2>${folha.tipo === 'confirmar' ? '' : '<button class="volta" data-fechar-folha aria-label="Fechar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button>'}</div>${corpo[1]}`);
    if (!dlg.open) dlg.showModal();
  } else { folha = null; if (dlg.open) dlg.close(); $('#folha-corpo').innerHTML = ''; }
  (dlg.open ? dlg : document.body).append($('#aviso')); // o aviso precisa ficar por cima da folha

  ajustarPagamento();
  document.querySelectorAll('nav button').forEach((b) => (b.dataset.aba === (gestao ? 'gestao' : aba) ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  const n = L.pedidosNaFila(estado).length, m = $('.conta-nav'); m.hidden = !n; m.textContent = n;
  if (focoBotao && document.activeElement === document.body) {
    const b = [...document.querySelectorAll('button')].find((x) => JSON.stringify(x.dataset) === focoBotao); if (b) b.focus({ preventScroll: true });
  }
}

function moverPara(nome) {
  const antes = nomeComanda();
  if (agir('renomear', { comanda: atual, nome }, antes)) { fecharFolha(); avisar(antes + ' agora é ' + nomeComanda() + '.'); }
}
function repetirRodada() {
  const c = comandaAtual(), nome = c.nome, id = c.id, feitos = [];
  for (const [p, q] of Object.entries(rodadaAberta)) for (let k = 0; k < q; k++) {
    const preco = (estado.produtos.find((x) => x.id === +p) || {}).preco;
    if (agir('adicionar', { comanda: id, produto: +p }, nome + ', ' + nomeProduto(+p)) === undefined) return; // o aviso do que acabou já apareceu
    feitos.push({ comanda: id, produto: +p, preco });
  }
  avisar('Mais uma rodada para ' + nome + '.', () => feitos.forEach((a) => agir('remover', a, nome)));
}
function irPara(tela) { aba = tela; folha = null; desenhar(); scrollTo(0, 0); }
function abrirComanda(nome) {
  const id = agir('abrir', { nome, novoId: novoId() }, nome);
  if (id) { atual = id; rodadaAberta = null; parteAberta = false; verPagas = false; irPara('vender'); }
}

document.addEventListener('click', (ev) => {
  if (ev.target.id === 'folha') return fecharFolha(); // toque fora da folha
  if (funcao !== 'tudo' && !somLigado()) ligarSom();
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) irPara(d.aba);
  else if (d.funcao) { usarFuncao(d.funcao); atual = null; irPara(d.funcao === 'brasa' ? 'brasa' : d.funcao === 'comanda' ? 'vender' : 'gestao'); ligarSom().then(redesenhar); avisar('Este aparelho agora é: ' + FUNCOES[d.funcao][0] + '.'); }
  else if ('som' in d) ligarSom().then(() => { redesenhar(); if (somLigado()) { tocar([660, 880]); avisar('Som ligado.'); } else avisar('Este navegador não deixou ligar o som.'); });
  else if (d.demo) Demo[d.demo]();
  else if ('rodada' in d) repetirRodada();
  else if (d.mover) moverPara(d.mover);
  else if (d.frase) { const i = $('[data-form=recado] [name=texto]'), ja = i.value.split(', ').filter(Boolean); i.value = (ja.includes(d.frase) ? ja.filter((x) => x !== d.frase) : [...ja, d.frase]).join(', '); }
  else if (d.semana) { semanaVista = +d.semana; desenhar(); }
  else if ('tirarExemplos' in d) confirmar('Tirar os produtos de exemplo?', 'Os que você já mudou continuam. Depois, cadastre os seus.', 'Tirar exemplos', () => { if (agir('tirarExemplos')) avisar('Exemplos retirados. Agora cadastre os seus produtos.'); });
  else if (d.papel) { $('#papel').innerHTML = conteudoConta(d.papel).map((l) => (Array.isArray(l) ? `<div><span>${esc(l[0])}</span><span>${esc(l[1])}</span></div>` : `<p>${esc(l)}</p>`)).join(''); print(); }
  else if (d.zap) window.open('https://wa.me/?text=' + encodeURIComponent(conteudoConta(d.zap).map((l) => (Array.isArray(l) ? l.join(': ') : l)).join('\n')), '_blank', 'noopener');
  else if ('sair' in d) {
    if (pend.length) avisar('Ainda há vendas guardadas só neste aparelho. Espere a conexão voltar antes de sair.');
    else { const k = chaveRede(); Nuvem.sair(); localStorage.removeItem(k); location.reload(); }
  }
  else if ('tirarLogo' in d) { folha.logo = ''; redesenhar(); }
  else if (d.como) { conectarComo = d.como; desenhar(); }
  else if ('fecharFolha' in d) fecharFolha();
  else if ('confirmar' in d) { const { acao } = folha; folha = null; desenhar(); acao(); }
  else if ('desfazer' in d) { $('#aviso').hidden = true; if (avisar.desfazer) avisar.desfazer(); }
  else if (d.folha) { if (d.folha !== 'conta' || comandaAtual().itens.length) abrirFolha(d.folha, { nome: d.nome, id: +d.id || null }); else avisar('Toque nos produtos para começar.'); }
  else if (d.mesa) abrirComanda(d.mesa);
  else if (d.abrir) { parteAberta = false; atual = +d.abrir; rodadaAberta = ultimaRodada(comandaAtual()); desenhar(); scrollTo(0, 0); }
  else if (d.ver) { verPagas = d.ver === 'pagas'; desenhar(); }
  else if ('depois' in d) { const nome = nomeComanda(), v = faltaAtual(); atual = null; verPagas = false; irPara('vender'); avisar(nome + ' guardado em A pagar: ' + rs(v) + '.'); }
  else if ('voltar' in d) { atual = null; desenhar(); scrollTo(0, 0); }
  else if (d.add) { if (navigator.vibrate) navigator.vibrate(12); agir('adicionar', { comanda: atual, produto: +d.add }, nomeComanda() + ', ' + nomeProduto(+d.add)); }
  else if (d.tirar) { const i = comandaAtual().itens[+d.tirar]; agir('remover', { comanda: atual, produto: i.produtoId, preco: i.preco }, nomeComanda() + ', ' + i.nome); }
  else if ('cancelar' in d) {
    const c = comandaAtual(), acao = () => { if (agir('cancelar', { comanda: c.id }, c.nome)) { atual = null; desenhar(); avisar('Pedido cancelado.'); } };
    if (c.itens.length) confirmar('Cancelar ' + esc(c.nome) + '?', 'Os itens voltam para o estoque e saem da churrasqueira.', 'Cancelar pedido', acao, true); else acao();
  }
  else if (d.pronto) {
    const itens = copiar(estado.fila.filter((f) => f.comandaId === +d.pronto)), nome = itens[0].comanda, recado = estado.recados[+d.pronto];
    if (agir('pronto', { comanda: +d.pronto })) avisar(nome + ' saiu da brasa.', () => agir('refila', { itens, recado }));
  }
  else if ('excluir' in d) { const { id } = folha; confirmar('Excluir ' + esc(nomeProduto(id)) + '?', 'As vendas já feitas continuam registradas.', 'Excluir produto', () => { if (agir('excluir', { id }, nomeProduto(id))) avisar('Produto excluído.'); }, true); }
  else if ('parte' in d) { parteAberta = true; redesenhar(); $('.parte').scrollIntoView({ block: 'center' }); }
  else if (d.cat) $('#cat' + d.cat).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  else if (d.pessoas) { divisao = { comanda: atual, n: Math.max(1, +d.pessoas) }; const i = $('[data-form=pagar] [name=valor]'); i.value = i.defaultValue; redesenhar(); }
  else if (d.nota) { $('[data-form=pagar] [name=recebido]').value = d.nota + ',00'; ajustarPagamento(); }
  else if (d.cliente) $('[data-form=pagar] [name=cliente]').value = d.cliente;
  else if (d.carne) $('[data-form=comprar] [name=nome]').value = d.carne;
  else if ('fechar' in d && estado.comandas.length) avisar(plural(estado.comandas.length, 'pedido ainda não foi pago', 'pedidos ainda não foram pagos') + '. Receba, passe para o fiado ou cancele antes de fechar o dia.');
  else if ('fechar' in d) confirmar('Fechar o dia?', (estado.fila.length ? 'Ainda há pedidos na churrasqueira, e fechar limpa essa fila. ' : '') + 'As vendas de hoje vão para o histórico e o dia começa do zero.', 'Fechar o dia', () => { if (agir('fechar', { data: new Date().toLocaleDateString('pt-BR') })) avisar('Dia fechado.'); });
  else if ('baixar' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(estado)], { type: 'application/json' }));
    a.download = 'espetinho-copia.json'; a.click(); URL.revokeObjectURL(a.href);
  } else if ('zerar' in d) confirmar('Apagar tudo?', 'Produtos, vendas, fiado e histórico somem' + (EM_REDE ? ' em todos os aparelhos' : '') + '. Não dá para desfazer.', 'Apagar tudo', () => { bloqueado = false; atual = null; agir('zerar'); }, true);
});

document.addEventListener('input', (ev) => { if (ev.target.closest('[data-form=pagar]')) ajustarPagamento(); });
document.addEventListener('change', async (ev) => {
  if (ev.target.tagName === 'SELECT') ev.target.dataset.mexido = '1';
  if (ev.target.id === 'logo' && ev.target.files[0]) {
    try { const l = await reduzirImagem(ev.target.files[0]); if (folha && folha.tipo === 'loja') { folha.logo = l; redesenhar(); } }
    catch (erro) { avisar('Não consegui abrir essa imagem. Tente uma foto JPG ou PNG.'); }
    return;
  }
  if (ev.target.id !== 'restaurar' || !ev.target.files[0]) return;
  try {
    const novo = L.validar(JSON.parse(await ev.target.files[0].text()));
    confirmar('Restaurar esta cópia?', 'Ela substitui os dados atuais' + (EM_REDE ? ' em todos os aparelhos.' : '.'), 'Restaurar cópia', () => { bloqueado = false; atual = null; if (agir('restaurar', { dados: novo })) avisar('Cópia restaurada.'); }, true);
  } catch (erro) { avisar('Essa cópia não pôde ser lida.'); }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f));
  // Só fecha a folha se deu certo; com erro, o que foi digitado continua lá.
  const guardar = (r, msg) => { if (r !== undefined) { fecharFolha(); avisar(msg(r)); } };
  if (f.dataset.form === 'entrar') {
    const criar = ev.submitter && ev.submitter.value === 'criar', botoes = f.querySelectorAll('button');
    botoes.forEach((b) => { b.disabled = true; });
    (criar ? Nuvem.criar(v.email.trim(), v.senha) : Nuvem.entrar(v.email.trim(), v.senha).then(() => true))
      .then((entrou) => { if (entrou) location.reload(); else avisar('Conta criada. Abra seu e-mail, toque no link de confirmação e depois volte aqui para entrar.'); })
      .catch((erro) => avisar(erro.name === 'TimeoutError' || erro instanceof TypeError ? 'Sem conexão com a internet.' : erro.message))
      .finally(() => botoes.forEach((b) => { b.disabled = false; }));
    return;
  }
  const acoes = {
    abrir: () => abrirComanda(v.nome),
    pagar: () => {
      const nome = nomeComanda(), valor = cent(v.valor), a = { comanda: atual, forma: v.forma, valor, recebido: v.recebido.trim() ? cent(v.recebido) || 0 : valor, total: faltaAtual() };
      if (v.forma === 'Fiado') a.cliente = { nome: v.cliente, fone: v.fone };
      const n = pessoas(), t = agir('pagar', a, nome + ', ' + rs(valor || 0) + ' em ' + v.forma, () => { divisao = { comanda: atual, n: Math.max(1, n - 1) }; });
      if (t === undefined) return;
      const resta = faltaAtual();
      if (!resta) { atual = null; folha = null; desenhar(); scrollTo(0, 0); }
      avisar((v.forma === 'Fiado' ? 'Anotado no fiado.' : 'Recebido.') + (t > 0 && t !== true ? ' Troco: ' + rs(t) + '.' : '') + (resta ? ' Falta ' + rs(resta) + '.' : ' ' + nome + ': pedido encerrado.'));
    },
    quitar: () => guardar(agir('quitar', { nome: f.dataset.nome, valor: cent(v.valor), forma: v.forma }, f.dataset.nome), () => 'Recebido de ' + f.dataset.nome + '.'),
    recado: () => guardar(agir('recado', { comanda: atual, texto: v.texto }, nomeComanda()), () => (v.texto.trim() ? 'Recado enviado para a brasa.' : 'Recado retirado.')),
    mover: () => moverPara(v.nome),
    loja: () => guardar(agir('loja', { nome: v.nome, mesas: num(v.mesas), logo: folha.logo }), () => 'Dados da espetaria salvos.'),
    taxas: () => guardar(agir('taxas', { Pix: cent(v.Pix), 'Débito': cent(v['Débito']), 'Crédito': cent(v['Crédito']) }), () => 'Taxas salvas.'),
    comprar: () => guardar(agir('comprar', { nome: v.nome, kg: num(v.kg), valor: cent(v.valor), novoId: novoId() }, v.nome), () => 'Compra guardada.'),
    montar: () => guardar(agir('montar', { carne: +v.carne, produto: +v.produto, kg: num(v.kg), qtd: num(v.qtd), extra: cent(v.extra) }, nomeProduto(+v.produto)), (u) => 'Espetos guardados. Cada um saiu por ' + rs(u) + '.'),
    perda: () => guardar(agir('perder', { produto: +v.produto, qtd: num(v.qtd) }, nomeProduto(+v.produto)), () => 'Perda registrada.'),
    produto: () => {
      const p = estado.produtos.find((x) => x.id === folha.id), dados = { nome: v.nome, categoria: v.categoria, preco: cent(v.preco), custo: cent(v.custo), minimo: num(v.minimo) };
      guardar(agir('produto', p ? { ...dados, id: p.id, ajuste: num(v.estoque) - p.estoque } : { ...dados, novoId: novoId(), estoque: num(v.estoque) }, v.nome), () => 'Produto salvo.');
    },
  };
  acoes[f.dataset.form]();
});

$('#folha').addEventListener('close', () => { if (folha) fecharFolha(); }); // tecla Esc
LARGO.addEventListener('change', redesenhar);
carregar();
desenhar();
$('#demo').hidden = !Demo.ligada;
setInterval(() => { if ((aba === 'brasa' || aba === 'vender') && !folha) redesenhar(); }, 30000); // atualiza os minutos de espera
if (EM_REDE) { sincronizar(); setInterval(sincronizar, Nuvem ? 3000 : 2000); addEventListener('online', sincronizar); }
if (Nuvem && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => { /* funciona sem, só não abre desconectado */ });

// A tela da churrasqueira não apaga enquanto está aberta (só na internet: o navegador exige endereço seguro).
let telaAcesa = null;
async function manterAcesa() {
  if (funcao !== 'brasa' || acessoNuvem !== 'ok' || document.hidden || !navigator.wakeLock || (telaAcesa && !telaAcesa.released)) return;
  try { telaAcesa = await navigator.wakeLock.request('screen'); } catch { /* bateria fraca ou aparelho sem suporte */ }
}
document.addEventListener('visibilitychange', manterAcesa); document.addEventListener('click', manterAcesa); manterAcesa();
