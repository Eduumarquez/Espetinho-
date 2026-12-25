// Regras do sistema, sem tela. Dinheiro sempre em centavos.
(function (raiz) {
  const falha = (msg) => { throw new Error(msg); };
  const positivo = (n, campo) => (Number.isFinite(n) && n > 0 ? n : falha(campo + ' precisa ser maior que zero.'));
  const naoNegativo = (n, campo) => (Number.isFinite(n) && n >= 0 ? n : falha(campo + ' não pode ser negativo nem ficar vazio.'));
  const inteiro = (n, campo) => (Number.isInteger(positivo(n, campo)) ? n : falha(campo + ' precisa ser um número inteiro.'));
  const produto = (e, id) => e.produtos.find((p) => p.id === id) || falha('Produto não encontrado.');
  const comanda = (e, id) => e.comandas.find((c) => c.id === id) || falha('Esse pedido já foi pago ou cancelado.');
  const total = (c) => c.itens.reduce((s, i) => s + i.preco * i.qtd, 0);

  const vazio = () => ({ versao: 1, produtos: [], carnes: [], comandas: [], vendas: [], perdas: [], dias: [], fila: [], conflitos: [], fiados: [], recebidos: [], taxas: {}, recados: {}, loja: { nome: '', logo: '', mesas: 12 }, seq: 1 });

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

  // forca = repetir algo que já aconteceu em outro aparelho: o estoque pode ficar negativo, a venda não se perde.
  function salvarProduto(e, d, forca) {
    const nome = String(d.nome || '').trim() || falha('Dê um nome ao produto.');
    positivo(d.preco, 'Preço de venda'); naoNegativo(d.custo, 'Custo'); naoNegativo(d.minimo, 'Mínimo');
    if (!Number.isInteger(d.estoque) || (d.estoque < 0 && !forca)) falha('Estoque precisa ser um número inteiro, zero ou mais.');
    const dados = { nome, categoria: d.categoria, preco: d.preco, custo: d.custo, estoque: d.estoque, minimo: d.minimo };
    if (d.id) Object.assign(produto(e, d.id), dados);
    else e.produtos.push({ id: d.novoId || e.seq++, ...dados });
  }

  function excluirProduto(e, id) {
    const p = produto(e, id);
    if (e.comandas.some((c) => c.itens.some((i) => i.produtoId === id))) falha(p.nome + ' está num pedido sem pagamento. Receba ou cancele antes.');
    e.produtos = e.produtos.filter((x) => x !== p);
  }

  function comprarCarne(e, nome, kg, valorPago, novoId) {
    nome = String(nome || '').trim() || falha('Diga qual é a carne.');
    positivo(kg, 'Quantidade em kg'); positivo(valorPago, 'Valor pago');
    let c = e.carnes.find((x) => x.nome.toLowerCase() === nome.toLowerCase());
    if (!c) e.carnes.push((c = { id: novoId || e.seq++, nome, kg: 0, custoKg: 0 }));
    const tinha = Math.max(0, c.kg);
    c.custoKg = Math.round((tinha * c.custoKg + valorPago) / (tinha + kg));
    c.kg = Math.round((c.kg + kg) * 1000) / 1000;
  }

  // "Usei X kg e fiz N espetos": baixa a carne e calcula o custo de cada um.
  function montar(e, carneId, produtoId, kg, qtd, extra, forca) {
    const c = e.carnes.find((x) => x.id === carneId) || falha('Escolha a carne.');
    const p = produto(e, produtoId);
    positivo(kg, 'Quantidade em kg'); inteiro(qtd, 'Quantidade de espetos'); naoNegativo(extra, 'Custo extra');
    if (!forca && kg > c.kg + 1e-9) falha('Só há ' + c.kg + ' kg de ' + c.nome + '.');
    const unitario = (kg * c.custoKg) / qtd + extra;
    // média entre os espetos que já estavam prontos e os novos
    const prontos = Math.max(0, p.estoque);
    p.custo = Math.round((prontos * p.custo + qtd * unitario) / (prontos + qtd));
    p.estoque += qtd;
    c.kg = Math.round((c.kg - kg) * 1000) / 1000;
    return Math.round(unitario);
  }

  const RODADA = 180000;
  function abrirComanda(e, nome, novoId, em) {
    const n = e.seq++;
    const c = { id: novoId || n, nome: String(nome || '').trim() || 'Balcão ' + e.seq, itens: [], em };
    e.comandas.push(c);
    return c.id;
  }

  // O estoque é reservado quando o item entra na comanda.
  function adicionar(e, comandaId, produtoId, agora = Date.now(), forca = false) {
    const c = comanda(e, comandaId), p = produto(e, produtoId);
    if (p.estoque < 1 && !forca) falha(p.nome + ' acabou.');
    let i = c.itens.find((x) => x.produtoId === p.id && x.preco === p.preco && x.custo === p.custo);
    if (!i) c.itens.push((i = { produtoId: p.id, nome: p.nome, preco: p.preco, custo: p.custo, qtd: 0 }));
    i.qtd++; p.estoque--;
    // Itens lançados com menos de 3 minutos entre um e outro são a mesma rodada.
    if (!c.rodada || agora - c.rodada.em > RODADA) c.rodada = { em: agora, itens: {} };
    c.rodada.em = Math.max(c.rodada.em, agora); c.rodada.itens[p.id] = (c.rodada.itens[p.id] || 0) + 1;
    if (p.categoria === 'Bebidas') return; // bebida não passa pela churrasqueira
    const f = e.fila.find((x) => x.comandaId === c.id && x.produtoId === p.id);
    if (f) f.qtd++;
    else e.fila.push({ comandaId: c.id, comanda: c.nome, produtoId: p.id, nome: p.nome, qtd: 1, desde: agora });
  }

  function remover(e, comandaId, indice) {
    const c = comanda(e, comandaId), i = c.itens[indice] || falha('Item não encontrado.');
    if (falta(c) < i.preco) falha('Parte deste pedido já foi paga. Não dá para tirar este item.');
    const p = produto(e, i.produtoId);
    i.qtd--; p.estoque++;
    if (c.rodada && c.rodada.itens[p.id] && !--c.rodada.itens[p.id]) delete c.rodada.itens[p.id];
    if (!i.qtd) c.itens.splice(indice, 1);
    // A fila nunca pede mais do que a comanda ainda tem.
    const resta = c.itens.reduce((s, x) => s + (x.produtoId === i.produtoId ? x.qtd : 0), 0);
    const f = e.fila.find((x) => x.comandaId === c.id && x.produtoId === i.produtoId);
    if (f && f.qtd > resta) f.qtd = resta;
    e.fila = e.fila.filter((x) => x.qtd > 0);
  }

  const nomeLivre = (e, nome) => !e.comandas.some((c) => c.nome.toLowerCase() === nome.toLowerCase());
  function renomear(e, comandaId, nome) {
    const c = comanda(e, comandaId);
    nome = String(nome || '').trim().slice(0, 40) || falha('Escolha a mesa ou escreva o nome.');
    if (!nomeLivre(e, nome)) falha(nome + ' já tem um pedido aberto.');
    c.nome = nome;
    e.fila.forEach((f) => { if (f.comandaId === c.id) f.comanda = nome; });
  }

  // Aviso para quem está assando: ponto da carne, para viagem. Some quando o pedido fica pronto.
  function deixarRecado(e, comandaId, texto) {
    comanda(e, comandaId);
    texto = String(texto || '').trim().slice(0, 80);
    if (!texto) { delete e.recados[comandaId]; return; }
    if (!e.fila.some((f) => f.comandaId === comandaId)) falha('Este pedido não tem nada na brasa agora.');
    e.recados[comandaId] = texto;
  }

  // A fila é separada da comanda: quem paga antes continua esperando o espeto.
  function pedidosNaFila(e) {
    const pedidos = [];
    e.fila.forEach((f) => {
      let p = pedidos.find((x) => x.comandaId === f.comandaId);
      if (!p) pedidos.push((p = { comandaId: f.comandaId, comanda: f.comanda, desde: f.desde, recado: e.recados[f.comandaId] || '', itens: [] }));
      p.itens.push(f);
    });
    return pedidos.sort((a, b) => a.desde - b.desde);
  }

  // Desfaz um "Pronto" tocado sem querer.
  function voltarParaFila(e, itens) {
    itens.forEach((i) => {
      const f = e.fila.find((x) => x.comandaId === i.comandaId && x.produtoId === i.produtoId);
      if (f) { f.qtd += i.qtd; f.desde = Math.min(f.desde, i.desde); }
      else e.fila.push({ ...i });
    });
  }

  function pronto(e, comandaId) {
    if (!e.fila.some((f) => f.comandaId === comandaId)) falha('Esse pedido já saiu da fila.');
    e.fila = e.fila.filter((f) => f.comandaId !== comandaId);
    delete e.recados[comandaId];
  }

  function cancelar(e, comandaId) {
    const c = comanda(e, comandaId);
    if (pago(c)) falha('Parte deste pedido já foi paga. Receba o restante para fechar.');
    c.itens.forEach((i) => { produto(e, i.produtoId).estoque += i.qtd; });
    e.comandas = e.comandas.filter((x) => x !== c);
    e.fila = e.fila.filter((f) => f.comandaId !== c.id);
    delete e.recados[c.id];
  }

  const FORMAS = ['Pix', 'Dinheiro', 'Débito', 'Crédito'];
  const pago = (c) => (c.pagos || []).reduce((s, p) => s + p.valor, 0);
  const falta = (c) => total(c) - pago(c);
  const taxaDe = (e, forma, valor) => Math.round((valor * (e.taxas[forma] || 0)) / 10000); // taxas em centésimos de %
  const mesmoNome = (x, nome) => x.nome.toLowerCase() === nome.toLowerCase();
  const saldo = (f) => f.lancamentos.reduce((s, l) => s + l.valor, 0);

  // valor: quanto está sendo pago agora (vazio = tudo o que falta). A comanda fecha quando não falta nada.
  function pagar(e, comandaId, forma, recebido, valor, cliente, em) {
    const c = comanda(e, comandaId), resta = falta(c);
    if (!total(c)) falha('O pedido está vazio.');
    if (valor === undefined) valor = resta;
    if (![...FORMAS, 'Cartão', 'Fiado'].includes(forma)) falha('Escolha a forma de pagamento.'); // 'Cartão' existe em registros antigos
    if (!Number.isInteger(valor) || valor <= 0) falha('Diga quanto vai ser pago agora.');
    if (valor > resta) falha('Falta pagar menos que isso neste pedido.');
    let troco = 0;
    if (forma === 'Dinheiro') {
      if (!(recebido >= valor)) falha('O valor recebido é menor que o valor a pagar.');
      troco = recebido - valor;
    }
    if (forma === 'Fiado') {
      const nome = String((cliente && cliente.nome) || '').trim() || falha('Diga o nome de quem vai ficar devendo.');
      const fone = String((cliente && cliente.fone) || '').replace(/\D/g, '');
      let f = e.fiados.find((x) => mesmoNome(x, nome));
      if (!f) e.fiados.push((f = { nome, fone: '', lancamentos: [] }));
      if (fone) f.fone = fone;
      f.lancamentos.push({ em, valor, oque: c.nome });
    }
    c.pagos = [...(c.pagos || []), { forma, valor, taxa: taxaDe(e, forma, valor) }];
    if (falta(c) === 0) {
      const custo = c.itens.reduce((s, i) => s + i.custo * i.qtd, 0);
      e.vendas.push({ id: c.id, em, nome: c.nome, itens: c.itens, total: total(c), custo, pagos: c.pagos });
      e.comandas = e.comandas.filter((x) => x !== c);
    }
    return troco;
  }

  function receberFiado(e, nome, valor, forma, em) {
    const f = e.fiados.find((x) => mesmoNome(x, String(nome))) || falha('Cliente não encontrado no fiado.');
    if (!FORMAS.includes(forma)) falha('Escolha a forma de pagamento.');
    positivo(valor, 'Valor recebido');
    if (valor > saldo(f)) falha(f.nome + ' deve menos que isso.');
    f.lancamentos.push({ em, valor: -valor, oque: forma });
    if (saldo(f) === 0) f.lancamentos = []; // quitou: a próxima dívida começa do zero
    e.recebidos.push({ nome: f.nome, valor, forma, taxa: taxaDe(e, forma, valor) });
  }

  // logo: undefined mantém a atual, '' tira. Só imagem embutida, para nunca depender de internet.
  function salvarLoja(e, { nome, mesas, logo }) {
    nome = String(nome || '').trim().slice(0, 40);
    if (!Number.isInteger(mesas) || mesas < 0 || mesas > 100) falha('O número de mesas precisa ficar entre 0 e 100.');
    if (logo && (logo.length > 300000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo))) falha('Essa imagem não serve como logo.');
    e.loja = { nome, mesas, logo: logo === undefined ? e.loja.logo : logo };
  }

  function salvarTaxas(e, t) {
    const novas = {};
    ['Pix', 'Débito', 'Crédito'].forEach((k) => {
      if (!Number.isInteger(t[k]) || t[k] < 0 || t[k] > 3000) falha('A taxa de ' + k + ' precisa ficar entre 0 e 30%.');
      novas[k] = t[k];
    });
    e.taxas = novas;
  }

  function perder(e, produtoId, qtd, forca) {
    const p = produto(e, produtoId);
    inteiro(qtd, 'Quantidade perdida');
    if (!forca && qtd > p.estoque) falha('Só há ' + p.estoque + ' no estoque.');
    p.estoque -= qtd;
    e.perdas.push({ nome: p.nome, qtd, custo: p.custo * qtd });
  }

  function resumo(e) {
    const soma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);
    const pagos = e.vendas.flatMap((v) => v.pagos || [{ forma: v.forma, valor: v.total, taxa: 0 }]); // sem "pagos": venda antiga
    const porForma = {};
    pagos.forEach((p) => { porForma[p.forma] = (porForma[p.forma] || 0) + p.valor; });
    const vendido = soma(e.vendas, (v) => v.total), custo = soma(e.vendas, (v) => v.custo), perdas = soma(e.perdas, (p) => p.custo);
    const taxas = soma(pagos, (p) => p.taxa) + soma(e.recebidos, (r) => r.taxa);
    // Fiado recebido não soma no vendido: a venda já contou no dia em que foi feita.
    return { vendas: e.vendas.length, vendido, custo, perdas, taxas, sobra: vendido - custo - perdas - taxas, porForma, fiadoRecebido: soma(e.recebidos, (r) => r.valor),
      dinheiro: (porForma.Dinheiro || 0) + soma(e.recebidos.filter((r) => r.forma === 'Dinheiro'), (r) => r.valor) };
  }

  function fecharDia(e, data, em) {
    if (e.comandas.length) falha('Há pedidos sem pagamento. Receba ou cancele antes de fechar o dia.');
    if (!e.vendas.length && !e.perdas.length && !e.recebidos.length) falha('Não há nada para fechar.');
    const itens = {};
    e.vendas.forEach((v) => v.itens.forEach((i) => { itens[i.produtoId] = (itens[i.produtoId] || 0) + i.qtd; }));
    e.dias.push({ data, em, ...resumo(e), itens, detalhe: { vendas: e.vendas, perdas: e.perdas, recebidos: e.recebidos } });
    // Venda por venda só dos últimos 7 dias; dos outros fica o resumo. Assim cabem anos no celular.
    const antigo = e.dias.length - 8;
    if (antigo >= 0 && e.dias[antigo].detalhe) { const { detalhe, ...leve } = e.dias[antigo]; e.dias[antigo] = leve; }
    e.vendas = []; e.perdas = []; e.recebidos = []; e.fila = []; e.conflitos = []; e.recados = {};
  }

  // Quem fecha de madrugada ainda está no dia anterior.
  function semanaDoDia(d) {
    if (d.em) return new Date(d.em - 6 * 3600000).getDay();
    const [dia, mes, ano] = String(d.data).split('/').map(Number);
    return new Date(ano, mes - 1, dia).getDay();
  }

  // Média dos últimos 4 dias iguais da semana (ou dos últimos 7 dias, se ainda não houver) mais 10% de folga.
  function sugestao(e, semana) {
    const uteis = e.dias.filter((d) => d.itens), iguais = uteis.filter((d) => semanaDoDia(d) === semana).slice(-4), base = iguais.length ? iguais : uteis.slice(-7);
    return { dias: base.length, mesmoDia: iguais.length > 0, produtos: !base.length ? [] : e.produtos.map((p) => {
      const media = base.reduce((s, d) => s + (d.itens[p.id] || 0), 0) / base.length;
      return { id: p.id, nome: p.nome, categoria: p.categoria, media: Math.round(media), tem: p.estoque, faltam: Math.max(0, Math.ceil(media * 1.1 - 1e-9) - Math.max(0, p.estoque)) };
    }) };
  }

  const igualExemplo = (p) => exemplo().produtos.some((x) => x.id === p.id && x.nome === p.nome && x.preco === p.preco && x.custo === p.custo);
  function tirarExemplos(e) {
    if (e.comandas.length) falha('Receba ou cancele os pedidos abertos antes.');
    e.produtos = e.produtos.filter((p) => !igualExemplo(p));
    const carnes = exemplo().carnes;
    e.carnes = e.carnes.filter((c) => !carnes.some((x) => x.id === c.id && x.nome === c.nome && x.kg === c.kg && x.custoKg === c.custoKg));
  }

  function validar(e) {
    const listas = ['produtos', 'carnes', 'comandas', 'vendas', 'perdas', 'dias'];
    if (!e || e.versao !== 1 || !listas.every((k) => Array.isArray(e[k]))) falha('Arquivo de dados inválido.');
    if (!Array.isArray(e.fila)) e.fila = []; // dados salvos antes da churrasqueira
    if (!Array.isArray(e.conflitos)) e.conflitos = [];
    if (!Array.isArray(e.fiados)) e.fiados = [];
    if (!Array.isArray(e.recebidos)) e.recebidos = [];
    if (!e.taxas) e.taxas = {};
    if (!e.recados) e.recados = {};
    if (!e.loja) e.loja = vazio().loja;
    return e;
  }

  // Cada ação vira um registro {id, tipo, a, em}. Todos os aparelhos repetem os mesmos
  // registros, na ordem do servidor, e por isso chegam ao mesmo resultado.
  const OPS = {
    produto(e, a, em, forca) {
      const d = { ...a };
      if (a.id) d.estoque = produto(e, a.id).estoque + a.ajuste; // soma a diferença, sem apagar vendas de outro aparelho
      salvarProduto(e, d, forca);
    },
    excluir: (e, a) => excluirProduto(e, a.id),
    comprar: (e, a) => comprarCarne(e, a.nome, a.kg, a.valor, a.novoId),
    montar: (e, a, em, forca) => montar(e, a.carne, a.produto, a.kg, a.qtd, a.extra, forca),
    abrir: (e, a, em) => abrirComanda(e, a.nome, a.novoId, em),
    adicionar: (e, a, em, forca) => adicionar(e, a.comanda, a.produto, em, forca),
    remover(e, a) {
      const n = comanda(e, a.comanda).itens.findIndex((i) => i.produtoId === a.produto && i.preco === a.preco);
      remover(e, a.comanda, n);
    },
    cancelar: (e, a) => cancelar(e, a.comanda),
    pagar(e, a, em) {
      if (falta(comanda(e, a.comanda)) !== a.total) falha('O total do pedido mudou em outro aparelho. Confira e receba de novo.');
      return pagar(e, a.comanda, a.forma, a.recebido, a.valor, a.cliente, em);
    },
    quitar: (e, a, em) => receberFiado(e, a.nome, a.valor, a.forma, em),
    loja: (e, a) => salvarLoja(e, a),
    taxas: (e, a) => salvarTaxas(e, a),
    pronto: (e, a) => pronto(e, a.comanda),
    refila(e, a) { voltarParaFila(e, a.itens); if (a.recado) e.recados[a.itens[0].comandaId] = a.recado; },
    renomear: (e, a) => renomear(e, a.comanda, a.nome),
    recado: (e, a) => deixarRecado(e, a.comanda, a.texto),
    perder: (e, a, em, forca) => perder(e, a.produto, a.qtd, forca),
    fechar: (e, a, em) => fecharDia(e, a.data, em),
    tirarExemplos: (e) => tirarExemplos(e),
    zerar: (e) => { Object.assign(e, vazio()); },
    restaurar: (e, a) => { Object.assign(e, validar(JSON.parse(JSON.stringify(a.dados)))); },
  };
  const NOMES = { produto: 'Editar produto', excluir: 'Excluir produto', comprar: 'Compra de carne', montar: 'Montagem de espetos', abrir: 'Abrir pedido', adicionar: 'Adicionar item', remover: 'Tirar item', cancelar: 'Cancelar pedido', refila: 'Voltar para a brasa', pagar: 'Pagamento', quitar: 'Recebimento de fiado', taxas: 'Taxas', loja: 'Dados da espetaria', perder: 'Perda', fechar: 'Fechar o dia', zerar: 'Começar do zero', restaurar: 'Restaurar cópia', tirarExemplos: 'Tirar os exemplos', renomear: 'Trocar de mesa', recado: 'Recado para a brasa' };

  const executar = (e, op, forca) => (Object.hasOwn(OPS, op.tipo) ? OPS[op.tipo](e, op.a || {}, op.em, forca) : falha('Ação desconhecida.'));

  // Copia só o que pode mudar por dentro. Dias, vendas, perdas e recebidos só ganham itens novos, nunca são editados.
  function copiaLeve(e) {
    const { dias, vendas, perdas, recebidos, loja, ...resto } = e;
    return { ...JSON.parse(JSON.stringify(resto)), dias: dias.slice(), vendas: vendas.slice(), perdas: perdas.slice(), recebidos: recebidos.slice(), loja };
  }

  // Repete um registro. Se não couber mais, nada muda e o caso aparece para alguém conferir.
  function repetir(e, op) {
    const copia = copiaLeve(e);
    try { executar(copia, op, true); return copia; }
    catch (erro) {
      if (op.tipo === 'pronto') return e;
      return { ...e, conflitos: [...e.conflitos, { id: op.id, em: op.em, oque: NOMES[op.tipo] || 'Ação', detalhe: (op.rotulo ? op.rotulo + ': ' : '') + erro.message }] };
    }
  }

  const REGRAS = 3; // aumentar quando a mesma ação passar a dar outro resultado: os aparelhos refazem as contas
  const api = { REGRAS, RODADA, renomear, deixarRecado, semanaDoDia, copiaLeve, sugestao, igualExemplo, tirarExemplos, FORMAS, falta, pago, saldo, receberFiado, salvarTaxas, salvarLoja, OPS, executar, repetir, vazio, exemplo, salvarProduto, excluirProduto, pedidosNaFila, pronto, comprarCarne, montar, abrirComanda, adicionar, remover, cancelar, pagar, perder, resumo, fecharDia, total, validar };
  if (typeof module !== 'undefined') module.exports = api;
  else raiz.L = api;
})(this);
