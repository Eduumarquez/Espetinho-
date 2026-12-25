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
