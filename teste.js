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
  assert.throws(() => L.fecharDia(e, 'hoje'), /comandas abertas/);
  assert.throws(() => L.pagar(e, id, 'Dinheiro', 1000), /menor/);
  assert.throws(() => L.pagar(e, id, 'Dinheiro', NaN), /menor/);
  assert.equal(L.pagar(e, id, 'Dinheiro', 2000), 400);
  L.perder(e, p.id, 1);
  assert.equal(p.estoque, 37);
  assert.deepEqual(L.resumo(e), { vendas: 1, vendido: 1600, custo: 960, perdas: 480, sobra: 160, porForma: { Dinheiro: 1600 } });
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
  assert.throws(() => L.excluirProduto(e, p.id), /comanda aberta/);
  L.cancelar(e, id);
  L.excluirProduto(e, p.id);
  assert.equal(e.produtos.length, 5);
});
