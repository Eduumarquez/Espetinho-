// Telas. As regras ficam em logica.js.
const CHAVE = 'espetinho-v1';
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const rs = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (t) => { t = String(t).trim(); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); return t === '' ? NaN : Number(t); };
const cent = (t) => Math.round(num(t) * 100);
const dec = (c) => (c / 100).toFixed(2).replace('.', ',');

let estado, aba = 'vender', atual = null, editando = null, bloqueado = false;

// Aberto pelo servidor: vários aparelhos. Aberto direto do arquivo: só este aparelho.
const EM_REDE = location.protocol.startsWith('http');
const CHAVE_REDE = 'espetinho-rede-v1';
let base, desde = 0, loja = null, pend = [], acesso = '', conectado = null, enderecos = [], sincronizando = false;

const copiar = (x) => JSON.parse(JSON.stringify(x));
const novoId = () => Date.now() * 1000 + Math.floor(Math.random() * 1000);
const refazer = () => { estado = pend.reduce((e, op) => L.repetir(e, op), copiar(base)); };
const gravar = (b = base, p = pend) => localStorage.setItem(EM_REDE ? CHAVE_REDE : CHAVE, JSON.stringify(EM_REDE ? { base: b, desde, loja, pend: p } : b));

function carregar() {
  if (EM_REDE) {
    const h = location.hash.slice(1).trim().toUpperCase();
    try { if (h) localStorage.setItem('espetinho-acesso', h); acesso = h || localStorage.getItem('espetinho-acesso') || ''; } catch { acesso = h; }
  }
  try {
    const salvo = localStorage.getItem(EM_REDE ? CHAVE_REDE : CHAVE);
    if (!salvo) base = L.exemplo();
    else if (EM_REDE) { const s = JSON.parse(salvo); base = L.validar(s.base); desde = s.desde; loja = s.loja; pend = s.pend; }
    else base = L.validar(JSON.parse(salvo));
    refazer();
  } catch (erro) {
    bloqueado = true; // não sobrescreve dados que não conseguimos ler
    base = L.vazio(); pend = []; estado = copiar(base);
    avisar('Não consegui ler os dados salvos. Nada será gravado até você restaurar uma cópia ou começar do zero.');
  }
}

function avisar(msg) {
  const a = $('#aviso'); a.textContent = msg; a.hidden = false;
  clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), 5000);
}

// Faz uma ação. Se der erro, nada muda. Em rede, ela fica guardada até o servidor confirmar.
function agir(tipo, a = {}, rotulo = '') {
  if (bloqueado) return avisar('Os dados salvos estão com problema. Vá em "Fechar o dia" e restaure uma cópia.');
  try {
    const op = { id: novoId() + '-' + Math.random().toString(36).slice(2, 10), tipo, a, em: Date.now(), rotulo };
    const teste = copiar(estado), r = L.executar(teste, op, false);
    if (EM_REDE) { gravar(base, [...pend, op]); pend.push(op); refazer(); }
    else { gravar(teste); base = teste; estado = teste; }
    desenhar(); sincronizar();
    return r === undefined ? true : r;
  } catch (erro) {
    avisar(erro.name === 'QuotaExceededError' ? 'Sem espaço no aparelho. Nada foi salvo.' : erro.message);
  }
}

async function sincronizar() {
  if (!EM_REDE || bloqueado || sincronizando) return;
  sincronizando = true;
  const enviados = pend.length;
  try {
    const r = await fetch('/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Chave': acesso }, body: JSON.stringify({ loja, desde, ops: pend }), signal: AbortSignal.timeout(8000) });
    if (r.status === 403) { mostrarConexao('chave'); return; }
    if (!r.ok) throw new Error('servidor');
    const d = await r.json(), feitas = new Set(d.ops.map((o) => o.id));
    enderecos = d.enderecos;
    if (d.ops.length || d.loja !== loja || d.desde !== desde) {
      const antes = estado.conflitos.length;
      let b = d.loja === loja && d.desde === desde ? base : L.exemplo(); // outro servidor: refaz desde o início
      d.ops.forEach((op) => { b = L.repetir(b, op); });
      base = b; loja = d.loja; desde = d.desde + d.ops.length;
      pend = pend.filter((o) => !feitas.has(o.id));
      refazer(); gravar(); redesenhar();
      if (estado.conflitos.length > antes) avisar('Uma ação não pôde ser feita porque outro aparelho mudou antes. Veja em "Fechar o dia".');
    }
    mostrarConexao(true);
  } catch (erro) { mostrarConexao(false); }
  finally { sincronizando = false; }
  if (conectado === true && pend.length && enviados !== pend.length) sincronizar();
}

function mostrarConexao(c) {
  conectado = c;
  const s = $('#conexao'); s.hidden = !EM_REDE;
  s.className = c === true ? 'ok' : 'fora';
  s.textContent = c === 'chave' ? 'Código de acesso inválido. Abra pelo link do computador.' : c === true ? 'Conectado, tudo sincronizado' : 'Sem conexão. ' + (pend.length ? pend.length + (pend.length > 1 ? ' ações guardadas' : ' ação guardada') + ' neste aparelho.' : 'Pode continuar vendendo.');
}

// Redesenha por causa de outro aparelho sem apagar o que a pessoa está digitando.
function redesenhar() {
  const chaveDe = (el) => el.form && el.name ? el.form.dataset.form + '/' + el.name : null;
  const campos = () => [...document.querySelectorAll('#tela form [name]')];
  const mexidos = campos().filter((el) => (el.tagName === 'SELECT' ? el.dataset.mexido : el.value !== el.defaultValue)).map((el) => [chaveDe(el), el.value]);
  const foco = document.activeElement && chaveDe(document.activeElement), pos = foco && document.activeElement.selectionStart, y = scrollY;
  desenhar();
  campos().forEach((el) => {
    const m = mexidos.find(([k]) => k === chaveDe(el));
    if (m) { el.value = m[1]; el.dataset.mexido = '1'; }
    if (foco && chaveDe(el) === foco) { el.focus({ preventScroll: true }); if (pos != null) el.setSelectionRange(pos, pos); }
  });
  ajustarPagamento();
  scrollTo(0, y);
}

const campo = (rotulo, nome, valor = '', modo = 'decimal') =>
  `<label>${rotulo}<input name="${nome}" value="${esc(valor)}" inputmode="${modo}" autocomplete="off"></label>`;
const opcoes = (lista, sel) => lista.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');

const telas = {
  vender() {
    const c = estado.comandas.find((x) => x.id === atual);
    if (!c) return `<h1>Vender</h1>
      <form data-form="abrir" class="cartao">${campo('Nome ou mesa (opcional)', 'nome', '', 'text')}<button class="principal">Nova comanda</button></form>
      <h2>Comandas abertas</h2>
      ${estado.comandas.map((x) => `<button class="cartao linha" style="width:100%" data-abrir="${x.id}"><span>${esc(x.nome)}</span><b>${rs(L.falta(x))}</b></button>`).join('') || '<p>Nenhuma.</p>'}`;
    const cats = [...new Set(estado.produtos.map((p) => p.categoria))];
    return `<div class="linha"><h1>${esc(c.nome)}</h1><button data-voltar>Voltar</button></div>
      ${cats.map((cat) => `<h2>${esc(cat)}</h2><div class="grade">${estado.produtos.filter((p) => p.categoria === cat).map((p) =>
        `<button data-add="${p.id}" ${p.estoque > 0 ? '' : 'disabled'}>${esc(p.nome)}<br><b>${rs(p.preco)}</b><br><small class="${p.estoque <= p.minimo ? 'baixo' : ''}">${p.estoque > 0 ? p.estoque + ' disponíveis' : 'acabou'}</small></button>`).join('')}</div>`).join('')}
      <h2>Comanda</h2>
      <div class="cartao">${c.itens.map((i, n) => `<div class="linha"><span>${i.qtd}x ${esc(i.nome)}</span><span>${rs(i.preco * i.qtd)} <button data-tirar="${n}" aria-label="Tirar um ${esc(i.nome)}">−</button></span></div>`).join('') || 'Toque num produto para adicionar.'}
      ${(c.pagos || []).map((p) => `<div class="linha"><span>Pago: ${esc(p.forma)}</span><span>− ${rs(p.valor)}</span></div>`).join('')}
      <p class="total">${L.pago(c) ? 'Falta' : 'Total'} ${rs(L.falta(c))}</p></div>
      <form data-form="pagar" class="cartao">
        <label>Pagamento<select name="forma">${[...L.FORMAS, 'Fiado'].map((f) => `<option>${f}</option>`).join('')}</select></label>
        ${campo('Quanto vai pagar agora (R$)', 'valor', dec(L.falta(c)))}
        <div class="linha"><span>Dividir por</span>${[2, 3, 4, 5].map((n) => `<button type="button" data-dividir="${n}" aria-label="Dividir por ${n}">${n}</button>`).join('')}</div>
        <div data-so="Dinheiro">${campo('Dinheiro que a pessoa entregou (R$)', 'recebido')}</div>
        <div data-so="Fiado">${campo('Nome de quem vai ficar devendo', 'cliente', '', 'text')}${campo('WhatsApp com DDD (opcional)', 'fone', '', 'tel')}
          ${estado.fiados.length ? `<div class="linha" style="justify-content:start">${estado.fiados.map((f) => `<button type="button" data-cliente="${esc(f.nome)}">${esc(f.nome)}</button>`).join('')}</div>` : ''}</div>
        <button class="principal">Receber</button></form>
      <button data-cancelar>Cancelar comanda</button>`;
  },
  fiado() {
    const devem = estado.fiados.filter((f) => L.saldo(f) > 0).sort((a, b) => L.saldo(b) - L.saldo(a));
    const cobrar = (f) => {
      const fone = f.fone.length === 10 || f.fone.length === 11 ? '55' + f.fone : f.fone;
      return 'https://wa.me/' + fone + '?text=' + encodeURIComponent(`Oi, ${f.nome}! Tudo bem? Passando para lembrar do seu fiado no espetinho: ${rs(L.saldo(f))}. Quando puder acertar, me avisa por aqui. Obrigado!`);
    };
    return `<h1>Fiado</h1><div class="cartao linha"><span>Total na rua</span><b class="total">${rs(devem.reduce((s, f) => s + L.saldo(f), 0))}</b></div>
      ${devem.map((f, n) => `<div class="cartao"><div class="linha"><b>${esc(f.nome)}</b><b>${rs(L.saldo(f))}</b></div>
        ${f.lancamentos.map((l) => `<div class="linha"><small>${new Date(l.em).toLocaleDateString('pt-BR')} · ${l.valor < 0 ? 'pagou em ' : ''}${esc(l.oque)}</small><small>${rs(l.valor)}</small></div>`).join('')}
        <p><a class="botao" target="_blank" rel="noopener" href="${esc(cobrar(f))}">Cobrar no WhatsApp</a></p>
        <form data-form="quitar${n}" data-nome="${esc(f.nome)}">${campo('Quanto pagou (R$)', 'valor', dec(L.saldo(f)))}<label>Como pagou<select name="forma">${L.FORMAS.map((x) => `<option>${x}</option>`).join('')}</select></label><button class="principal">Receber</button></form></div>`).join('') || '<p>Ninguém devendo. Para vender fiado, escolha "Fiado" no pagamento da comanda.</p>'}`;
  },
  brasa() {
    const pedidos = L.pedidosNaFila(estado), somas = {};
    estado.fila.forEach((f) => { somas[f.nome] = (somas[f.nome] || 0) + f.qtd; });
    return `<h1>Churrasqueira</h1>
      ${pedidos.length ? `<div class="cartao"><b>Para assar agora</b>${Object.entries(somas).map(([n, q]) => `<div class="linha"><span>${esc(n)}</span><b class="total">${q}</b></div>`).join('')}</div><h2>Pedidos, do mais antigo ao mais novo</h2>` : '<p>Nenhum pedido esperando.</p>'}
      ${pedidos.map((p) => { const min = Math.max(0, Math.floor((Date.now() - p.desde) / 60000)); return `<div class="cartao"><div class="linha"><b>${esc(p.comanda)}</b><span class="${min >= 15 ? 'baixo' : ''}">${min ? 'há ' + min + ' min' : 'agora'}</span></div>
        ${p.itens.map((i) => `<div class="espera">${i.qtd}x ${esc(i.nome)}</div>`).join('')}<button class="principal" data-pronto="${p.comandaId}">Pronto</button></div>`; }).join('')}`;
  },
  estoque() {
    const baixos = estado.produtos.filter((p) => p.estoque <= p.minimo);
    return `<h1>Estoque</h1>
      ${baixos.length ? `<div class="cartao baixo">Está acabando: ${baixos.map((p) => esc(p.nome) + ' (' + p.estoque + ')').join(', ')}</div>` : ''}
      <div class="cartao">${estado.produtos.map((p) => `<div class="linha"><span>${esc(p.nome)}</span><b class="${p.estoque <= p.minimo ? 'baixo' : ''}">${p.estoque}</b></div>`).join('') || 'Sem produtos. Cadastre na aba Preços.'}
      <hr>${estado.carnes.map((c) => `<div class="linha"><span>${esc(c.nome)} (${rs(c.custoKg)}/kg)</span><b>${c.kg.toLocaleString('pt-BR')} kg</b></div>`).join('')}</div>
      <h2>Comprei carne</h2>
      <form data-form="comprar" class="cartao">${campo('Qual carne', 'nome', '', 'text')}${campo('Quantos kg', 'kg')}${campo('Quanto paguei no total (R$)', 'valor')}<button class="principal">Guardar compra</button></form>
      <h2>Montei espetos</h2>
      <form data-form="montar" class="cartao">
        <label>Carne<select name="carne">${opcoes(estado.carnes)}</select></label>
        <label>Virou qual produto<select name="produto">${opcoes(estado.produtos.filter((p) => p.categoria === 'Espetos'))}</select></label>
        ${campo('Kg usados', 'kg')}${campo('Quantos espetos fiz', 'qtd', '', 'numeric')}${campo('Palito, tempero, carvão e embalagem por espeto (R$)', 'extra', '0,80')}
        <button class="principal">Guardar</button></form>
      <h2>Estragou ou sobrou e foi fora</h2>
      <form data-form="perda" class="cartao"><label>Produto<select name="produto">${opcoes(estado.produtos)}</select></label>${campo('Quantos', 'qtd', '', 'numeric')}<button>Registrar perda</button></form>`;
  },
  precos() {
    const p = estado.produtos.find((x) => x.id === editando) || {};
    return `<h1>Preços</h1>
      ${estado.produtos.map((x) => { const s = x.preco - x.custo; return `<div class="cartao linha"><div><b>${esc(x.nome)}</b><br>Custa ${rs(x.custo)}, vende ${rs(x.preco)}<br><span class="${s <= 0 ? 'baixo' : ''}">Sobra ${rs(s)} (${Math.round((s / x.preco) * 100)}%)</span></div><button data-editar="${x.id}">Editar</button></div>`; }).join('')}
      <p><small>A sobra não desconta aluguel, ajudante nem taxa da maquininha. A taxa entra no fechamento do dia.</small></p>
      <h2>Taxas da maquininha</h2>
      <form data-form="taxas" class="cartao">${['Pix', 'Débito', 'Crédito'].map((k) => campo(k + ' (%)', k, dec(estado.taxas[k] || 0))).join('')}<button class="principal">Salvar taxas</button></form>
      <h2>${p.id ? 'Editar produto' : 'Novo produto'}</h2>
      <form data-form="produto" class="cartao">${campo('Nome', 'nome', p.nome, 'text')}
        <label>Categoria<select name="categoria">${['Espetos', 'Bebidas', 'Porções'].map((c) => `<option ${c === p.categoria ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        ${campo('Preço de venda (R$)', 'preco', p.id ? dec(p.preco) : '')}${campo('Custo (R$)', 'custo', p.id ? dec(p.custo) : '')}
        ${campo('Quantidade no estoque', 'estoque', p.estoque, 'numeric')}${campo('Avisar quando chegar em', 'minimo', p.minimo, 'numeric')}
        <button class="principal">Salvar</button>${p.id ? '<button type="button" data-novo>Cancelar edição</button><button type="button" data-excluir>Excluir produto</button>' : ''}</form>`;
  },
  dia() {
    const r = L.resumo(estado);
    const linha = (a, b) => `<div class="linha"><span>${a}</span><b>${b}</b></div>`;
    return `<h1>Fechar o dia</h1>
      <div class="cartao">${linha('Vendas', r.vendas)}${linha('Total vendido', rs(r.vendido))}
      ${Object.entries(r.porForma).map(([f, v]) => linha('· ' + f, rs(v))).join('')}
      ${linha('Custo do que vendeu', rs(r.custo))}${linha('Perdas', rs(r.perdas))}${linha('Taxas da maquininha', rs(r.taxas))}${linha('Sobra (antes das outras despesas)', rs(r.sobra))}</div>
      <div class="cartao">${linha('Fiado antigo recebido hoje', rs(r.fiadoRecebido))}${linha('Dinheiro que entrou no caixa', rs(r.dinheiro))}</div>
      <button class="principal" data-fechar>Fechar o dia</button>
      <h2>Dias anteriores</h2>
      <div class="cartao">${estado.dias.slice().reverse().map((d) => linha(esc(d.data), rs(d.vendido) + ' · sobra ' + rs(d.sobra))).join('') || 'Nenhum ainda.'}</div>
      ${estado.conflitos.length ? `<h2>Para conferir</h2><div class="cartao">${estado.conflitos.map((c) => `<p><b>${esc(c.oque)}</b> às ${new Date(c.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} não foi feito.<br>${esc(c.detalhe)}</p>`).join('')}</div>` : ''}
      ${enderecos.length ? `<h2>Conectar outro celular</h2><div class="cartao">No mesmo Wi-Fi, abra este endereço no navegador do celular:${enderecos.map((u) => `<p><b class="link">${esc(u)}</b></p>`).join('')}</div>` : ''}
      <h2>Cópia dos dados</h2>
      <p><small>${EM_REDE ? 'Os dados ficam no computador da loja.' : 'Os dados ficam só neste aparelho.'} Baixe uma cópia de vez em quando.</small></p>
      <div class="cartao linha"><button data-baixar>Baixar cópia</button><label>Restaurar cópia<input type="file" id="restaurar" accept=".json"></label><button data-zerar>Começar do zero</button></div>`;
  },
};

// Mostra só os campos da forma de pagamento escolhida.
function ajustarPagamento() {
  const s = $('[data-form=pagar] [name=forma]'); if (!s) return;
  document.querySelectorAll('[data-so]').forEach((el) => { el.hidden = el.dataset.so !== s.value; });
}

function desenhar() {
  $('#tela').innerHTML = telas[aba]();
  ajustarPagamento();
  document.querySelectorAll('nav button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.aba === aba));
  const n = L.pedidosNaFila(estado).length;
  $('nav [data-aba=brasa]').textContent = 'Churrasqueira' + (n ? ' (' + n + ')' : '');
}

const nomeProduto = (id) => (estado.produtos.find((p) => p.id === id) || {}).nome || '';
const comandaAtual = () => estado.comandas.find((c) => c.id === atual);
const nomeComanda = () => (comandaAtual() || {}).nome || '';
const faltaAtual = () => (comandaAtual() ? L.falta(comandaAtual()) : 0);

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) { aba = d.aba; editando = null; desenhar(); }
  else if (d.abrir) { atual = +d.abrir; desenhar(); }
  else if ('voltar' in d) { atual = null; desenhar(); }
  else if (d.add) agir('adicionar', { comanda: atual, produto: +d.add }, nomeComanda() + ', ' + nomeProduto(+d.add));
  else if (d.tirar) { const i = estado.comandas.find((c) => c.id === atual).itens[+d.tirar]; agir('remover', { comanda: atual, produto: i.produtoId, preco: i.preco }, nomeComanda() + ', ' + i.nome); }
  else if ('cancelar' in d && confirm('Cancelar esta comanda? Os itens voltam ao estoque.')) agir('cancelar', { comanda: atual }, nomeComanda());
  else if (d.editar) { editando = +d.editar; desenhar(); $('[data-form=produto]').scrollIntoView(); }
  else if (d.pronto) agir('pronto', { comanda: +d.pronto });
  else if ('excluir' in d && confirm('Excluir este produto? As vendas já feitas continuam registradas.')) {
    const id = editando; editando = null;
    if (!agir('excluir', { id }, nomeProduto(id))) editando = id;
  }
  else if (d.dividir) $('[data-form=pagar] [name=valor]').value = dec(Math.ceil(faltaAtual() / +d.dividir));
  else if (d.cliente) $('[data-form=pagar] [name=cliente]').value = d.cliente;
  else if ('novo' in d) { editando = null; desenhar(); }
  else if ('fechar' in d && confirm(estado.fila.length ? 'Ainda há pedidos na churrasqueira. Fechar o dia limpa essa fila. Fechar mesmo assim?' : 'Fechar o dia?')) agir('fechar', { data: new Date().toLocaleDateString('pt-BR') });
  else if ('baixar' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(estado)], { type: 'application/json' }));
    a.download = 'espetinho-copia.json'; a.click(); URL.revokeObjectURL(a.href);
  } else if ('zerar' in d && confirm('Apagar TODOS os dados' + (EM_REDE ? ', em todos os aparelhos' : ' deste aparelho') + '? Não dá para desfazer.')) {
    bloqueado = false; atual = null; agir('zerar');
  }
});

document.addEventListener('change', async (ev) => {
  if (ev.target.tagName === 'SELECT') { ev.target.dataset.mexido = '1'; ajustarPagamento(); }
  if (ev.target.id !== 'restaurar' || !ev.target.files[0]) return;
  try {
    const novo = L.validar(JSON.parse(await ev.target.files[0].text()));
    if (!confirm('Trocar os dados atuais pelos da cópia?')) return;
    bloqueado = false; atual = null; agir('restaurar', { dados: novo });
  } catch (erro) { avisar('Essa cópia não pôde ser lida.'); }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f));
  const acoes = {
    abrir: () => { const id = agir('abrir', { nome: v.nome, novoId: novoId() }, v.nome); if (id) { atual = id; desenhar(); } },
    pagar: () => {
      const id = atual, valor = cent(v.valor), a = { comanda: id, forma: v.forma, valor, recebido: cent(v.recebido) || 0, total: faltaAtual() };
      if (v.forma === 'Fiado') a.cliente = { nome: v.cliente, fone: v.fone };
      const t = agir('pagar', a, nomeComanda() + ', ' + rs(valor || 0) + ' em ' + v.forma);
      if (t === undefined) return;
      const resta = faltaAtual();
      if (!resta) { atual = null; desenhar(); }
      avisar((v.forma === 'Fiado' ? 'Anotado no fiado.' : 'Recebido!') + (t > 0 && t !== true ? ' Troco: ' + rs(t) + '.' : '') + (resta ? ' Ainda falta ' + rs(resta) + '.' : ''));
    },
    quitar: () => { if (agir('quitar', { nome: f.dataset.nome, valor: cent(v.valor), forma: v.forma }, f.dataset.nome)) avisar('Recebido de ' + f.dataset.nome + '.'); },
    taxas: () => { if (agir('taxas', { Pix: cent(v.Pix), 'Débito': cent(v['Débito']), 'Crédito': cent(v['Crédito']) })) avisar('Taxas salvas.'); },
    comprar: () => agir('comprar', { nome: v.nome, kg: num(v.kg), valor: cent(v.valor), novoId: novoId() }, v.nome),
    montar: () => { const u = agir('montar', { carne: +v.carne, produto: +v.produto, kg: num(v.kg), qtd: num(v.qtd), extra: cent(v.extra) }, nomeProduto(+v.produto)); if (u !== undefined) avisar('Guardado. Cada espeto saiu por ' + rs(u) + '.'); },
    perda: () => agir('perder', { produto: +v.produto, qtd: num(v.qtd) }, nomeProduto(+v.produto)),
    produto: () => { const antes = editando; editando = null; const p = estado.produtos.find((x) => x.id === antes), dados = { nome: v.nome, categoria: v.categoria, preco: cent(v.preco), custo: cent(v.custo), minimo: num(v.minimo) };
      if (!agir('produto', p ? { ...dados, id: antes, ajuste: num(v.estoque) - p.estoque } : { ...dados, novoId: novoId(), estoque: num(v.estoque) }, v.nome)) editando = antes; },
  };
  (f.dataset.nome ? acoes.quitar : acoes[f.dataset.form])();
});

carregar();
desenhar();
setInterval(() => { if (aba === 'brasa') desenhar(); }, 30000); // atualiza os minutos de espera
if (EM_REDE) { sincronizar(); setInterval(sincronizar, 2000); addEventListener('online', sincronizar); }
