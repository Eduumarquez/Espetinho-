// Regras do sistema, sem tela. Dinheiro sempre em centavos.
(function (raiz) {
  const falha = (msg) => { throw new Error(msg); };
  const positivo = (n, campo) => (Number.isFinite(n) && n > 0 ? n : falha(campo + ' precisa ser maior que zero.'));
  const naoNegativo = (n, campo) => (Number.isFinite(n) && n >= 0 ? n : falha(campo + ' não pode ser negativo nem ficar vazio.'));
  const inteiro = (n, campo) => (Number.isInteger(positivo(n, campo)) ? n : falha(campo + ' precisa ser um número inteiro.'));
  const produto = (e, id) => e.produtos.find((p) => p.id === id) || falha('Produto não encontrado.');
  const comanda = (e, id) => e.comandas.find((c) => c.id === id) || falha('Comanda não encontrada.');
  const total = (c) => c.itens.reduce((s, i) => s + i.preco * i.qtd, 0);

  const vazio = () => ({ versao: 1, produtos: [], carnes: [], comandas: [], vendas: [], perdas: [], dias: [], fila: [], seq: 1 });

  function exemplo() {
    const e = vazio();
    const p = (nome, categoria, preco, custo, estoque, minimo) =>
      e.produtos.push({ id: e.seq++, nome, categoria, preco, custo, estoque, minimo });
    p('Espeto de carne', 'Espetos', 800, 480, 40, 10);
    p('Espeto de frango', 'Espetos', 700, 320, 30, 10);
    p('Espeto de linguiça', 'Espetos', 700, 300, 8, 10);
    p('Refrigerante lata', 'Bebidas', 600, 320, 24, 6);
    p('Água', 'Bebidas', 300, 120, 24, 6);
    p('Porção de mandioca', 'Porções', 1200, 500, 10, 3);
    e.carnes.push({ id: e.seq++, nome: 'Carne bovina', kg: 5, custoKg: 4000 });
    e.carnes.push({ id: e.seq++, nome: 'Frango', kg: 4, custoKg: 2000 });
    return e;
  }

  function salvarProduto(e, d) {
    const nome = String(d.nome || '').trim() || falha('Dê um nome ao produto.');
    positivo(d.preco, 'Preço de venda'); naoNegativo(d.custo, 'Custo'); naoNegativo(d.minimo, 'Mínimo');
    if (!Number.isInteger(d.estoque) || d.estoque < 0) falha('Estoque precisa ser um número inteiro, zero ou mais.');
    const dados = { nome, categoria: d.categoria, preco: d.preco, custo: d.custo, estoque: d.estoque, minimo: d.minimo };
    if (d.id) Object.assign(produto(e, d.id), dados);
    else e.produtos.push({ id: e.seq++, ...dados });
  }

  function excluirProduto(e, id) {
    const p = produto(e, id);
    if (e.comandas.some((c) => c.itens.some((i) => i.produtoId === id))) falha(p.nome + ' está numa comanda aberta. Receba ou cancele antes.');
    e.produtos = e.produtos.filter((x) => x !== p);
  }

  function comprarCarne(e, nome, kg, valorPago) {
    nome = String(nome || '').trim() || falha('Diga qual é a carne.');
    positivo(kg, 'Quantidade em kg'); positivo(valorPago, 'Valor pago');
    let c = e.carnes.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
    if (!c) e.carnes.push((c = { id: e.seq++, nome, kg: 0, custoKg: 0 }));
    c.custoKg = Math.round((c.kg * c.custoKg + valorPago) / (c.kg + kg));
    c.kg = Math.round((c.kg + kg) * 1000) / 1000;
  }

  // "Usei X kg e fiz N espetos": baixa a carne e calcula o custo de cada um.
  function montar(e, carneId, produtoId, kg, qtd, extra) {
    const c = e.carnes.find((x) => x.id === carneId) || falha('Escolha a carne.');
    const p = produto(e, produtoId);
    positivo(kg, 'Quantidade em kg'); inteiro(qtd, 'Quantidade de espetos'); naoNegativo(extra, 'Custo extra');
    if (kg > c.kg + 1e-9) falha('Só há ' + c.kg + ' kg de ' + c.nome + '.');
    const unitario = (kg * c.custoKg) / qtd + extra;
    // média entre os espetos que já estavam prontos e os novos
    p.custo = Math.round((p.estoque * p.custo + qtd * unitario) / (p.estoque + qtd));
    p.estoque += qtd;
    c.kg = Math.round((c.kg - kg) * 1000) / 1000;
    return Math.round(unitario);
  }

  function abrirComanda(e, nome) {
    const c = { id: e.seq++, nome: String(nome || '').trim() || 'Balcão ' + e.seq, itens: [] };
    e.comandas.push(c);
    return c.id;
  }

  // O estoque é reservado quando o item entra na comanda.
  function adicionar(e, comandaId, produtoId, agora = Date.now()) {
    const c = comanda(e, comandaId), p = produto(e, produtoId);
    if (p.estoque < 1) falha(p.nome + ' acabou.');
    let i = c.itens.find((x) => x.produtoId === p.id && x.preco === p.preco && x.custo === p.custo);
    if (!i) c.itens.push((i = { produtoId: p.id, nome: p.nome, preco: p.preco, custo: p.custo, qtd: 0 }));
    i.qtd++; p.estoque--;
    if (p.categoria === 'Bebidas') return; // bebida não passa pela churrasqueira
    const f = e.fila.find((x) => x.comandaId === c.id && x.produtoId === p.id);
    if (f) f.qtd++;
    else e.fila.push({ comandaId: c.id, comanda: c.nome, produtoId: p.id, nome: p.nome, qtd: 1, desde: agora });
  }

  function remover(e, comandaId, indice) {
    const c = comanda(e, comandaId), i = c.itens[indice] || falha('Item não encontrado.');
    i.qtd--; produto(e, i.produtoId).estoque++;
    if (!i.qtd) c.itens.splice(indice, 1);
    // A fila nunca pede mais do que a comanda ainda tem.
    const resta = c.itens.reduce((s, x) => s + (x.produtoId === i.produtoId ? x.qtd : 0), 0);
    const f = e.fila.find((x) => x.comandaId === c.id && x.produtoId === i.produtoId);
    if (f && f.qtd > resta) f.qtd = resta;
    e.fila = e.fila.filter((x) => x.qtd > 0);
  }

  // A fila é separada da comanda: quem paga antes continua esperando o espeto.
  function pedidosNaFila(e) {
    const pedidos = [];
    e.fila.forEach((f) => {
      let p = pedidos.find((x) => x.comandaId === f.comandaId);
      if (!p) pedidos.push((p = { comandaId: f.comandaId, comanda: f.comanda, desde: f.desde, itens: [] }));
      p.itens.push(f);
    });
    return pedidos.sort((a, b) => a.desde - b.desde);
  }

  function pronto(e, comandaId) {
    if (!e.fila.some((f) => f.comandaId === comandaId)) falha('Esse pedido já saiu da fila.');
    e.fila = e.fila.filter((f) => f.comandaId !== comandaId);
  }

  function cancelar(e, comandaId) {
    const c = comanda(e, comandaId);
    c.itens.forEach((i) => { produto(e, i.produtoId).estoque += i.qtd; });
    e.comandas = e.comandas.filter((x) => x !== c);
    e.fila = e.fila.filter((f) => f.comandaId !== c.id);
  }

  function pagar(e, comandaId, forma, recebido) {
    const c = comanda(e, comandaId), valor = total(c);
    if (!valor) falha('A comanda está vazia.');
    if (!['Pix', 'Cartão', 'Dinheiro'].includes(forma)) falha('Escolha a forma de pagamento.');
    let troco = 0;
    if (forma === 'Dinheiro') {
      if (!(recebido >= valor)) falha('O valor recebido é menor que o total.');
      troco = recebido - valor;
    }
    const custo = c.itens.reduce((s, i) => s + i.custo * i.qtd, 0);
    e.vendas.push({ nome: c.nome, itens: c.itens, total: valor, custo, forma });
    e.comandas = e.comandas.filter((x) => x !== c);
    return troco;
  }

  function perder(e, produtoId, qtd) {
    const p = produto(e, produtoId);
    inteiro(qtd, 'Quantidade perdida');
    if (qtd > p.estoque) falha('Só há ' + p.estoque + ' no estoque.');
    p.estoque -= qtd;
    e.perdas.push({ nome: p.nome, qtd, custo: p.custo * qtd });
  }

  function resumo(e) {
    const soma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);
    const porForma = {};
    e.vendas.forEach((v) => { porForma[v.forma] = (porForma[v.forma] || 0) + v.total; });
    const vendido = soma(e.vendas, (v) => v.total), custo = soma(e.vendas, (v) => v.custo), perdas = soma(e.perdas, (p) => p.custo);
    return { vendas: e.vendas.length, vendido, custo, perdas, sobra: vendido - custo - perdas, porForma };
  }

  function fecharDia(e, data) {
    if (e.comandas.length) falha('Há comandas abertas. Receba ou cancele antes de fechar o dia.');
    if (!e.vendas.length && !e.perdas.length) falha('Não há nada para fechar.');
    e.dias.push({ data, ...resumo(e), detalhe: { vendas: e.vendas, perdas: e.perdas } });
    e.vendas = []; e.perdas = []; e.fila = [];
  }

  function validar(e) {
    const listas = ['produtos', 'carnes', 'comandas', 'vendas', 'perdas', 'dias'];
    if (!e || e.versao !== 1 || !listas.every((k) => Array.isArray(e[k]))) falha('Arquivo de dados inválido.');
    if (!Array.isArray(e.fila)) e.fila = []; // dados salvos antes da churrasqueira
    return e;
  }

  const api = { vazio, exemplo, salvarProduto, excluirProduto, pedidosNaFila, pronto, comprarCarne, montar, abrirComanda, adicionar, remover, cancelar, pagar, perder, resumo, fecharDia, total, validar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.L = api;
})(this);
