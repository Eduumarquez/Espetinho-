const test = require('node:test');
const assert = require('node:assert');
const L = require('./logica.js');

test('montar espetos calcula custo e baixa a carne', () => {
  const e = L.vazio();
  L.salvarProduto(e, { nome: 'Carne', categoria: 'Espetos', preco: 800, custo: 0, estoque: 0, minimo: 5 });
  L.comprarCarne(e, 'Bovina', 5, 20000);
  assert.equal(L.montar(e, e.carnes[0].id, e.produtos[0].id, 5, 50, 80), 480);
  assert.equal(e.produtos[0].estoque, 50);
  assert.equal(e.carnes[0].kg, 0);
  assert.throws(() => L.montar(e, e.carnes[0].id, e.produtos[0].id, 1, 10, 0), /Só há/);
});

test('venda, troco, perdas e fechamento', () => {
  const e = L.exemplo(), id = L.abrirComanda(e, 'Mesa 1'), p = e.produtos[0];
  L.adicionar(e, id, p.id); L.adicionar(e, id, p.id);
  assert.throws(() => L.fecharDia(e, 'hoje'), /sem pagamento/);
  assert.throws(() => L.pagar(e, id, 'Dinheiro', 1000), /menor/);
  assert.throws(() => L.pagar(e, id, 'Dinheiro', NaN), /menor/);
  assert.equal(L.pagar(e, id, 'Dinheiro', 2000), 400);
  L.perder(e, p.id, 1);
  assert.equal(p.estoque, 37);
  assert.deepEqual(L.resumo(e), { vendas: 1, vendido: 1600, custo: 960, perdas: 480, taxas: 0, sobra: 160, porForma: { Dinheiro: 1600 }, fiadoRecebido: 0, dinheiro: 1600 });
  L.fecharDia(e, 'hoje');
  assert.equal(e.vendas.length, 0);
  assert.equal(e.dias[0].sobra, 160);
});

test('estoque esgotado, cancelamento e entradas inválidas', () => {
  const e = L.exemplo(), id = L.abrirComanda(e), p = e.produtos[0];
  p.estoque = 1;
  L.adicionar(e, id, p.id);
  assert.throws(() => L.adicionar(e, id, p.id), /acabou/);
  L.cancelar(e, id);
  assert.equal(p.estoque, 1);
  assert.throws(() => L.comprarCarne(e, 'x', -1, 100));
  assert.throws(() => L.salvarProduto(e, { nome: 'x', preco: NaN, custo: 0, estoque: 0, minimo: 0 }));
  assert.throws(() => L.perder(e, p.id, 1.5));
  assert.throws(() => L.validar({}));
});

test('churrasqueira: fila, pagamento antecipado, retirada e dados antigos', () => {
  const e = L.exemplo(), [carne, frango, , refri] = e.produtos;
  const a = L.abrirComanda(e, 'Mesa 1'), b = L.abrirComanda(e, 'Mesa 2');
  L.adicionar(e, a, carne.id, 1); L.adicionar(e, a, carne.id, 2); L.adicionar(e, a, refri.id, 2);
  L.adicionar(e, b, frango.id, 3);
  assert.deepEqual(L.pedidosNaFila(e).map((p) => [p.comanda, p.itens.length, p.itens[0].qtd]), [['Mesa 1', 1, 2], ['Mesa 2', 1, 1]]);
  L.remover(e, a, 0);
  assert.equal(e.fila[0].qtd, 1);
  L.pagar(e, a, 'Pix');
  assert.equal(L.pedidosNaFila(e).length, 2);
  L.cancelar(e, b);
  assert.equal(L.pedidosNaFila(e).length, 1);
  L.pronto(e, a);
  assert.throws(() => L.pronto(e, a), /já saiu/);
  e.fila.push({ comandaId: 99, qtd: 1 });
  L.fecharDia(e, 'hoje');
  assert.equal(e.fila.length, 0);
  const antigo = L.exemplo(); delete antigo.fila;
  assert.deepEqual(L.validar(antigo).fila, []);
});

test('excluir produto só fora de comanda aberta', () => {
  const e = L.exemplo(), p = e.produtos[0], id = L.abrirComanda(e);
  L.adicionar(e, id, p.id);
  assert.throws(() => L.excluirProduto(e, p.id), /sem pagamento/);
  L.cancelar(e, id);
  L.excluirProduto(e, p.id);
  assert.equal(e.produtos.length, 5);
});

test('dois aparelhos: mesma ordem dá o mesmo resultado e nada se perde', () => {
  const op = (id, tipo, a) => ({ id, tipo, a, em: 1 });
  const base = L.exemplo(), p = base.produtos[0];
  p.estoque = 1;
  const ops = [
    op('1', 'abrir', { nome: 'A', novoId: 1001 }), op('2', 'abrir', { nome: 'B', novoId: 1002 }),
    op('3', 'adicionar', { comanda: 1001, produto: p.id }), op('4', 'adicionar', { comanda: 1002, produto: p.id }),
    op('5', 'pagar', { comanda: 1001, forma: 'Pix', recebido: 0, total: 800 }),
    op('6', 'pagar', { comanda: 1001, forma: 'Pix', recebido: 0, total: 800 }), // cobrada duas vezes
    op('7', 'produto', { id: p.id, nome: p.nome, categoria: p.categoria, preco: 900, custo: 480, minimo: 10, ajuste: 10 }),
    op('8', 'pagar', { comanda: 1002, forma: 'Pix', recebido: 0, total: 700 }), // total mudou
  ];
  const rodar = () => ops.reduce((e, o) => L.repetir(e, o), JSON.parse(JSON.stringify(base)));
  const e = rodar();
  assert.deepEqual(e, rodar());
  assert.equal(e.produtos[0].estoque, 9); // 1 - 2 vendidos + 10
  assert.equal(e.vendas.length, 1);
  assert.deepEqual(e.conflitos.map((c) => c.id), ['6', '8']);
  assert.equal(e.comandas.length, 1);
  assert.throws(() => L.executar(e, op('9', 'constructor', {}), true), /desconhecida/);
});

test('conta dividida, taxa da maquininha e fiado', () => {
  const e = L.exemplo(), p = e.produtos[0], id = L.abrirComanda(e, 'Mesa 1');
  L.salvarTaxas(e, { Pix: 0, 'Débito': 150, 'Crédito': 400 });
  for (let i = 0; i < 4; i++) L.adicionar(e, id, p.id); // 32,00
  L.pagar(e, id, 'Crédito', 0, 1000);
  assert.equal(L.falta(e.comandas[0]), 2200);
  assert.throws(() => L.cancelar(e, id), /já foi paga/);
  L.remover(e, id, 0); L.remover(e, id, 0); // 16,00
  assert.throws(() => L.remover(e, id, 0), /já foi paga/);
  assert.throws(() => L.pagar(e, id, 'Pix', 0, 601), /menos que isso/);
  assert.throws(() => L.pagar(e, id, 'Fiado', 0, 600, { nome: ' ' }), /nome/);
  L.pagar(e, id, 'Fiado', 0, 600, { nome: 'João', fone: '(27) 99999-0000' }, 1);
  assert.equal(e.comandas.length, 0);
  assert.equal(e.fiados[0].fone, '27999990000');
  let r = L.resumo(e);
  assert.deepEqual([r.vendido, r.taxas, r.sobra], [1600, 40, 600]);
  assert.throws(() => L.receberFiado(e, 'joão', 601, 'Pix', 2), /deve menos/);
  L.receberFiado(e, 'joão', 600, 'Dinheiro', 2);
  r = L.resumo(e);
  assert.deepEqual([r.vendido, r.fiadoRecebido, r.dinheiro, L.saldo(e.fiados[0])], [1600, 600, 600, 0]);
  L.fecharDia(e, 'hoje');
  assert.equal(e.recebidos.length, 0);
});

test('registros feitos antes desta versão continuam valendo', () => {
  const e = L.exemplo(); delete e.fiados; delete e.recebidos; delete e.taxas; L.validar(e);
  e.vendas.push({ nome: 'x', itens: [], total: 500, custo: 100, forma: 'Pix' });
  const id = L.abrirComanda(e, 'A'); L.adicionar(e, id, e.produtos[0].id);
  const n = L.repetir(e, { id: 'v', tipo: 'pagar', em: 1, a: { comanda: id, forma: 'Cartão', recebido: 0, total: 800 } });
  assert.equal(n.conflitos.length, 0);
  assert.deepEqual(L.resumo(n).porForma, { Pix: 500, 'Cartão': 800 });
});

test('desfazer o Pronto devolve o pedido para a fila', () => {
  const e = L.exemplo(), id = L.abrirComanda(e, 'A'), p = e.produtos[0];
  L.adicionar(e, id, p.id, 5); L.adicionar(e, id, p.id, 6);
  const itens = JSON.parse(JSON.stringify(e.fila));
  L.pronto(e, id); L.adicionar(e, id, p.id, 9);
  L.executar(e, { tipo: 'refila', a: { itens } });
  assert.deepEqual([e.fila.length, e.fila[0].qtd, e.fila[0].desde], [1, 3, 5]);
});

test('dados da espetaria', () => {
  const e = L.exemplo(), logo = 'data:image/png;base64,AAAA';
  L.salvarLoja(e, { nome: ' Brasa Boa ', mesas: 20, logo });
  L.salvarLoja(e, { nome: 'Brasa Boa', mesas: 0 });
  assert.deepEqual(e.loja, { nome: 'Brasa Boa', mesas: 0, logo });
  L.salvarLoja(e, { nome: '', mesas: 5, logo: '' });
  assert.equal(e.loja.logo, '');
  assert.throws(() => L.salvarLoja(e, { nome: 'x', mesas: 101 }), /mesas/);
  assert.throws(() => L.salvarLoja(e, { nome: 'x', mesas: 5, logo: 'https://site/x.png' }), /logo/);
  const antigo = L.exemplo(); delete antigo.loja;
  assert.equal(L.validar(antigo).loja.mesas, 12);
});

test('fechamento leve, sugestão de produção e exemplos', () => {
  let e = L.exemplo(), n = 0; const p = e.produtos[0].id;
  const op = (tipo, a, em) => { e = L.repetir(e, { id: 'x' + ++n, tipo, a, em }); };
  const dia = (em, q) => {
    op('produto', { ...e.produtos[0], ajuste: q }, em); op('abrir', { nome: 'M', novoId: 5000 + n }, em);
    const c = e.comandas[0].id; for (let i = 0; i < q; i++) op('adicionar', { comanda: c, produto: p }, em);
    op('pagar', { comanda: c, forma: 'Pix', recebido: 0, total: L.falta(e.comandas[0]) }, em); op('fechar', { data: 'd' }, em);
  };
  const sexta = +new Date(2026, 11, 4, 23), D = 86400000;
  dia(sexta, 10); dia(sexta + D + 3 * 3600000, 30); // sábado, fechado às 2h de domingo
  for (let i = 2; i < 7; i++) dia(sexta + i * D, 5);
  dia(sexta + 7 * D, 20);
  assert.equal(e.conflitos.length, 0);
  let s = L.sugestao(e, 5);
  assert.deepEqual([s.dias, s.mesmoDia, s.produtos[0].media, s.produtos[0].tem, s.produtos[0].faltam], [2, true, 15, 40, 0]);
  s = L.sugestao({ ...e, produtos: [{ ...e.produtos[0], estoque: 3 }] }, 6);
  assert.deepEqual([s.dias, s.produtos[0].media, s.produtos[0].faltam], [1, 30, 30]);
  assert.deepEqual([e.dias.length, e.dias.filter((d) => d.detalhe).length, e.dias[0].itens[p]], [8, 7, 10]);
  assert.equal(L.sugestao(L.exemplo(), 5).produtos.length, 0);
  const x = L.exemplo(); x.produtos[1].preco = 999; L.tirarExemplos(x);
  assert.deepEqual([x.produtos.length, x.carnes.length], [1, 0]);
});

test('repetir uma ação nunca mexe no estado anterior', () => {
  const e = L.exemplo(), antes = JSON.stringify(e);
  const f = L.repetir(L.repetir(e, { id: 'a', tipo: 'abrir', a: { novoId: 77 }, em: 1 }), { id: 'b', tipo: 'adicionar', a: { comanda: 77, produto: 1 }, em: 1 });
  const g = JSON.stringify(f);
  L.repetir(f, { id: 'c', tipo: 'pagar', a: { comanda: 77, forma: 'Pix', total: 800, recebido: 0 }, em: 1 });
  L.repetir(f, { id: 'd', tipo: 'pagar', a: { comanda: 1, forma: 'Pix', total: 1 }, em: 1 });
  assert.equal(JSON.stringify(e), antes); assert.equal(JSON.stringify(f), g);
});

test('rodada, troca de mesa e recado', () => {
  const e = L.exemplo(), [a, b] = e.produtos, id = L.abrirComanda(e, 'Mesa 1'), M = 60000;
  L.adicionar(e, id, a.id, 0); L.adicionar(e, id, b.id, 2 * M); L.adicionar(e, id, a.id, 4 * M);
  assert.deepEqual(e.comandas[0].rodada.itens, { [a.id]: 2, [b.id]: 1 });
  L.adicionar(e, id, b.id, 20 * M); L.adicionar(e, id, b.id, 20 * M); L.remover(e, id, 1);
  assert.deepEqual(e.comandas[0].rodada.itens, { [b.id]: 1 });
  const outra = L.abrirComanda(e, 'Mesa 2');
  assert.throws(() => L.renomear(e, id, 'mesa 2'), /já tem/);
  L.renomear(e, id, 'Mesa 9');
  assert.equal(L.pedidosNaFila(e)[0].comanda, 'Mesa 9');
  assert.throws(() => L.deixarRecado(e, outra, 'x'), /nada na brasa/);
  L.deixarRecado(e, id, ' Mal passado ');
  assert.equal(L.pedidosNaFila(e)[0].recado, 'Mal passado');
  L.pronto(e, id);
  assert.deepEqual(e.recados, {});
});
