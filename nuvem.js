// Versão na internet: login e dados no Supabase. Na versão do computador da loja, Nuvem é null.
// Demonstração: abre sem conta, com dados de exemplo que ficam só neste aparelho.
const Demo = (() => {
  if (!document.querySelector('meta[name=nuvem]').content) return { ligada: false };
  const K = 'espetinho-demo';
  const ligar = () => { localStorage.setItem(K, '1'); location.replace('/'); };
  const desligar = () => { localStorage.removeItem(K); location.replace('/'); };
  const limpar = () => { localStorage.removeItem('espetinho-v1'); localStorage.removeItem('espetinho-funcao'); };
  const recomecar = () => { limpar(); location.replace('/'); };
  let ligada = false;
  try {
    if (location.search === '?mostrar') { limpar(); localStorage.setItem(K, '1'); history.replaceState(null, '', '/'); } // sempre começa do zero, para apresentar
    if (location.search === '?demo') { localStorage.setItem(K, '1'); history.replaceState(null, '', '/'); }
    ligada = localStorage.getItem(K) === '1';
  } catch { /* sem armazenamento: pede login */ }
  return { ligada, ligar, desligar, recomecar };
})();

const Nuvem = (() => {
  const [url, chave] = document.querySelector('meta[name=nuvem]').content.split('|');
  if (!chave || Demo.ligada) return null;
  const GUARDA = 'espetinho-sessao';
  let sessao = null;
  try { sessao = JSON.parse(localStorage.getItem(GUARDA)); } catch { /* sem sessão guardada */ }
  const guardar = (s) => { sessao = s; if (s) localStorage.setItem(GUARDA, JSON.stringify(s)); else localStorage.removeItem(GUARDA); };
  const daResposta = (d) => ({ token: d.access_token, renovar: d.refresh_token, vence: Date.now() + d.expires_in * 1000, usuario: d.user.id, email: d.user.email });

  async function pedir(caminho, corpo, token) {
    const r = await fetch(url + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: chave, ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(12000) });
    return { status: r.status, d: r.status === 204 ? {} : await r.json().catch(() => ({})) };
  }

  const MENSAGENS = {
    invalid_credentials: 'E-mail ou senha não conferem.', email_not_confirmed: 'Falta confirmar o e-mail. Abra a mensagem que enviamos e toque no link.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 8 letras e números.', user_already_exists: 'Já existe uma conta com esse e-mail. Toque em Entrar.',
    over_email_send_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.', over_request_rate_limit: 'Muitas tentativas seguidas. Espere alguns minutos e tente de novo.',
    email_address_invalid: 'Esse e-mail não é válido.', email_address_not_authorized: 'Ainda não é possível criar conta com esse e-mail.', signup_disabled: 'A criação de contas está fechada.',
  };
  const explicar = (d) => new Error(MENSAGENS[d.error_code || d.code] || 'Não foi possível agora. Tente de novo em instantes.');

  async function entrar(email, senha) {
    const { status, d } = await pedir('/auth/v1/token?grant_type=password', { email, password: senha });
    if (status !== 200) throw explicar(d);
    guardar(daResposta(d));
  }
  // Devolve true se já entrou, false se falta confirmar o e-mail.
  async function criar(email, senha) {
    const { status, d } = await pedir('/auth/v1/signup?redirect_to=' + encodeURIComponent(location.origin), { email, password: senha });
    if (status !== 200) throw explicar(d);
    if (d.access_token) { guardar(daResposta(d)); return true; }
    return false;
  }
  async function renovar() {
    const trabalho = async () => {
      try { const outra = JSON.parse(localStorage.getItem(GUARDA)); if (outra && outra.vence > sessao.vence) sessao = outra; } catch { /* segue com a atual */ }
      if (sessao.vence - Date.now() > 60000) return;
      const { status, d } = await pedir('/auth/v1/token?grant_type=refresh_token', { refresh_token: sessao.renovar });
      if (status === 200) guardar(daResposta(d));
      else if (status === 400 || status === 401 || status === 403) guardar(null); // sessão encerrada: pede login, sem apagar as vendas guardadas
      else throw new Error('servidor');
    };
    return navigator.locks ? navigator.locks.request('espetinho-sessao', trabalho) : trabalho();
  }
  async function sincronizar({ loja, desde, ops }) {
    if (sessao.vence - Date.now() < 60000) await renovar();
    if (!sessao) return { situacao: 'entrar' };
    const { status, d } = await pedir('/rest/v1/rpc/sincronizar', { p_loja: loja, p_desde: desde, p_ops: ops.slice(0, 500) }, sessao.token);
    if (status === 200) return { situacao: 'ok', d };
    if (d.message === 'sem_loja') return { situacao: 'semloja' };
    if (status === 401) { sessao.vence = 0; await renovar(); if (!sessao) return { situacao: 'entrar' }; }
    throw new Error('servidor');
  }
  async function sair() {
    const token = sessao && sessao.token;
    guardar(null);
    if (token) await pedir('/auth/v1/logout?scope=local', {}, token).catch(() => {});
  }
  return { entrar, criar, sincronizar, sair, sessao: () => sessao };
})();
