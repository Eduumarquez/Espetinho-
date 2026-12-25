// Telas. As regras ficam em logica.js.
const CHAVE = 'espetinho-v1';
const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const rs = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (t) => { t = String(t).trim(); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.'); return t === '' ? NaN : Number(t); };
const cent = (t) => Math.round(num(t) * 100);
const dec = (c) => (c / 100).toFixed(2).replace('.', ',');

let estado, aba = 'vender', atual = null, editando = null, bloqueado = false;

function carregar() {
  try {
    const salvo = localStorage.getItem(CHAVE);
    estado = salvo ? L.validar(JSON.parse(salvo)) : L.exemplo();
  } catch (erro) {
    bloqueado = true; // não sobrescreve dados que não conseguimos ler
    estado = L.vazio();
    avisar('Não consegui ler os dados salvos. Nada será gravado até você restaurar uma cópia ou começar do zero.');
  }
}

function avisar(msg) {
  const a = $('#aviso'); a.textContent = msg; a.hidden = false;
  clearTimeout(avisar.t); avisar.t = setTimeout(() => (a.hidden = true), 5000);
}

// Aplica a mudança numa cópia: se der erro, nada muda.
function mudar(fn) {
  if (bloqueado) return avisar('Os dados salvos estão com problema. Vá em "Fechar o dia" e restaure uma cópia.');
  try {
    const copia = JSON.parse(JSON.stringify(estado));
    const r = fn(copia);
    localStorage.setItem(CHAVE, JSON.stringify(copia));
    estado = copia; desenhar();
    return r === undefined ? true : r;
  } catch (erro) {
    avisar(erro.name === 'QuotaExceededError' ? 'Sem espaço no aparelho. Nada foi salvo.' : erro.message);
  }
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
      ${estado.comandas.map((x) => `<button class="cartao linha" style="width:100%" data-abrir="${x.id}"><span>${esc(x.nome)}</span><b>${rs(L.total(x))}</b></button>`).join('') || '<p>Nenhuma.</p>'}`;
    const cats = [...new Set(estado.produtos.map((p) => p.categoria))];
    return `<div class="linha"><h1>${esc(c.nome)}</h1><button data-voltar>Voltar</button></div>
      ${cats.map((cat) => `<h2>${esc(cat)}</h2><div class="grade">${estado.produtos.filter((p) => p.categoria === cat).map((p) =>
        `<button data-add="${p.id}" ${p.estoque ? '' : 'disabled'}>${esc(p.nome)}<br><b>${rs(p.preco)}</b><br><small class="${p.estoque <= p.minimo ? 'baixo' : ''}">${p.estoque ? p.estoque + ' disponíveis' : 'acabou'}</small></button>`).join('')}</div>`).join('')}
      <h2>Comanda</h2>
      <div class="cartao">${c.itens.map((i, n) => `<div class="linha"><span>${i.qtd}x ${esc(i.nome)}</span><span>${rs(i.preco * i.qtd)} <button data-tirar="${n}" aria-label="Tirar um ${esc(i.nome)}">−</button></span></div>`).join('') || 'Toque num produto para adicionar.'}
      <p class="total">Total ${rs(L.total(c))}</p></div>
      <form data-form="pagar" class="cartao">
        <label>Pagamento<select name="forma"><option>Pix</option><option>Cartão</option><option>Dinheiro</option></select></label>
        ${campo('Valor recebido (só para dinheiro)', 'recebido')}
        <button class="principal">Receber</button></form>
      <button data-cancelar>Cancelar comanda</button>`;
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
      <p><small>A sobra não desconta aluguel, ajudante nem taxa da maquininha.</small></p>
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
      ${linha('Custo do que vendeu', rs(r.custo))}${linha('Perdas', rs(r.perdas))}${linha('Sobra (antes das outras despesas)', rs(r.sobra))}</div>
      <button class="principal" data-fechar>Fechar o dia</button>
      <h2>Dias anteriores</h2>
      <div class="cartao">${estado.dias.slice().reverse().map((d) => linha(esc(d.data), rs(d.vendido) + ' · sobra ' + rs(d.sobra))).join('') || 'Nenhum ainda.'}</div>
      <h2>Cópia dos dados</h2>
      <p><small>Os dados ficam só neste aparelho. Baixe uma cópia de vez em quando.</small></p>
      <div class="cartao linha"><button data-baixar>Baixar cópia</button><label>Restaurar cópia<input type="file" id="restaurar" accept=".json"></label><button data-zerar>Começar do zero</button></div>`;
  },
};

function desenhar() {
  $('#tela').innerHTML = telas[aba]();
  document.querySelectorAll('nav button').forEach((b) => b.toggleAttribute('aria-current', b.dataset.aba === aba));
  const n = L.pedidosNaFila(estado).length;
  $('nav [data-aba=brasa]').textContent = 'Churrasqueira' + (n ? ' (' + n + ')' : '');
}

document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) { aba = d.aba; editando = null; desenhar(); }
  else if (d.abrir) { atual = +d.abrir; desenhar(); }
  else if ('voltar' in d) { atual = null; desenhar(); }
  else if (d.add) mudar((e) => L.adicionar(e, atual, +d.add));
  else if (d.tirar) mudar((e) => L.remover(e, atual, +d.tirar));
  else if ('cancelar' in d && confirm('Cancelar esta comanda? Os itens voltam ao estoque.')) mudar((e) => L.cancelar(e, atual));
  else if (d.editar) { editando = +d.editar; desenhar(); $('[data-form=produto]').scrollIntoView(); }
  else if (d.pronto) mudar((e) => L.pronto(e, +d.pronto));
  else if ('excluir' in d && confirm('Excluir este produto? As vendas já feitas continuam registradas.')) {
    const id = editando; editando = null;
    if (!mudar((e) => L.excluirProduto(e, id))) editando = id;
  }
  else if ('novo' in d) { editando = null; desenhar(); }
  else if ('fechar' in d && confirm(estado.fila.length ? 'Ainda há pedidos na churrasqueira. Fechar o dia limpa essa fila. Fechar mesmo assim?' : 'Fechar o dia?')) mudar((e) => L.fecharDia(e, new Date().toLocaleDateString('pt-BR')));
  else if ('baixar' in d) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([localStorage.getItem(CHAVE) || JSON.stringify(estado)], { type: 'application/json' }));
    a.download = 'espetinho-copia.json'; a.click(); URL.revokeObjectURL(a.href);
  } else if ('zerar' in d && confirm('Apagar TODOS os dados deste aparelho? Não dá para desfazer.')) {
    bloqueado = false; atual = null; mudar((e) => Object.assign(e, L.vazio()));
  }
});

document.addEventListener('change', async (ev) => {
  if (ev.target.id !== 'restaurar' || !ev.target.files[0]) return;
  try {
    const novo = L.validar(JSON.parse(await ev.target.files[0].text()));
    if (!confirm('Trocar os dados atuais pelos da cópia?')) return;
    bloqueado = false; atual = null; mudar((e) => Object.assign(e, novo));
  } catch (erro) { avisar('Essa cópia não pôde ser lida.'); }
});

document.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const f = ev.target, v = Object.fromEntries(new FormData(f));
  const acoes = {
    abrir: () => { const id = mudar((e) => L.abrirComanda(e, v.nome)); if (id) { atual = id; desenhar(); } },
    pagar: () => { const t = mudar((e) => L.pagar(e, atual, v.forma, cent(v.recebido))); if (t !== undefined) { atual = null; desenhar(); avisar('Pago!' + (t > 0 && t !== true ? ' Troco: ' + rs(t) : '')); } },
    comprar: () => mudar((e) => L.comprarCarne(e, v.nome, num(v.kg), cent(v.valor))),
    montar: () => { const u = mudar((e) => L.montar(e, +v.carne, +v.produto, num(v.kg), num(v.qtd), cent(v.extra))); if (u !== undefined) avisar('Guardado. Cada espeto saiu por ' + rs(u) + '.'); },
    perda: () => mudar((e) => L.perder(e, +v.produto, num(v.qtd))),
    produto: () => { const antes = editando; editando = null; if (!mudar((e) => L.salvarProduto(e, { id: antes, nome: v.nome, categoria: v.categoria, preco: cent(v.preco), custo: cent(v.custo), estoque: num(v.estoque), minimo: num(v.minimo) }))) editando = antes; },
  };
  acoes[f.dataset.form]();
});

carregar();
desenhar();
setInterval(() => { if (aba === 'brasa') desenhar(); }, 30000); // atualiza os minutos de espera
