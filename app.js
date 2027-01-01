/* Central HAlexandre
   Este arquivo é público: aqui não há senha, chave, endereço nem post nenhum.
   O endereço e a senha são digitados no aparelho e ficam só nele, embaralhados com o seu código de 6 números. */
'use strict';
const $ = (id) => document.getElementById(id);
const URL_OK = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/;
const PROVA = '2027-03-14';            // data prevista da prova do CRC
/* Mude junto com o CACHE do sw.js a cada publicação. */
const VERSAO = '27', ATUALIZADA = '01/01/2027 às 16:32';
const MEU_CRC = 'https://halexandre1.github.io/Meu_CRC/';
const META_SEMANA = 4;                 // dias de estudo por semana

const guarda = {
  ler(k) { try { return JSON.parse(localStorage.getItem('ch.' + k)); } catch (e) { return null; } },
  por(k, v) { try { localStorage.setItem('ch.' + k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  tirar(k) { try { localStorage.removeItem('ch.' + k); } catch (e) { /* nada */ } },
  limpar() { try { Object.keys(localStorage).filter((k) => k.startsWith('ch.')).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* nada */ } }
};

let cfg = null;        // endereço e senha: só na memória, enquanto o app está destravado
let exemplo = false;
let painel = null;     // posts, robôs e horários
let vista = 'inicio';
let aberto = null;     // post aberto
const clips = {};      // clipping de cada período
const viraram = {};    // notícias que já viraram rascunho

function el(tag, props, ...filhos) {
  const e = document.createElement(tag);
  const { aria, ...resto } = props || {};
  Object.assign(e, resto);
  Object.entries(aria || {}).forEach(([k, v]) => e.setAttribute('aria-' + k, v));
  filhos.flat().forEach((f) => { if (f != null && f !== '') e.append(f); });
  return e;
}
const p2 = (n) => String(n).padStart(2, '0');
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const quandoFoi = (ms) => { const d = new Date(ms); return DIAS[d.getDay()] + ', ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' às ' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };
const linkOk = (u) => /^https?:\/\//i.test(u) ? u : '#';
const novoPedido = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => x.toString(36)).join('');

/* ---------- Conversa com o Google ---------- */
async function pedir(corpo, conexao) {
  if (exemplo) return apiExemplo(corpo);
  const c = conexao || cfg;
  if (!c || !c.url) throw new Error('O app está bloqueado.');
  let resp, j;
  try {
    // text/plain evita a consulta prévia (OPTIONS), que o Apps Script não responde
    resp = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit',
      body: JSON.stringify(Object.assign({ senha: c.senha }, corpo)), signal: AbortSignal.timeout(150000) });
  } catch (e) {
    throw new Error(navigator.onLine === false ? 'Sem internet.' : 'O Google não respondeu. Confira a internet e atualize a tela antes de repetir.');
  }
  try { j = JSON.parse(await resp.text()); } catch (e) {
    throw new Error((c.quem || 'O Postador') + ' não reconheceu o app. Confira se o código novo foi publicado como Nova versão.');
  }
  if (j.erro === 'Pedido desconhecido.') j.erro = 'Essa função precisa do código novo do Postador. Cole, salve e publique como Nova versão.';
  if (!j.ok) throw Object.assign(new Error(j.erro || 'Não deu certo.'), { senha: j.senha, painel: j.posts ? j : null, repetido: j.repetido });
  return j;
}
const enviarPara = (c) => { const u = new URL(c); u.search = '?app=1'; return u.href; };

let ocupado = false;
/** Faz uma mudança: trava os botões, mostra o andamento e atualiza a tela. */
async function fazer(corpo, andamento) {
  if (ocupado) return null;
  ocupado = true; estado(andamento || 'Salvando…'); travarBotoes(true);
  let r = null, repetido = null;
  try {
    r = await pedir(Object.assign({ pedido: novoPedido() }, corpo));
    if (r.posts) painel = r;
    if (r.aviso) avisar(r.aviso);
  } catch (err) {
    if (err.painel) painel = err.painel;
    if (err.senha) senhaMudou(); else if (err.repetido && !corpo.mesmo) repetido = err.repetido; else avisar(err.message, true);
  }
  if (painel) guardarResumo('p', doPainel());
  ocupado = false; estado(''); travarBotoes(false);
  // O Postador achou outro post da mesma notícia: nada foi escrito, você decide (se o app travou no meio, não pergunta)
  if (repetido && (cfg || exemplo) && await perguntar('Notícia repetida', String(repetido.texto || 'Essa notícia já virou post.') + ' Quer fazer outro mesmo assim?', 'Fazer outro')) return fazer(Object.assign({}, corpo, { mesmo: true }), andamento);
  return r;
}
function travarBotoes(sim) { document.querySelectorAll('#t-app .bt').forEach((b) => { b.disabled = sim; }); }
function estado(t) { $('a-estado').textContent = t || ''; }

let relogioAviso;
function avisar(t, longo) {
  clearTimeout(relogioAviso);
  $('aviso').textContent = t; $('aviso').hidden = false;
  relogioAviso = setTimeout(() => { $('aviso').hidden = true; }, longo ? 9000 : 4500);
}
$('aviso').onclick = () => { $('aviso').hidden = true; };

/** Pergunta antes de agir. Com campo, devolve o texto; sem campo, true. Cancelar devolve null. */
function perguntar(titulo, texto, sim, campo, inicial) {
  return new Promise((fim) => {
    $('x-titulo').textContent = titulo; $('x-texto').textContent = texto || ''; $('x-texto').hidden = !texto;
    $('x-sim').textContent = sim;
    $('x-opcoes').hidden = true; $('x-dupla').hidden = false;
    $('x-campo').hidden = campo === undefined; $('x-campo').value = inicial || ''; $('x-campo').placeholder = campo || '';
    $('x-campo').setAttribute('aria-label', titulo);
    const sair = (v) => { $('caixa').close(); fim(v); };
    $('x-sim').onclick = () => sair(campo === undefined ? true : $('x-campo').value.trim());
    $('x-nao').onclick = () => sair(null);
    $('caixa').oncancel = (e) => { e.preventDefault(); sair(null); };
    $('caixa').showModal();
    (campo === undefined ? $('x-titulo') : $('x-campo')).focus();
  });
}

/** Mostra várias opções, uma por linha: [código, título, explicação]. Cancelar devolve null. */
function escolher(titulo, texto, opcoes, voltar) {
  return new Promise((fim) => {
    $('x-titulo').textContent = titulo; $('x-texto').textContent = texto; $('x-texto').hidden = !texto;
    $('x-campo').hidden = true; $('x-dupla').hidden = true; $('x-opcoes').hidden = false;
    const sair = (v) => { $('caixa').close(); fim(v); };
    $('x-opcoes').replaceChildren(...opcoes.map(([v, t, s], i) => el('button', { type: 'button', className: 'bt ' + (i ? 'neutro' : 'principal'), onclick: () => sair(v) }, t, s ? el('small', {}, s) : '')),
      el('button', { type: 'button', className: 'bt texto', onclick: () => sair(null) }, voltar || 'Voltar ao texto'));
    $('x-nao').onclick = () => sair(null);
    $('caixa').oncancel = (e) => { e.preventDefault(); sair(null); };
    $('caixa').showModal(); $('x-titulo').focus();
  });
}

/* ---------- Telas ---------- */
function abrir(v) {
  vista = v;
  ['inicio', 'clipping', 'alertas', 'posts', 'post', 'casa', 'robos'].forEach((n) => { $('v-' + n).hidden = n !== v; });
  document.querySelectorAll('#cabeca [data-c]').forEach((c) => { c.hidden = c.dataset.c !== v; });
  document.querySelectorAll('#abas button').forEach((b) => {
    if (b.dataset.t === (v === 'post' ? 'posts' : v === 'robos' ? 'inicio' : v)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (v === 'inicio' && !carregando && Date.now() - (horaDoPainel.p || 0) > 300000 && painel) { carregar(); lerCasa(); } else desenhar();
  window.scrollTo(0, 0);
}
document.querySelectorAll('#abas button').forEach((b) => { b.onclick = async () => { if (await podeSair()) abrir(b.dataset.t); }; });
function mostrarApp(sim) { $('t-app').hidden = !sim; $('abas').hidden = !sim; $('t-conectar').hidden = sim; }
function desenhar() {
  if (vista === 'clipping') desenharClipping();
  if (vista === 'inicio') desenharInicio();
  if (vista === 'alertas') desenharAlertas();
  if (vista === 'posts') desenharPosts();
  if (vista === 'post') desenharPost();
  if (vista === 'casa') { if (casaLigada() && !casaLendo && !casa) lerCasa(); else desenharCasa(); }
  if (vista === 'robos') desenharRobos();
}
function ligarSeg(id, aoMudar) {
  $(id).onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    aoMudar(b.dataset.v);
  };
}

async function carregar() {
  carregando++; if (vista !== 'inicio') estado('Atualizando…'); else desenharInicio();
  let falha = null;
  try { painel = await pedir({ acao: 'inicio' }); painelErro = false; guardarResumo('p', doPainel()); } catch (err) { falha = err; painelErro = true; }
  carregando--;
  if (falha && falha.senha) return senhaMudou();
  estado(falha && vista !== 'inicio' ? falha.message : '');
  if (vista === 'inicio') desenharInicio(); else if (!falha && vista !== 'post') desenhar();
}

/* ---------- Início: só resume o que já está pronto. Não chama a IA e não mostra os valores das contas. ---------- */
const quantos = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
function resumo(titulo, linhas, tocar) {
  return el('button', { type: 'button', className: 'resumo', onclick: tocar }, el('b', {}, titulo), el('span', {}, linhas.filter(Boolean).map((l, i) => i ? el('small', {}, l) : l)));
}
/* O último resumo fica no aparelho para abrir na hora: só contagens e datas, sem valores, textos ou senhas. */
const NAO_LEU = 'Não consegui ler agora';
let painelErro = false, carregando = 0, casaCaiu = false;
const horaDoPainel = {};
function guardarResumo(parte, v) {
  v.q = horaDoPainel[parte] = Date.now();
  if (!exemplo && cfg) guarda.por('resumo', Object.assign(guarda.ler('resumo') || {}, { [parte]: v }));
}
const doPainel = () => { const v = painel.vigia, f = doGrupo('fila').map((p) => p.quando).sort((a, b) => a - b); return { rascunhos: doGrupo('rascunhos').length, fila: f[0] || 0, vigia: v ? v.quando : 0, ruins: v ? v.itens.filter((i) => i.ok === false).length : 0 }; };
const daCasa = () => ['luz', 'agua'].filter((k) => casa.contas[k]).map((k) => ({ k, fim: casa.contas[k].fim || '', passou: !!casa.contas[k].passou }));
function resumoDas(ms) { const d = new Date(ms), h = p2(d.getHours()) + ':' + p2(d.getMinutes()); return d.toDateString() === new Date().toDateString() ? 'resumo das ' + h : 'resumo de ' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + ' às ' + h; }
function desenharInicio() {
  estado('');
  const alertas = (t) => { tipo = t; $('l-tipo').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === t))); abrir('alertas'); };
  desenharCrc();
  if (casaLigada() && !casa && !casaLendo && !casaErro) lerCasa();
  if (!clips[24] && !buscando) buscarClipping({ so: true }, 24);
  const salvo = exemplo ? {} : guarda.ler('resumo') || {}, ligada = casaLigada();
  if (painel && !pratica && !praticaLendo && !praticaErro) lerPratica();
  const P = painel ? doPainel() : salvo.p, C = !ligada ? null : casa ? daCasa() : salvo.c && salvo.c.contas, clip = clips[24], NOMES = { luz: 'Luz', agua: 'Água' };
  // só está em dia quando tudo respondeu agora
  const falhou = [painelErro && 'posts e robôs', ligada && casaErro && 'contas da casa'].filter(Boolean);
  const esperando = carregando > 0 || casaLendo || (!painel && !painelErro) || (ligada && !casa && !casaErro);
  const horas2 = [P && (horaDoPainel.p || salvo.p && salvo.p.q), C && (horaDoPainel.c || salvo.c && salvo.c.q)].filter(Boolean), velho = horas2.length ? resumoDas(Math.min(...horas2)) : '';
  $('i-dia').textContent = new Date().toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/[.]/g, '') + (esperando ? ' · ' + (velho ? velho + ', ' : '') + 'atualizando…' : velho ? ' · ' + velho : '');
  const pede = [], pede1 = (t, ir) => pede.push(el('button', { type: 'button', className: 'pede', onclick: ir }, t));
  if (P && P.rascunhos) pede1(quantos(P.rascunhos, 'rascunho para aprovar', 'rascunhos para aprovar'), () => abrirPosts('rascunhos'));
  const parado = P && Date.now() - P.vigia > 2 * 864e5;
  if (P && P.ruins) { const n = painel && P.ruins === 1 ? painel.vigia.itens.find((i) => i.ok === false).nome : ''; pede1(n ? n + ' com problema' : quantos(P.ruins, 'robô', 'robôs') + ' com problema', () => abrir('robos')); }
  if (parado) pede1(P.vigia ? 'Robôs sem conferência desde ' + p2(new Date(P.vigia).getDate()) + '/' + p2(new Date(P.vigia).getMonth() + 1) : 'Robôs ainda não conferidos', () => abrir('robos'));
  if (casaCaiu && !ligada) pede1('Conecte de novo as contas da casa', () => abrir('casa'));
  (C || []).forEach((c) => { if (c.passou) pede1(NOMES[c.k] + ': confira se o talão chegou', () => abrir('casa')); });
  const bem = !pede.length && !esperando && !falhou.length;
  $('i-alerta').className = 'alerta' + (bem ? ' bem' : !pede.length && !falhou.length ? ' neutra' : '');
  $('i-alerta').replaceChildren(el('b', {}, pede.length ? 'Precisa de você' : bem ? 'Tudo em dia' : falhou.length ? 'Não consegui conferir tudo' : 'Conferindo…'), ...pede,
    falhou.length ? el('p', { className: 'falhou' }, 'Sem resposta agora: ' + falhou.join(' e ') + '. Toque em Atualizar.') : '');
  const normas = doSite('normas'), est = doSite('estreias'), car = doSite('cartaz'), vazio = (l) => l.erro ? NAO_LEU : 'Carregando…';
  const atos = normas.dados ? normas.dados.atos : [], ultimo = atos.reduce((m, a) => a.data > m ? a.data : m, ''), dolar = cotacao();
  const passando = car.dados ? listaCartaz(car.dados) : [], prox = est.dados ? est.dados.filmes.filter((f) => f.estreia >= hojeIso()).sort((a, b) => a.estreia < b.estreia ? -1 : a.estreia > b.estreia ? 1 : b.popularidade - a.popularidade)[0] : null;
  const k = salvo.k && new Date(salvo.k.q).toDateString() === new Date().toDateString() ? salvo.k.n : 0;
  const noticias = clip && clip.itens ? [clip.itens.length ? quantos(clip.itens.length, 'notícia', 'notícias') : 'Nenhuma notícia relevante', clip.itens.length ? clip.itens[0].titulo : ''] : k ? [quantos(k, 'notícia', 'notícias')] : [!clip ? 'Carregando…' : clips.erro24 ? NAO_LEU : 'Ainda não foi feito hoje'];
  const semPainel = painelErro ? NAO_LEU : 'Carregando…';
  $('i-corpo').replaceChildren(
    resumo('Clipping', noticias, () => abrir('clipping')),
    resumo('Normas', [ultimo ? quantos(atos.filter((a) => a.data === ultimo).length, 'norma', 'normas') + ' em ' + diaMes(ultimo).slice(0, 5) : vazio(normas), dolar && dolar.valor ? 'Dólar R$ ' + Number(dolar.valor).toFixed(4).replace('.', ',') : ''], () => alertas('normas')),
    resumo('IA na Prática', linhasDaPratica(salvo.i), () => alertas('pratica')),
    resumo('Posts', [!P ? semPainel : P.fila ? 'Próximo sai ' + quandoFoi(P.fila) : 'Nenhum post na fila'], () => abrirPosts('fila')),
    resumo('Casa', !ligada ? ['Ainda não conectada'] : C && C.length ? ['Próxima leitura', C.map((c) => NOMES[c.k] + (c.fim ? ' ' + diaCurto(c.fim) : ' sem previsão')).join(' · ')] : [casaErro ? NAO_LEU : C ? 'Nenhuma conta anotada' : 'Carregando…'], () => abrir('casa')),
    resumo('Cinema', [passando.length ? quantos(passando.length, 'filme', 'filmes') + ' em cartaz' : car.dados ? 'Sem lista de cartaz agora' : vazio(car), prox ? 'Estreia ' + diaMes(prox.estreia).slice(0, 5) + ': ' + prox.titulo : ''], () => alertas('cinema')),
    resumo('Robôs', [!P ? semPainel : !P.vigia ? 'Ainda não conferidos' : P.ruins ? quantos(P.ruins, 'precisa', 'precisam') + ' de atenção' : parado ? 'Conferência atrasada' : 'Todos funcionando'], () => abrir('robos')));
}
$('b-voltar').onclick = () => abrir('inicio');
$('i-atualizar').onclick = () => { ['normas', 'bilheteria', 'estreias', 'cartaz', 'ptax'].forEach(lerSite); if (casaLigada()) lerCasa(); if (!buscando && !(clips[24] && clips[24].itens)) { delete clips[24]; } pratica = null; praticaErro = ''; carregar(); desenharInicio(); };

/* ---------- Cartão do CRC ---------- */
function semana() { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function desenharCrc() {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const faltam = Math.round((new Date(PROVA + 'T00:00') - hoje) / 864e5);
  const s = guarda.ler('crc'), feitos = s && s.semana === semana() ? s.feitos : 0;
  const marcar = (n) => { guarda.por('crc', { semana: semana(), feitos: n === feitos ? n - 1 : n }); desenharCrc(); };
  $('crc').hidden = faltam < 0;
  $('crc').replaceChildren(
    el('div', {}, el('b', {}, faltam > 0 ? 'CRC: faltam ' + faltam + ' dias' : 'CRC: a prova é hoje'),
      el('small', {}, feitos + ' de ' + META_SEMANA + ' estudos na semana'), el('a', { href: MEU_CRC, target: '_blank', rel: 'noopener' }, 'Abrir o Meu CRC')),
    el('div', { className: 'dias' }, [1, 2, 3, 4].map((n) => el('button', { type: 'button', onclick: () => marcar(n), aria: { pressed: String(n <= feitos), label: 'Estudo ' + n + ' da semana' } }, el('i')))));
}

/* ---------- Clipping ---------- */
let horas = 24, buscando = 0;
ligarSeg('n-horas', (v) => { horas = Number(v); desenharClipping(); });
async function buscarClipping(opcoes, h = horas) {
  if (buscando) return;
  buscando = opcoes && opcoes.so ? 1 : 2; clips['erro' + h] = ''; if (vista === 'clipping') desenharClipping();
  try { clips[h] = await pedir(Object.assign({ acao: 'clipping', horas: h }, opcoes)); if (h === 24 && clips[h].itens) guardarResumo('k', { n: clips[h].itens.length }); }
  catch (err) { if (err.senha) senhaMudou(); clips['erro' + h] = err.message; if (!clips[h]) clips[h] = { itens: null }; }
  buscando = 0; if (vista === 'clipping') desenharClipping(); if (vista === 'inicio') desenharInicio();
}
function desenharClipping() {
  const corpo = $('n-corpo'), c = clips[horas], erro = clips['erro' + horas];
  if (buscando) { corpo.replaceChildren(el('p', { className: 'vazio', role: 'status' }, buscando === 2 ? 'Lendo as fontes e resumindo. Pode levar até um minuto…' : 'Procurando o clipping de hoje…')); return; }
  if (!c) { buscarClipping({ so: true }); return; }
  const gerar = (t, novo) => el('button', { type: 'button', className: 'bt ' + (novo ? 'neutro' : 'principal') + ' largo', onclick: () => buscarClipping({ novo }) }, t);
  const partes = [];
  if (erro) partes.push(el('p', { className: 'erro vazio', role: 'alert' }, erro));
  if (!c.itens) partes.push(erro ? '' : el('p', { className: 'vazio' }, 'O clipping deste período ainda não foi feito hoje.'), gerar('Gerar clipping', false));
  else if (!c.itens.length) partes.push(el('p', { className: 'vazio' }, 'Nenhuma notícia fiscal relevante neste período.'), gerar('Procurar de novo', true));
  else {
    const grupos = (c.assuntos || []).concat(c.itens.map((i) => i.assunto)).filter((a, i, v) => v.indexOf(a) === i);
    grupos.forEach((a) => {
      const itens = c.itens.filter((i) => i.assunto === a);
      if (itens.length) partes.push(el('h2', {}, a), itens.map(noticia));
    });
    const notas = ['Feito ' + quandoFoi(c.quando) + '.'];
    if (c.falhaGemini) notas.push('O Gemini não respondeu: sem resumo desta vez.');
    if (c.itens.some((i) => i.resumo)) notas.push('Resumo feito por IA: confira na matéria.');
    if (c.erros && c.erros.length) notas.push('Sem resposta: ' + c.erros.join(', ') + '.');
    partes.push(el('p', { className: 'vazio' }, notas.join(' ')), gerar('Gerar de novo', true));
  }
  corpo.replaceChildren(...partes.flat());
}
/** Botão que manda a notícia ou a norma para o Postador escrever o rascunho. */
function botaoPost(id, texto, antes, depois, pronto) {
  const b = el('button', { type: 'button', className: 'bt texto' }, viraram[id] ? 'Ver rascunho' : 'Virar post');
  b.onclick = async () => {
    if (viraram[id]) { abrirPosts('rascunhos'); return; }
    if (antes && !await antes()) return;
    const direto = pronto && painel && painel.versao >= 2;   // Postador novo guarda o texto pronto sem gastar o Gemini
    const r = await fazer(direto ? { acao: 'pronto', texto: pronto, mesmo: true } : Object.assign({ acao: 'ideia', texto }, pronto ? { mesmo: true } : {}), direto ? 'Montando o post…' : 'Escrevendo o rascunho…');
    if (r && pronto) {
      // O Gemini pode esquecer a lista: o texto final é montado aqui, com os números exatos
      const novo = Math.max(...r.posts.map((p) => p.id));
      if (!direto && !await fazer({ acao: 'salvar', id: novo, texto: pronto }, 'Colocando o ranking…')) { avisar('O post ' + novo + ' ficou sem o ranking. Descarte e tente de novo.', true); return; }
      viraram[id] = true; depois(); aberto = novo; abrir('post'); avisar('Rascunho pronto. Confira e aprove.'); return;
    }
    if (r) { viraram[id] = true; b.textContent = 'Ver rascunho'; if (depois) depois(); avisar('Rascunho pronto em Posts.'); }
  };
  return b;
}
const cartao = (titulo, link, resumo, rodape, botao) => el('article', { className: 'noticia' },
  el('a', { href: linkOk(link), target: '_blank', rel: 'noopener noreferrer' }, titulo), resumo ? el('p', {}, resumo) : '', el('div', {}, el('small', {}, rodape), botao));
const noticia = (i) => cartao(i.titulo, i.link, i.resumo, i.fonte, botaoPost(i.id, i.titulo.slice(0, 200) + '\n' + i.link));

/* ---------- Alertas ----------
   Lê os mesmos arquivos públicos que o robô do Telegram usa, nos sites do próprio autor.
   Não usa senha, e nada do que está no app é enviado para lá. */
const SITES = { normas: '/herbert-lemos/dados/legislacao.json', ia: '/Radar_IA/novidades.json', ranking: '/Radar_IA/ranking.json', estreias: '/Estreias_Cinema/estreias.json', cartaz: '/Estreias_Cinema/em_cartaz.json', bilheteria: '/Estreias_Cinema/bilheteria_resumo.json',
  ptax: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados/ultimos/1?formato=json' };
const ASSUNTOS = {
  'Reforma tributária': /\bcbs\b|\bibs\b|reforma tributaria|impostos? seletivo|bens e servicos/,
  'ISS': /\biss(qn)?\b|impostos? sobre servicos/,
  'ICMS': /\bicms\b|\bdifal\b|substituicao tributaria/,
  'Nota fiscal': /notas? fisca|\bnfs?-?e\b|documentos? fisca|\bct-?e\b/,
  'INSS e retenções': /\binss\b|previdenciari|retencao|retencoes|folha de (salarios|pagamento)|esocial|efd-reinf/,
  'PIS e Cofins': /\bpis\b|cofins/,
  'IR e CSLL': /\birrf?\b|\birp[jf]\b|impostos? (sobre a|de) renda|\bcsll\b|lucro (real|presumido)/,
  'Simples e MEI': /simples nacional|\bmei\b|microempre|pequeno porte/,
  'Benefícios e débitos': /isencao|isent[ao]|beneficios? fisca|incentivos? fisca|parcelamento|regularizacao|creditos? outorgad|transacao/,
  'IPTU e ITBI': /\biptu\b|\bitbi\b|\bisti\b|territorial urban/
};
$('l-assunto').append(...Object.keys(ASSUNTOS).map((a) => el('option', {}, a)));
const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const diaMes = (iso) => String(iso || '').slice(0, 10).split('-').reverse().join('/');
const semLink = (t) => String(t || '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
let tipo = 'normas', mostrar = 15;
const lidos = {};      // arquivo já lido: { quando, dados } ou { erro }
ligarSeg('l-tipo', (v) => { tipo = v; desenharAlertas(); window.scrollTo(0, 0); });
['l-busca', 'l-orgao', 'l-assunto'].forEach((id) => { $(id).oninput = () => { mostrar = 15; desenharAlertas(); }; });

async function lerSite(nome) {
  const antes = lidos[nome] && lidos[nome].dados;
  lidos[nome] = { lendo: true, dados: antes };
  try {
    const r = await fetch(SITES[nome], { credentials: 'omit', signal: AbortSignal.timeout(nome === 'ptax' ? 8000 : 25000) });
    if (!r.ok) throw new Error();
    lidos[nome] = { quando: Date.now(), dados: await r.json() };
    if (nome === 'normas') lidos.normas.dados.atos.forEach((a) => { a.busca = semAcento([a.titulo, a.resumo, a.trecho, a.tipo, a.orgao].join(' ')); });
  } catch (e) { lidos[nome] = { quando: Date.now(), erro: true, dados: antes }; }   // se falhar, a lista anterior continua na tela
  if (vista === 'alertas') desenharAlertas(); if (vista === 'inicio') desenharInicio();
}
/** Devolve o arquivo pronto; se ainda não leu (ou passou de 10 minutos), manda ler. */
function doSite(nome) {
  const l = lidos[nome];
  if (!l || (!l.lendo && (!l.erro || l.dados) && Date.now() - l.quando > 600000)) lerSite(nome);
  return lidos[nome];
}
const espera = (l, nomes) => l.erro
  ? [el('p', { className: 'erro vazio', role: 'alert' }, 'Não consegui ler agora. Confira a internet.'), el('button', { type: 'button', className: 'bt neutro largo', onclick: () => { nomes.forEach((n) => { delete lidos[n]; }); desenharAlertas(); } }, 'Tentar de novo')]
  : [el('p', { className: 'vazio', role: 'status' }, 'Carregando…')];

/* Atualizar: lê de novo os arquivos que o robô já publicou. Não pede busca nova aos órgãos e não usa IA. */
const ARQUIVOS_DE = { normas: ['normas', 'bilheteria', 'ptax'], ia: ['ia', 'ranking'], cinema: ['cartaz', 'estreias', 'bilheteria'] };
function dataDaLista() {
  const d = (n) => lidos[n] && lidos[n].dados, n = d('normas'), i = d('ia'), c = d('estreias');
  if (tipo === 'normas') return n ? String(n.atualizado_em || '') : '';
  if (tipo === 'ia') return i && i[0] ? diaMes(i[0].dia) : '';
  if (tipo === 'pratica') return pratica && pratica.itens[0] ? diaPratica(pratica.itens[0].quando) : '';
  const q = c && new Date(c.atualizado_em);
  return q && !isNaN(q) ? diaMes(q.getFullYear() + '-' + p2(q.getMonth() + 1) + '-' + p2(q.getDate())) + ' ' + p2(q.getHours()) + ':' + p2(q.getMinutes()) : '';
}
$('l-atualizar').onclick = async () => {
  if (tipo === 'pratica') { await lerPratica(); avisar(praticaErro || 'Lista atualizada.', !!praticaErro); return; }
  const nomes = ARQUIVOS_DE[tipo], b = $('l-atualizar'), marca = () => { const c = tipo === 'normas' && cotacao(); return dataDaLista() + (c ? ' ' + c.data + c.valor : ''); }, antes = marca();
  b.disabled = true; b.textContent = 'Lendo…';
  await Promise.all(nomes.map(lerSite));
  b.disabled = false; b.textContent = 'Atualizar';
  if (!navigator.onLine || nomes.some((n) => n !== 'ptax' && lidos[n].erro)) avisar('Não consegui ler agora. Confira a internet.');
  else avisar(antes && antes === marca() ? 'Você já está com a última lista.' : 'Lista atualizada.');
};

function desenharAlertas() {
  $('l-filtros').hidden = tipo !== 'normas';
  let partes;
  try { partes = { normas: verNormas, ia: verIA, pratica: verPratica, cinema: verCinema }[tipo](); }
  catch (e) { partes = [el('p', { className: 'erro vazio', role: 'alert' }, 'Recebi os dados num formato diferente do esperado.')]; }
  $('l-corpo').replaceChildren(...partes.flat().filter(Boolean));
  const quando = dataDaLista();
  $('l-quando').textContent = quando ? 'Lista de ' + quando : '';
}

/** Cotação mais nova entre o Banco Central (lido na hora) e a que o robô guardou. Se um falhar, vale o outro. */
function cotacao() {
  const b = doSite('bilheteria'), p = doSite('ptax'), robo = b.dados && b.dados.dolar && b.dados.dolar.valor ? b.dados.dolar : null;
  const u = p.dados && Array.isArray(p.dados) ? p.dados[p.dados.length - 1] : null, m = u && /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(u.data), v = u && Number(u.valor);
  const bc = m && v > 0.5 && v < 100 ? { valor: v, data: m[3] + '-' + m[2] + '-' + m[1], fonte: 'Banco Central' } : null;
  return bc && (!robo || bc.data >= String(robo.data)) ? bc : robo;
}
function dolarDoDia() {
  const d = cotacao();
  return d ? el('p', { className: 'dolar' }, el('span', {}, 'Dólar R$ ' + Number(d.valor).toFixed(4).replace('.', ',')), el('small', {}, String(d.fonte || 'Banco Central').replace(' (PTAX)', '') + ', ' + diaMes(d.data))) : '';
}
function verNormas() {
  const cota = dolarDoDia();
  const l = doSite('normas');
  if (!l.dados) return espera(l, ['normas']);
  const termos = semAcento($('l-busca').value).split(/\s+/).filter(Boolean), assunto = ASSUNTOS[$('l-assunto').value], orgao = $('l-orgao').value;
  const lista = l.dados.atos.filter((a) => (!orgao || a.fonte === orgao) && (!assunto || assunto.test(a.busca)) && termos.every((t) => a.busca.includes(t)))
    .sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
  const fora = Object.entries(l.dados.status || {}).filter(([, v]) => !/^ok/.test(v)).map(([k]) => k);
  return [cota, lista.length ? '' : el('p', { className: 'vazio' }, 'Nenhuma norma com esse filtro.'), lista.slice(0, mostrar).map(norma),
    lista.length > mostrar ? el('button', { type: 'button', className: 'bt neutro largo', onclick: () => { mostrar += 15; desenharAlertas(); } }, 'Ver mais') : '',
    el('p', { className: 'vazio' }, 'Atualizado em ' + l.dados.atualizado_em + '.' + (fora.length ? ' Sem resposta: ' + fora.join(', ') + '.' : ''))];
}
function norma(a) {
  const ementa = semLink(a.resumo), trecho = semLink(a.trecho);
  const ideia = [a.titulo, (a.orgao || a.fonte) + ', publicada em ' + diaMes(a.data), 'Ementa oficial: ' + ementa.slice(0, 1400), trecho && 'O que diz: ' + trecho.slice(0, 700),
    'Use só o que está na ementa e no trecho acima. Não invente prazo, valor, alíquota nem quem é afetado.', a.link].filter(Boolean).join('\n');
  return cartao(a.titulo, a.link, ementa.length > 320 ? ementa.slice(0, 320).replace(/\s+\S*$/, '') + '…' : ementa, a.fonte + ' · ' + diaMes(a.data), botaoPost(a.id, ideia));
}

function verIA() {
  const l = doSite('ia');
  if (!l.dados) return espera(l, ['ia']);
  const dias = l.dados.slice(0, 3), topo = verTop();
  if (!dias.length) return [topo, el('p', { className: 'vazio' }, 'Ainda não há novidades.')];
  return topo.concat(dias.map((d) => [el('h2', {}, 'Novidades de ' + diaMes(d.dia)), (d.destaques || []).slice().sort((a, b) => (b.importancia || 0) - (a.importancia || 0)).map((x) =>
    cartao(x.titulo, x.link, x.explicacao, [x.empresa, x.categoria].filter(Boolean).join(' · '), botaoPost(x.link, x.titulo + '\n' + semLink(x.explicacao) + '\n' + x.link)))]).flat())
    .concat(el('p', { className: 'vazio' }, 'Resumo feito por IA: confira na matéria.'));
}

/* ---------- IA na Prática ----------
   Histórias que o robô já mandou no Telegram. Vêm pelo Postador, com a mesma senha. Não usa IA para mostrar. */
let pratica = null, praticaLendo = false, praticaErro = '';
const diaPratica = (ms) => { const d = new Date(ms); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); };
async function lerPratica() {
  if (praticaLendo || !(cfg || exemplo)) return;
  praticaLendo = true; praticaErro = ''; if (vista === 'alertas' && tipo === 'pratica') desenharAlertas();
  try {
    const r = await pedir({ acao: 'pratica' });
    if (!Array.isArray(r.itens)) throw new Error('Recebi os dados num formato diferente do esperado.');
    pratica = r;
    const a = r.itens[0];
    guardarResumo('i', { n: a ? r.itens.filter((x) => diaPratica(x.quando) === diaPratica(a.quando)).length : 0, dia: a ? a.quando : 0, ligado: !!r.ligado });
  } catch (e) {
    if (e.senha) { praticaLendo = false; return senhaMudou(); }
    praticaErro = e.message === 'Pedido incompleto.' ? 'Falta o código novo do Postador. Cole, salve e publique como Nova versão.' : e.message;
  }
  praticaLendo = false;
  if (vista === 'alertas' && tipo === 'pratica') desenharAlertas(); if (vista === 'inicio') desenharInicio();
}
function linhasDaPratica(s) {
  if (praticaErro) return [NAO_LEU];
  if (!s && exemplo && pratica) s = { n: pratica.itens.length, dia: pratica.itens[0].quando, ligado: true };
  if (!s) return ['Carregando…'];
  return !s.ligado ? ['Ainda não ligada'] : s.n ? [quantos(s.n, 'história', 'histórias') + ' em ' + diaPratica(s.dia), pratica && pratica.itens[0] ? pratica.itens[0].titulo : ''] : ['A primeira edição ainda não saiu'];
}
async function copiarComando(t) {
  try { await navigator.clipboard.writeText(t); avisar('Comando copiado. Cole na IA que preferir.'); }
  catch (e) { avisar('Não consegui copiar. Segure o dedo no texto e toque em Copiar.', true); }
}
function historia(h) {
  const parte = (t, v) => v ? [el('h3', {}, t), el('p', {}, v)] : [];
  const mais = el('section', { className: 'historia', hidden: true }, parte('O que a pessoa fez', h.oQueFez), parte('No que deu', h.resultado),
    h.comando ? [el('h3', {}, 'Faça você'), el('p', { className: 'comando' }, h.comando), el('button', { type: 'button', className: 'bt neutro largo', onclick: () => copiarComando(h.comando) }, 'Copiar comando')] : [],
    el('p', { className: 'simples' }, 'Tempo: ' + (h.tempo || 'não informado') + ' · Custo: ' + (h.custo || 'não informado')));
  const abre = el('button', { type: 'button', className: 'bt texto abre', aria: { expanded: 'false', label: 'Ver tudo: ' + h.titulo } }, 'Ver tudo');
  abre.onclick = () => { mais.hidden = !mais.hidden; abre.textContent = mais.hidden ? 'Ver tudo' : 'Fechar'; abre.setAttribute('aria-expanded', String(!mais.hidden)); };
  const ideia = [h.titulo, 'História real de outra pessoa que usou IA (' + h.ferramenta + ').', 'O problema: ' + h.problema, 'O que ela fez: ' + h.oQueFez, 'Resultado: ' + h.resultado,
    'Conte como história de outra pessoa, nunca como experiência minha. Use só os fatos acima e termine com o que dá para aprender com ela.', h.link].join('\n');
  return el('article', { className: 'noticia' }, el('a', { href: linkOk(h.link), target: '_blank', rel: 'noopener noreferrer' }, h.titulo), el('p', {}, h.problema),
    el('p', { className: 'simples' }, [h.tema, h.ferramenta].filter(Boolean).join(' · ')), mais, el('div', {}, abre, botaoPost(h.link, ideia)));
}
function verPratica() {
  if (!pratica && !praticaLendo && !praticaErro) lerPratica();
  if (praticaErro && !pratica) return [el('p', { className: 'erro vazio', role: 'alert' }, praticaErro), el('button', { type: 'button', className: 'bt neutro largo', onclick: lerPratica }, 'Tentar de novo')];
  if (!pratica) return [el('p', { className: 'vazio', role: 'status' }, 'Carregando…')];
  if (!pratica.ligado) return [el('p', { className: 'vazio' }, 'Falta ligar. Na planilha do Postador, abra o menu Postador LinkedIn e rode o item 8.')];
  if (!pratica.itens.length) return [el('p', { className: 'vazio' }, 'A primeira edição ainda não saiu. Ela chega na sexta, por volta das 18h.')];
  let dia = '';
  return pratica.itens.map((h) => { const d = diaPratica(h.quando), novo = d !== dia; dia = d; return [novo ? el('h2', {}, 'Edição de ' + d) : '', historia(h)]; }).flat()
    .concat(el('p', { className: 'vazio' }, 'Resumo feito por IA: confira na história original.'));
}

/* Top 10 das IAs. Guarda só o ranking do último post, para dizer o que mudou de uma semana para a outra. */
let top10 = false;
const semAcentoTag = (t) => String(t || '').normalize('NFD').replace(/[^A-Za-z0-9]/g, '');
const nota = (n) => String(n).replace('.', ',');
function mudouNoTop(antes, lista) {
  return lista.map((x, i) => {
    const era = antes.indexOf(x.nome);
    return era < 0 ? x.nome + ' entrou no top 10, em ' + (i + 1) + 'º' : era === i ? '' : x.nome + (era > i ? ' subiu' : ' caiu') + ' do ' + (era + 1) + 'º para o ' + (i + 1) + 'º';
  }).filter(Boolean);
}
function verTop() {
  const l = doSite('ranking'), d = l.dados;
  if (!d) return [el('h2', {}, 'Top 10 das IAs'), el('p', { className: 'apoio' }, l.erro ? 'O ranking não carregou agora.' : 'Carregando…')];
  const lista = (d.geral || []).slice(0, 10);
  if (!lista.length) return [];
  const ult = guarda.ler('top'), mudou = ult && ult.dia !== d.atualizado ? mudouNoTop(ult.nomes, lista) : [], china = (d.china || [])[0];
  const ideia = ['Top 10 das IAs da semana, em ' + diaMes(d.atualizado), 'Nota nas provas da Artificial Analysis (quanto maior, melhor):',
    ...lista.map((x, i) => (i + 1) + '. ' + x.nome + ' (' + x.empresa + '): ' + nota(x.nota)),
    china ? 'Melhor da China: ' + china.nome + ', ' + china.pos + 'º lugar, nota ' + nota(china.nota) : '',
    mudou.length ? 'O que mudou desde o último post, de ' + diaMes(ult.dia) + ': ' + mudou.join('; ') + '.' : '',
    'O post precisa ter a lista numerada com as notas, mesmo que o formato peça texto sem lista. Comente em linguagem simples para quem trabalha no fiscal e no contábil. Diga que a nota é das provas da Artificial Analysis e que a melhor escolha depende do uso.',
    'Use só os nomes, posições e notas acima, mesmo que a página do link mostre outros. Não invente preço, recurso nem data.', d.link].filter(Boolean).join('\n');
  const abre = !mudou.length ? (ult && ult.dia !== d.atualizado ? 'O top 10 das IAs não mudou desde o meu último post, de ' + diaMes(ult.dia) + '.' : 'Estas são as 10 inteligências artificiais com a maior nota em ' + diaMes(d.atualizado) + '.')
    : ult.nomes[0] !== lista[0].nome ? 'O ranking das IAs tem novo líder: ' + lista[0].nome + ', da ' + lista[0].empresa + ', no lugar de ' + ult.nomes[0] + '.'
      : 'O top 10 das IAs mudou, mas o primeiro lugar continua com ' + lista[0].nome + ', da ' + lista[0].empresa + '.';
  const tags = ['#InteligenciaArtificial', '#RankingDeIA'].concat(lista.map((x) => '#' + semAcentoTag(x.empresa)).filter((t, i, v) => t.length > 1 && v.indexOf(t) === i).slice(0, 3));
  const pronto = [abre, lista.map((x, i) => (i + 1) + '. ' + x.nome + ' (' + x.empresa + '): ' + nota(x.nota)).join('\n'),
    mudou.length ? 'O que mudou desde ' + diaMes(ult.dia).slice(0, 5) + ':\n' + mudou.slice(0, 4).map((m) => '- ' + m).join('\n') : '',
    china && china.pos > 10 ? 'Da China, a mais bem colocada é ' + china.nome + ', em ' + china.pos + 'º, com nota ' + nota(china.nota) + '.' : '',
    'A nota vem das provas da Artificial Analysis, que aplica os mesmos testes em todas. Ficar em primeiro ali não significa ser a melhor para tudo: a escolha depende da tarefa.',
    'Fonte: Artificial Analysis\n' + d.link, tags.join(' ')].filter(Boolean).join('\n\n');
  const antes = async () => !ult || ult.semana !== semana() || await perguntar('Fazer outro post do ranking?', 'Você já fez o desta semana.', 'Fazer outro');
  const depois = () => { guarda.por('top', { semana: semana(), dia: d.atualizado, nomes: lista.map((x) => x.nome) }); };
  return [el('h2', {}, 'Top 10 das IAs'),
    lista.slice(0, top10 ? 10 : 5).map((x, i) => el('p', { className: 'dolar' }, el('span', {}, (i + 1) + '. ' + x.nome, el('small', {}, ' ' + x.empresa)), el('span', { className: 'valor' }, nota(x.nota)))),
    el('button', { type: 'button', className: 'bt texto', onclick: () => { top10 = !top10; desenharAlertas(); } }, top10 ? 'Mostrar só 5' : 'Ver os 10'),
    mudou.length ? el('p', { className: 'simples' }, 'Desde o último post: ' + mudou.slice(0, 3).join('; ') + '.') : '',
    el('div', { className: 'rodape' }, el('small', {}, el('b', {}, 'Atualizado em ' + diaMes(d.atualizado).slice(0, 5) + '.'), (ult ? ' Último post: semana de ' + diaMes(ult.semana).slice(0, 5) + '.' : '') + ' Fonte: ', el('a', { href: linkOk(d.link), target: '_blank', rel: 'noopener noreferrer' }, 'Artificial Analysis')),
      botaoPost('top:' + d.atualizado, ideia, antes, depois, pronto))].flat();
}

/* Em cartaz nos cinemas dele. Só links: a compra acontece no Ingresso.com e a Central não vê login nem cartão. */
const CINEMAS = { cineflix: ['Cineflix Aparecida', 'aparecida-de-goiania', '1655'], flamboyant: ['Cinemark Flamboyant', 'goiania', '435'] };
/* Só vale o cinema em que o filme foi visto nos últimos 3 dias: lista parada não fica enganando. */
const ondePassa = (f) => Object.keys(CINEMAS).filter((c) => f.cinemas && Date.now() - Date.parse(f.cinemas[c] + 'T00:00:00-03:00') < 3 * 864e5);
function filmeEmCartaz(f) {
  const onde = ondePassa(f), link = (c) => 'https://www.ingresso.com/filme/' + f.slug + '?city=' + CINEMAS[c][1] + '#cinema=' + CINEMAS[c][2], fora = { target: '_blank', rel: 'noopener noreferrer' };
  const opcoes = el('p', { className: 'cinemas', hidden: true }, onde.map((c) => el('a', Object.assign({ href: link(c) }, fora), CINEMAS[c][0])));
  const b = el('button', { type: 'button', className: 'bt texto', aria: { expanded: 'false', label: 'Comprar ingresso para ' + f.titulo } }, 'Comprar ingresso');
  b.onclick = () => { opcoes.hidden = !opcoes.hidden; b.setAttribute('aria-expanded', String(!opcoes.hidden)); };
  return el('article', { className: 'noticia' }, el('a', Object.assign({ href: link(onde[0]) }, fora), f.titulo),
    el('div', {}, el('small', {}, f.generos), b), opcoes);
}
const listaCartaz = (d) => (d.filmes || []).filter((f) => /^[a-z0-9-]{1,120}$/.test(f.slug) && ondePassa(f).length);
function emCartaz() {
  const c = doSite('cartaz'); if (!c.dados) return [];
  const v = listaCartaz(c.dados);
  return v.length ? [el('h2', {}, 'Em cartaz nos seus cinemas'), v.map(filmeEmCartaz)] : [];
}
function verCinema() {
  const e = doSite('estreias'), b = doSite('bilheteria');
  if (!e.dados || !b.dados) return espera(e.erro ? e : b.erro ? b : {}, ['estreias', 'bilheteria']);
  const iso = (d) => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
  const seg = new Date(); seg.setHours(12, 0, 0, 0); seg.setDate(seg.getDate() - (seg.getDay() + 6) % 7);
  const dia = (n) => { const d = new Date(seg); d.setDate(d.getDate() + n); return iso(d); };
  const filme = (f) => el('article', { className: 'noticia' }, el('a', { href: /^tt\d+$/.test(f.imdb) ? 'https://www.imdb.com/title/' + f.imdb + '/' : 'https://www.imdb.com/find/?q=' + encodeURIComponent(f.titulo), target: '_blank', rel: 'noopener noreferrer' }, f.titulo),
    el('p', { className: 'simples' }, [diaMes(f.estreia).slice(0, 5), f.generos].filter(Boolean).join(' · ')));
  const semanaDe = (t, i, f) => { const v = e.dados.filmes.filter((x) => x.estreia >= dia(i) && x.estreia <= dia(f)).sort((x, y) => x.estreia < y.estreia ? -1 : x.estreia > y.estreia ? 1 : y.popularidade - x.popularidade).slice(0, 12);
    return [el('h2', {}, t), v.length ? v.map(filme) : el('p', { className: 'apoio' }, 'Nenhuma estreia prevista.')]; };
  const dinheiro = (v) => 'US$ ' + (v >= 1e9 ? (v / 1e9).toFixed(2).replace('.', ',') + ' bi' : Math.round(v / 1e6) + ' mi');
  const ano = String(new Date().getFullYear()), topo = (b.dados.anos[ano] || []).slice(0, 5);
  return [...emCartaz(), ...semanaDe('Estreias desta semana', 0, 6), ...semanaDe('Na próxima semana', 7, 13),
    topo.length ? [el('h2', {}, 'Maiores bilheterias de ' + ano), topo.map((f, i) => el('p', { className: 'dolar' }, el('span', {}, (i + 1) + '. ' + f.t), el('span', { className: 'valor' }, dinheiro(f.r))))] : ''].flat();
}

/* ---------- Posts ---------- */
let filtro = 'rascunhos';
const GRUPO = { rascunhos: ['Rascunho', 'Erro'], fila: ['Aprovado'], publicados: ['Publicado'] };
const VAZIO = { rascunhos: 'Nenhum rascunho esperando você.', fila: 'A fila está vazia. Aprove um rascunho para ele entrar aqui.', publicados: 'Nenhum post publicado ainda.' };
const doGrupo = (g) => painel.posts.filter((p) => GRUPO[g].includes(p.status));
ligarSeg('p-filtro', (v) => { filtro = v; desenharPosts(); });
/* Cada post vai para uma rede. Postador antigo não manda o destino: tudo segue como LinkedIn. */
let rede = '';
const temDestino = () => comInstagram() && painel.versao >= 4;
const soIg = (p) => temDestino() && p.destino === 'Instagram';
const osDois = (p) => temDestino() && p.destino === 'Os dois';
const nomeRedeDe = (p) => soIg(p) ? 'Instagram' : osDois(p) ? 'Instagram e LinkedIn' : 'LinkedIn';
ligarSeg('p-rede', (v) => { rede = v; desenharPosts(); });
function abrirPosts(g) { filtro = g; rede = ''; abrir('posts'); }
function desenharPosts() {
  $('p-filtro').querySelectorAll('button').forEach((b) => {
    const v = b.dataset.v;
    b.setAttribute('aria-pressed', String(v === filtro));
    b.textContent = { rascunhos: 'Rascunhos', fila: 'Fila', publicados: 'Publicados' }[v] + (painel && v !== 'publicados' ? ' ' + doGrupo(v).length : '');
  });
  if (!painel) { $('p-corpo').replaceChildren(el('p', { className: 'vazio' }, 'Carregando…')); return; }
  $('p-rede').hidden = !temDestino();
  $('p-rede').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === rede)));
  const lista = doGrupo(filtro).filter((p) => !rede || !temDestino() || nomeRedeDe(p).includes(rede) || (rede === 'Instagram' && !!p.instagram && p.instagram !== 'Separado')).sort((a, b) => filtro === 'fila' ? a.quando - b.quando : b.id - a.id);
  $('p-corpo').replaceChildren(...(lista.length ? lista.map((p) => el('button', { type: 'button', className: 'linha', onclick: () => { aberto = p.id; abrir('post'); } },
    el('small', {}, ['Post ' + p.id, temDestino() ? nomeRedeDe(p) : '', p.status === 'Aprovado' ? 'sai ' + quandoFoi(p.quando) : '', p.imagem ? 'com imagem' : '', p.status === 'Erro' ? 'não saiu' : '', soIg(p) ? '' : seloIg(p)].filter(Boolean).join(' · ')),
    el('span', {}, p.texto))) : [el('p', { className: 'vazio' }, VAZIO[filtro])]));
}
let colado = '';       // o que você escreveu em Nova ideia: não se perde se algo falhar
const parecePronto = (t) => t.length >= 200 || /\n\s*\n/.test(t) || /(^|\s)#[A-Za-zÀ-ÿ]/.test(t);
$('p-nova').onclick = async () => {
  while (cfg || exemplo) {      // se o app travar no meio, não reabre por cima da tela do código
    const t = await perguntar('Nova ideia', 'Escreva uma ideia, cole um link ou cole o post já pronto.', 'Continuar', 'Ex.: retenção de ISS em obra', colado);
    if (t === null) { colado = $('x-campo').value.trim(); return; }
    if (!t) return;
    colado = t;
    let pedido = { acao: 'ideia', texto: t }, andamento = 'Escrevendo o rascunho…';
    if (parecePronto(t)) {
      if (t.length > 3000) { avisar('O LinkedIn aceita até 3.000 caracteres. O seu texto tem ' + t.length + '.', true); continue; }
      const o = await escolher('Parece um post pronto', 'O que eu faço com ele?', [
        ['pronto', 'Usar como está', 'Não gasta o Gemini'],
        ['corrigir', 'Só corrigir o português', 'O Gemini não muda as suas ideias'],
        ['editar', 'Pedir uma mudança', 'Você diz o que o Gemini deve editar'],
        ['ideia', 'Escrever outro a partir dele', 'O Gemini usa o texto só como ideia']]);
      if (!o) continue;
      if (o === 'editar') {
        const m = await perguntar('O que mudar?', 'Em branco, o Gemini só melhora a clareza.', 'Editar', 'Ex.: mais curto, tom mais leve');
        if (m === null) continue;
        pedido = { acao: 'editar', texto: t, pedidoDeMudanca: m };
      } else pedido = { acao: o, texto: t };
      andamento = { pronto: 'Guardando o seu texto…', corrigir: 'Corrigindo o português…', editar: 'Editando o seu texto…', ideia: andamento }[o];
    }
    const r = await fazer(pedido, andamento);
    if (r) { colado = ''; aberto = Math.max(...r.posts.map((p) => p.id)); abrir('post'); }
    return;
  }
};

let imagens = {};      // imagem de cada post, só na memória
let gerada = null;     // imagem nova, esperando você escolher
let prompt = null;     // prompt escrito para o post aberto
let editado = null;    // texto mudado e ainda não salvo
const mudou = () => { const t = $('d-texto'), p = painel && painel.posts.find((x) => x.id === aberto); return vista === 'post' && t && p && t.value !== p.texto; };
async function podeSair() {
  if (ocupado) { avisar('Espere terminar.'); return false; }
  if ((mudou() || mudouIg()) && !await perguntar('Sair sem salvar?', 'O texto que você mudou será perdido.', 'Sair')) return false;
  gerada = null; editado = null; ig = null;
  return true;
}
$('d-voltar').onclick = async () => { if (await podeSair()) abrir('posts'); };

/* ---------- Instagram: a segunda saída do mesmo post. Só aparece se o robô disser que está ligado. ---------- */
let ig = null;         // legenda aberta: { id, texto }
const LIMITE_IG = 2200;
const comInstagram = () => !!painel && painel.instagramLigado === true;
const seloIg = (p) => comInstagram() ? { Publicado: '📸 No Instagram', Junto: '📅 Instagram junto', Separado: '📸 Instagram em post próprio', Erro: '⚠️ Instagram com erro' }[p.instagram] || '' : '';
const mudouIg = () => { const p = ig && painel && painel.posts.find((x) => x.id === ig.id); return vista === 'post' && !!p && ig.id === aberto && ig.texto !== (p.igLegenda || ''); };
function blocoInstagram(p, comTexto) {
  if (!comInstagram() || soIg(p) || !['Aprovado', 'Publicado'].includes(p.status) || p.instagram === 'Publicado' || p.instagram === 'Separado') return [];
  const titulo = el('h2', {}, 'Instagram');
  if (!p.imagem) return [titulo, el('p', { className: 'apoio' }, 'O Instagram exige imagem, e este post não tem.' + (p.status === 'Aprovado' ? ' Coloque uma em Imagem, aqui em cima.' : ''))];
  const botao = (t, classe, acao) => el('button', { type: 'button', className: 'bt ' + classe, onclick: acao }, t);
  // Pede a legenda ao robô e mostra; se ele não a guardou, ela é salva antes de sair
  const buscar = async (acao, andamento) => {
    const r = await comTexto({ acao, id: p.id }, andamento);
    if (!r) return;
    if (!r.legenda) { avisar('O robô não devolveu a legenda. Tente de novo.', true); return; }
    ig = { id: p.id, texto: String(r.legenda) }; desenharPost(); $('d-ig').scrollIntoView({ block: 'center' });
  };
  if (!ig || ig.id !== p.id) {
    return [titulo, botao('📸 Instagram', 'neutro largo', () => {
      if (!p.igLegenda) return buscar('iglegenda', 'Escrevendo a legenda…');
      ig = { id: p.id, texto: p.igLegenda }; desenharPost(); $('d-ig').scrollIntoView({ block: 'center' });
    })];
  }
  const caixa = el('textarea', { id: 'd-ig', rows: 9, value: ig.texto, aria: { label: 'Legenda do Instagram' } }), conta = el('span');
  const salvar = botao('Salvar legenda', 'neutro', async () => { if (await guardar()) desenharPost(); });
  const contar = () => { conta.textContent = caixa.value.length + ' de ' + LIMITE_IG; conta.className = caixa.value.length > LIMITE_IG ? 'ruim' : ''; salvar.hidden = !mudouIg(); };
  caixa.oninput = () => { ig = { id: p.id, texto: caixa.value }; contar(); }; contar();
  // Nada sai com legenda vazia, longa demais ou diferente da que está na tela
  const guardar = async () => {
    if (!caixa.value.trim()) { avisar('Escreva a legenda primeiro.'); return false; }
    if (caixa.value.length > LIMITE_IG) { avisar('O Instagram aceita até 2.200 caracteres. A legenda tem ' + caixa.value.length + '.', true); return false; }
    if (!mudouIg()) return true;
    const r = await fazer({ acao: 'igsalvar', id: p.id, texto: caixa.value }, 'Salvando a legenda…');
    if (!r) return false;
    const novo = painel.posts.find((x) => x.id === p.id);
    ig = { id: p.id, texto: novo && novo.igLegenda ? novo.igLegenda : caixa.value };
    return true;
  };
  const trocar = async (acao, andamento) => { if (!mudouIg() || await perguntar('Trocar a legenda?', 'O que você mudou nela será perdido.', 'Trocar')) buscar(acao, andamento); };
  const erro = p.instagram === 'Erro', junto = p.instagram === 'Junto';
  return [titulo, caixa, el('p', { className: 'conta' }, conta), el('div', { className: 'botoes' }, salvar,
    botao('Publicar no Instagram agora', 'principal', async () => {
      if (!await perguntar('Publicar agora no Instagram?', (erro ? 'A última tentativa deu erro. Antes, veja no Instagram se o post não saiu. ' : '') + 'O post ' + p.id + ' vai para o seu Instagram na hora, com a imagem e esta legenda.', 'Publicar')) return;
      if (!await guardar()) return;
      const r = await fazer({ acao: 'igpublicar', id: p.id }, 'Publicando no Instagram. Pode levar um minuto…');
      if (!r) { if (painel) { await carregar(); if (vista === 'post') desenharPost(); } return; }   // sem resposta: confere a situação antes de deixar repetir
      if (!r.posts) await carregar();
      const novo = painel && painel.posts.find((x) => x.id === p.id);
      if (novo && novo.instagram === 'Publicado') { ig = null; avisar('Publicado no Instagram.'); } else avisar(novo && novo.instagram === 'Erro' ? 'O Instagram deu erro. Veja no Instagram se o post saiu antes de repetir.' : 'O robô ainda não confirmou. Atualize antes de repetir.', true);
      desenharPost();
    }),
    p.status === 'Aprovado' && !junto ? botao('Junto com o LinkedIn', 'neutro', async () => {
      if (!await guardar()) return;
      const r = await fazer({ acao: 'igjunto', id: p.id }, 'Marcando…');
      if (r) { ig = null; desenharPost(); avisar('Marcado: sai no Instagram junto com o LinkedIn.'); } else if (painel) desenharPost();
    }) : '',
    el('div', { className: 'dupla' }, botao('Outra legenda', 'neutro', () => trocar('iglegenda', 'Escrevendo outra legenda…')), botao('Usar texto do LinkedIn', 'neutro', () => trocar('igtexto', 'Copiando o texto do LinkedIn…'))),
    botao('Fechar', 'texto', async () => { if (!mudouIg() || await perguntar('Fechar sem salvar?', 'O que você mudou na legenda será perdido.', 'Fechar')) { ig = null; desenharPost(); } }))];
}

function desenharPost() {
  const p = painel && painel.posts.find((x) => x.id === aberto);
  if (!p) { abrir('posts'); return; }
  const corpo = $('d-corpo'), botao = (t, classe, acao) => el('button', { type: 'button', className: 'bt ' + classe, onclick: acao }, t);
  const voltar = (r) => { if (!r) return; imagens = {}; gerada = null; editado = null; ig = null; abrir('posts'); };
  const ficar = (r) => { if (r) desenharPost(); };
  const partes = [];
  $('d-titulo').textContent = 'Post ' + p.id;
  const selo = seloIg(p);
  if (selo) partes.push(el('p', { className: 'selo' }, p.instagram === 'Publicado' && /^https:\/\/(www\.)?instagram\.com\//.test(p.igLink) ? el('a', { href: p.igLink, target: '_blank', rel: 'noopener noreferrer' }, selo) : selo));

  if (p.status === 'Publicado') {
    partes.push(el('p', { className: 'apoio' }, p.obs), el('p', { className: 'lido' }, p.texto));
    if (/^https:/.test(p.link)) partes.push(el('a', { href: p.link, target: '_blank', rel: 'noopener' }, 'Abrir no LinkedIn'));
    corpo.replaceChildren(...partes, ...blocoInstagram(p, fazer)); return;
  }
  const ig1 = soIg(p), dois = osDois(p), vaiIg = ig1 || dois, nomeRede = ig1 ? 'Instagram' : 'LinkedIn', limite = vaiIg ? LIMITE_IG : 3000, livres = (ig1 ? painel.horariosInstagram : painel.horarios) || [];
  if (p.status === 'Erro') partes.push(el('p', { className: 'erro' }, 'Não consegui confirmar a publicação. Veja no ' + nomeRede + ' se ele saiu antes de aprovar de novo. ' + p.obs));
  if (p.status === 'Aprovado') partes.push(el('p', { className: 'apoio' }, 'Na fila: sai ' + quandoFoi(p.quando)));

  const texto = el('textarea', { id: 'd-texto', value: editado && editado.id === p.id ? editado.texto : p.texto, aria: { label: 'Texto do post' } });
  const conta = el('span'), salvar = botao('Salvar texto', 'neutro', async () => ficar(await fazer({ acao: 'salvar', id: p.id, texto: texto.value })));
  const contar = () => { conta.textContent = texto.value.length + ' de ' + limite; conta.className = texto.value.length > limite ? 'ruim' : ''; salvar.hidden = texto.value === p.texto; };
  texto.oninput = () => { editado = { id: p.id, texto: texto.value }; contar(); }; contar();
  partes.push(texto, el('p', { className: 'conta' }, conta));

  // Se você mexeu no texto, ele é salvo antes de qualquer decisão
  const comTexto = async (corpoPedido, andamento) => {
    if (texto.value !== p.texto && !await fazer({ acao: 'salvar', id: p.id, texto: texto.value })) return null;
    return fazer(corpoPedido, andamento);
  };

  if (temDestino()) {
    const escolha = el('div', { className: 'seg', role: 'group' }, (painel.versao >= 5 ? ['Instagram', 'LinkedIn', 'Os dois'] : ['Instagram', 'LinkedIn']).map((d) => el('button', { type: 'button', className: 'bt-rede', aria: { pressed: String(d === (dois ? 'Os dois' : nomeRede)) }, onclick: async () => {
      if (d === (dois ? 'Os dois' : nomeRede) || ocupado) return;
      if (p.status === 'Aprovado' && !await perguntar('Mudar para ' + d + '?', 'O post sai da fila e volta para os rascunhos.', 'Mudar')) return;
      ficar(await comTexto({ acao: 'destino', id: p.id, destino: d }, 'Mudando o destino…'));
    } }, d === 'Instagram' ? 'Só Instagram' : d)));
    escolha.setAttribute('aria-label', 'Para onde vai este post');
    partes.push(el('h2', {}, 'Vai para'), escolha, dois ? el('p', { className: 'apoio' }, 'Ao aprovar, vira dois posts: um para cada rede, cada um no seu horário.' + (livres[0] && (painel.horariosInstagram || [])[0] ? ' LinkedIn ' + quandoFoi(livres[0]) + ', Instagram ' + quandoFoi(painel.horariosInstagram[0]) + '.' : '')) : '');
  }

  const foto = el('div');
  if (gerada && gerada.id === p.id) {
    foto.append(el('img', { src: gerada.dados, alt: 'Imagem nova para o post ' + p.id }), el('div', { className: 'dupla largo' },
      botao('Usar esta', 'principal', async () => { const r = await comTexto({ acao: 'usar', id: p.id }); if (r) { imagens[p.id] = gerada.dados; gerada = null; desenharPost(); } }),
      botao('Não usar', 'neutro', () => { gerada = null; desenharPost(); })));
  } else if (p.imagem) {
    if (imagens[p.id]) foto.append(el('img', { src: imagens[p.id], alt: 'Imagem do post ' + p.id }));
    else {
      const espera = el('p', { className: 'apoio' }, 'Carregando a imagem…'); foto.append(espera);
      pedir({ acao: 'imagem', id: p.id }).then((r) => { if (r.imagem) { imagens[p.id] = r.imagem; espera.replaceWith(el('img', { src: r.imagem, alt: 'Imagem do post ' + p.id })); } })
        .catch((err) => { espera.textContent = err.message; });
    }
  }
  partes.push(foto);

  const gerar = botao(p.imagem ? 'Gerar outra' : 'Gerar imagem', 'neutro', async () => {
    const r = await comTexto({ acao: 'gerar', id: p.id }, 'Criando a imagem. Leva uns 20 segundos…');
    if (r && r.imagem) { gerada = { id: p.id, dados: r.imagem }; desenharPost(); }
  });
  const pedirPrompt = botao('Criar prompt', vaiIg && !p.imagem && !(prompt && prompt.id === p.id) ? 'principal' : 'neutro', async () => {
    const r = await comTexto({ acao: 'prompt', id: p.id }, 'Escrevendo o prompt…');
    if (r && r.prompt) { prompt = { id: p.id, texto: r.prompt }; desenharPost(); $('d-prompt').scrollIntoView({ block: 'center' }); }
  });
  const enviar = botao('Enviar imagem pronta', 'neutro', () => { $('d-arquivo').value = ''; $('d-arquivo').click(); });
  $('d-arquivo').onchange = async () => {
    const arq = $('d-arquivo').files[0];
    if (!arq) return;
    await mandarArte(arq, assinaArte());
  };
  const mandarArte = async (arq, assinar) => {
    let dados;
    try { dados = await encolher(arq, vaiIg, assinar); } catch (e) { return avisar(e.assinatura ? 'Não consegui colocar o seu logo. Confira a internet e tente de novo.' : 'Não consegui abrir essa imagem. Tente JPG ou PNG.', true); }
    const r = await comTexto({ acao: 'enviarimagem', id: p.id, imagem: dados }, 'Enviando a imagem…');
    if (r) { imagens[p.id] = dados; original = { id: p.id, arq, assinada: assinar }; gerada = null; prompt = null; desenharPost(); }
  };
  const trocarAssinatura = assinaArte() && p.imagem && !gerada && original && original.id === p.id
    ? botao(original.assinada ? 'Tirar o meu logo' : 'Pôr o meu logo', 'texto', () => mandarArte(original.arq, !original.assinada)) : '';
  const bloco = el('div');
  if (prompt && prompt.id === p.id) {
    const caixa = el('textarea', { id: 'd-prompt', rows: 8, readOnly: true, value: prompt.texto, aria: { label: 'Prompt da imagem' } });
    bloco.append(caixa, el('p', { className: 'apoio' }, assinaArte() ? 'Cole no Gemini, sem anexar nada. Depois toque em Enviar imagem pronta: o app coloca o seu logo no rodapé.' : 'Cole no Gemini com o seu emblema anexado. Depois toque em Enviar imagem pronta.'),
      el('div', { className: 'dupla largo' },
        botao('Copiar', 'principal', async () => { try { await navigator.clipboard.writeText(prompt.texto); avisar('Prompt copiado.'); } catch (e) { caixa.focus(); caixa.select(); avisar('Toque em Copiar no menu que apareceu.'); } }),
        el('a', { className: 'bt neutro', href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener' }, 'Abrir o Gemini')));
  }
  const imagem = [el('h2', {}, 'Imagem'), vaiIg && !p.imagem ? el('p', { className: 'apoio' }, 'O Instagram exige imagem. Crie o prompt, gere no Gemini e envie a arte aqui.') : '', el('div', { className: 'dupla' }, vaiIg ? [pedirPrompt, gerar] : [gerar, pedirPrompt]), bloco, enviar, trocarAssinatura];
  const descartar = botao('Descartar', 'texto perigo', async () => { if (await perguntar('Descartar o post ' + p.id + '?', 'Ele sai do app e do Telegram, mas continua na planilha.', 'Descartar')) voltar(await fazer({ acao: 'descartar', id: p.id })); });
  const semImagem = p.imagem && !gerada ? botao('Tirar a imagem', 'texto', async () => { const r = await fazer({ acao: 'semimagem', id: p.id }); delete imagens[p.id]; ficar(r); }) : '';

  if (p.status === 'Aprovado') {
    const quando = el('input', { type: 'datetime-local', value: local(p.quando) });
    partes.push(el('div', { className: 'botoes' }, salvar,
      el('label', { className: 'campo' }, el('span', {}, 'Dia e hora de sair'), quando),
      botao('Mudar data', 'neutro', async () => { const ms = new Date(quando.value).getTime(); if (!(ms > Date.now())) return avisar('Escolha uma data futura.'); ficar(await comTexto({ acao: 'data', id: p.id, quando: ms })); }),
      botao('Publicar agora', 'principal', async () => {
        if (await perguntar('Publicar agora no ' + nomeRede + '?', 'O post ' + p.id + ' vai para o seu ' + (ig1 ? 'Instagram' : 'perfil') + ' na hora' + (p.imagem ? ', com a imagem.' : ', sem imagem.') + (comInstagram() && p.instagram === 'Junto' ? ' Ele também está marcado para sair no Instagram.' : ''), 'Publicar')) {
          const r = await comTexto({ acao: 'publicar', id: p.id }, 'Publicando…');
          if (r) { filtro = 'publicados'; voltar(r); } else if (painel) abrir('posts');
        }
      }),
      botao('Tirar da fila', 'texto', async () => ficar(await comTexto({ acao: 'tirar', id: p.id })))), el('div', { className: 'botoes' }, ...imagem, semImagem), ...blocoInstagram(p, comTexto));
  } else {
    const falta = vaiIg && !p.imagem;
    if (falta) partes.push(el('div', { className: 'botoes' }, ...imagem));
    // Aprovar em outra data: o Postador já aprova e agenda no mesmo pedido
    const dia = el('input', { type: 'datetime-local', value: local(livres[0] || Date.now() + 864e5) });
    const outra = el('div', { className: 'botoes', hidden: true }, el('label', { className: 'campo' }, el('span', {}, 'Dia e hora de sair'), dia),
      botao('Confirmar esta data', 'principal', async () => {
        const ms = new Date(dia.value).getTime(); if (!(ms > Date.now())) return avisar('Escolha uma data futura.');
        const r = await comTexto({ acao: 'data', id: p.id, quando: ms }, 'Aprovando…'); if (r) { filtro = 'fila'; voltar(r); avisar('Aprovado: sai ' + quandoFoi(ms) + '.'); }
      }));
    const abreData = botao('Aprovar em outra data', 'neutro', () => { outra.hidden = !outra.hidden; abreData.setAttribute('aria-expanded', String(!outra.hidden)); });
    abreData.setAttribute('aria-expanded', 'false');
    partes.push(el('div', { className: 'botoes' }, salvar,
      botao(falta ? 'Aprovar (falta a imagem)' : dois ? 'Aprovar nas duas redes' : 'Aprovar' + (livres[0] ? ' · sai ' + quandoFoi(livres[0]) : ''), falta ? 'neutro' : 'principal', async () => { const r = await comTexto({ acao: 'aprovar', id: p.id }); if (r) { filtro = 'fila'; voltar(r); } }),
      abreData, outra,
      botao('Pedir mudança', 'neutro', async () => {
        const t = await perguntar('O que mudar?', 'Em branco, o Gemini escreve outra versão do zero.' + (mudou() ? ' As suas mudanças no texto serão perdidas.' : ''), 'Refazer', 'Ex.: mais curto, sem lista');
        if (t !== null) { const r = await fazer({ acao: 'refazer', id: p.id, texto: t }, 'Reescrevendo…'); if (r) { editado = null; prompt = null; } ficar(r); }
      })), el('div', { className: 'botoes' }, ...(falta ? [] : imagem), semImagem, descartar));
  }
  corpo.replaceChildren(...partes);
}
/** Deixa a arte em JPG com até 1600 pixels: leve para enviar e nítida.
    Para o Instagram, completa com preto o que faltar para caber na proporção aceita (de 4:5 a 1,91:1), sem cortar nada. */
const assinaArte = () => !!painel && painel.versao >= 6;   // o Postador antigo ainda pede o emblema dentro da arte
let original = null;   // última imagem enviada, só na memória, para tirar ou pôr o logo sem escolher de novo
async function assinarRodape(c, w, h) {
  const logo = new Image(); logo.src = 'logo-assinatura.png';
  try { await logo.decode(); } catch (e) { throw Object.assign(new Error('logo'), { assinatura: true }); }
  const m = Math.min(w, h), faixa = Math.round(m * 0.1), some = Math.round(m * 0.07);
  const g = c.createLinearGradient(0, h - faixa - some, 0, h);
  g.addColorStop(0, 'rgba(8,11,15,0)'); g.addColorStop(some / (faixa + some), 'rgba(8,11,15,.94)'); g.addColorStop(1, 'rgba(8,11,15,.97)');
  c.fillStyle = g; c.fillRect(0, h - faixa - some, w, faixa + some);
  const alt = m * 0.072, larg = alt * logo.naturalWidth / logo.naturalHeight, vao = m * 0.016;
  c.font = '600 ' + Math.round(m * 0.032) + 'px -apple-system, system-ui, "Segoe UI", sans-serif';
  c.textBaseline = 'middle'; c.fillStyle = '#eef4f6';
  const x = (w - larg - vao - c.measureText('HAlexandre').width) / 2, y = h - faixa / 2;
  c.drawImage(logo, x, y - alt / 2, larg, alt);
  c.fillText('HAlexandre', x + larg + vao, y);
}
async function encolher(arq, paraIg, assinar) {
  const foto = await createImageBitmap(arq);
  const k = Math.min(1, 1600 / Math.max(foto.width, foto.height));
  const w = Math.round(foto.width * k), h = Math.round(foto.height * k);
  const tela = el('canvas', { width: paraIg ? Math.max(w, Math.ceil(h * 0.8)) : w, height: paraIg ? Math.max(h, Math.ceil(w / 1.91)) : h });
  const c = tela.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, tela.width, tela.height);
  c.drawImage(foto, Math.round((tela.width - w) / 2), Math.round((tela.height - h) / 2), w, h);
  if (assinar) await assinarRodape(c, tela.width, tela.height);
  return tela.toDataURL('image/jpeg', 0.9);
}
const local = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };

/* ---------- Contas de Casa ----------
   Fala direto com o robô das contas, com endereço e senha só dele, que ficam no mesmo cofre. */
let casa = null, casaLendo = false, casaErro = '';
const reais = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
const num = (v) => String(v).replace('.', ',');
const diaCurto = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const nomeMes = (iso) => iso ? MESES[Number(iso.slice(5, 7)) - 1] : '–';
const CORES = { verde: 'Verde', amarela: 'Amarela', vermelha1: 'Vermelha 1', vermelha2: 'Vermelha 2' };
const hojeIso = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
const casaLigada = () => exemplo || !!(cfg && cfg.casa);

const pedirCasa = (corpo, conexao) => pedir(corpo, Object.assign({ quem: 'O robô das contas' }, conexao || cfg && cfg.casa));
function erroCasa(t) { $('h-erro').textContent = t || ''; $('h-erro').hidden = !t; }
function senhaDaCasaMudou() { if (cfg) delete cfg.casa; casa = null; casaCaiu = true; erroCasa('A senha das contas mudou. Conecte de novo.'); }
async function lerCasa() {
  if (casaLendo || !casaLigada()) return;
  casaLendo = true; casaErro = ''; if (vista === 'casa') desenharCasa();
  try { casa = await pedirCasa({ acao: 'casa' }); guardarResumo('c', { contas: daCasa() }); } catch (e) { if (e.senha) senhaDaCasaMudou(); else casaErro = e.message; }
  casaLendo = false; if (vista === 'casa') desenharCasa(); if (vista === 'inicio') desenharInicio();
}
$('h-atualizar').onclick = lerCasa;
$('h-conectar').onsubmit = async (e) => {
  e.preventDefault();
  const url = $('h-url').value.trim(), senha = $('h-senha').value.trim();
  if (!URL_OK.test(url)) return erroCasa('O endereço começa com https://script.google.com e termina em /exec.');
  if (!senha) return erroCasa('Digite a senha.');
  erroCasa(); $('h-ir').disabled = true; $('h-ir').textContent = 'Conectando…';
  try {
    const nova = { url: enviarPara(url), senha }, r = await pedirCasa({ acao: 'casa' }, nova);
    if (!r.casa) throw new Error('Esse endereço é de outro robô. Use o do HAlexandre Contas.');
    casa = r; trava.guardar = nova; modoTrava('guardar'); esperar();   // o cofre só fecha com o código
  } catch (err) { erroCasa(err.message); }
  $('h-ir').disabled = false; $('h-ir').textContent = 'Conectar';
};

/** Manda uma anotação para o robô. Devolve true se ele guardou. */
async function anotar(corpo) {
  if (ocupado) return false;
  ocupado = true; estado('Salvando…'); travarBotoes(true);
  let r = null;
  try { r = await pedirCasa(Object.assign({ pedido: novoPedido() }, corpo)); }
  catch (e) { if (e.senha) senhaDaCasaMudou(); else avisar(e.message, true); }
  ocupado = false; estado(''); travarBotoes(false);
  if (r && r.confirmar) return await perguntar('Confira o número', r.confirmar, 'Está certo') ? anotar(Object.assign({}, corpo, { certo: true })) : false;
  if (r) { casa = r; guardarResumo('c', { contas: daCasa() }); if (r.aviso) avisar(r.aviso, r.aviso.length > 60); }
  desenharCasa();
  return !!r;
}

/** Janela com campos: [nome, rótulo, propriedades]. Devolve os valores, ou null se cancelar. */
function preencher(titulo, texto, campos, sim, conferir) {
  return new Promise((fim) => {
    $('f-titulo').textContent = titulo; $('f-texto').textContent = texto; $('f-sim').textContent = sim; $('f-erro').hidden = true;
    const caixas = campos.map(([, , p]) => el('input', Object.assign({ type: 'text', autocomplete: 'off' }, p)));
    $('f-campos').replaceChildren(...campos.map(([, rotulo], i) => el('label', { className: 'campo' }, el('span', {}, rotulo), caixas[i])));
    const sair = (v) => { $('ficha').close(); fim(v); };
    $('f-form').onsubmit = (e) => {
      e.preventDefault();
      const v = Object.fromEntries(campos.map(([n], i) => [n, caixas[i].value.trim()])), erro = conferir(v);
      if (erro) { $('f-erro').textContent = erro; $('f-erro').hidden = false; } else sair(v);
    };
    $('f-nao').onclick = () => sair(null);
    $('ficha').oncancel = (e) => { e.preventDefault(); sair(null); };
    $('ficha').showModal(); caixas[0].focus();
  });
}
const NUMERO = /^\d[\d.]*(,\d+)?$/;
const campoNumero = (n, rotulo, dica) => [n, rotulo, { inputMode: 'decimal', placeholder: dica }];
const campoData = (n, rotulo, valor) => [n, rotulo, { type: 'date', value: valor }];
async function anotarLeitura(id) {
  const c = casa.contas[id], u = c.ultima;
  const v = await preencher('Leitura da ' + c.nome.toLowerCase(), (u ? 'A última foi ' + num(u.leitura) + ', em ' + diaCurto(u.data) + '.' : '') + (id === 'agua' ? ' Use só os números pretos.' : ''),
    [campoNumero('leitura', 'Número do relógio', u ? num(u.leitura) : ''), campoData('data', 'Dia da leitura', hojeIso())], 'Anotar',
    (x) => !NUMERO.test(x.leitura) ? 'Digite só o número do relógio.' : !x.data ? 'Escolha o dia.' : x.data > hojeIso() ? 'Esse dia ainda não chegou.' : '');
  if (v) anotar(Object.assign({ acao: 'leitura', conta: id }, v));
}
async function anotarConta(id) {
  const c = casa.contas[id];
  const v = await preencher('Chegou a conta de ' + c.nome.toLowerCase(), 'Use os dados do talão. A data é a da leitura, não a do vencimento.',
    [campoNumero('leitura', 'Leitura atual', ''), campoData('data', 'Data da leitura', ''), campoNumero('valor', 'Total da conta (R$)', '0,00'), campoData('proxima', 'Próxima leitura, se o talão mostrar', '')], 'Guardar conta',
    (x) => !NUMERO.test(x.leitura) ? 'Confira a leitura atual.' : !x.data ? 'Escolha a data da leitura.' : x.data > hojeIso() ? 'A data da leitura ainda não chegou.' : !NUMERO.test(x.valor) ? 'Confira o total. Exemplo: 63,58' : x.proxima && x.proxima <= x.data ? 'A próxima leitura precisa ser depois desta.' : '');
  if (v) anotar(Object.assign({ acao: 'conta', conta: id }, v));
}
async function trocarBandeira() {
  const b = casa.bandeira, br = (m) => m.slice(5) + '/' + m.slice(0, 4);
  const mes = await escolher('Bandeira da luz', 'De qual mês?', [[b.mes, br(b.mes), 'Mês atual'], [b.proximo, br(b.proximo), 'Mês que vem']], 'Cancelar');
  const cor = mes && await escolher('Bandeira de ' + br(mes), 'A cor vem escrita no talão e no site da Aneel.', Object.entries(CORES).map(([k, n]) => [k, n, k === b.cor && mes === b.mes ? 'Em uso agora' : '']), 'Cancelar');
  if (cor) anotar({ acao: 'bandeira', mes, cor });
}

function colunas(c) {
  // O relógio em cada talão: parte da leitura do último e desconta o consumo dos anteriores.
  const h = c.historico.filter((x) => x.consumo > 0).slice(-5), l = h.map((x) => ({ v: x.valor, uso: x.consumo, nome: nomeMes(x.data) })), fim = h.length - 1;
  if (fim >= 0 && c.inicio && h[fim].data === c.desde) {
    let r = c.inicio;
    for (let i = fim; i >= 0; i--) { l[i].leitura = r; r = Math.round((r - h[i].consumo) * 10) / 10; }
  }
  if (c.valor != null) l.push({ v: c.valor, uso: c.fecha, nome: nomeMes(c.fim), agora: true, leitura: c.inicio ? Math.round(c.inicio + c.fecha) : null });
  if (l.length < 2) return [];
  const maior = Math.max(1, ...l.map((x) => x.uso));   // a altura e a linha seguem o consumo, não o preço
  const alt = l.map((x) => Math.max(3, Math.round(x.uso / maior * 76))), n = l.length;
  // Linha por cima das barras: sobe ou desce de uma conta para a outra.
  const svg = (t, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); Object.entries(a).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  const risco = svg('svg', { viewBox: '0 0 ' + n * 100 + ' 76', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  risco.append(svg('polyline', { points: alt.map((a, k) => (k * 100 + 50) + ',' + (76 - a + 12)).join(' '), 'vector-effect': 'non-scaling-stroke' }));
  const mudou = (k) => {
    if (!k) return el('em', {}, '\u00a0');
    const d = Math.round((l[k].uso - l[k - 1].uso) * 10) / 10;
    return !d ? el('em', {}, 'igual') : el('em', { className: d > 0 ? 'subiu' : 'baixou', aria: { label: (d > 0 ? 'subiu ' : 'baixou ') + num(Math.abs(d)) + ' ' + c.un } }, (d > 0 ? '▲ ' : '▼ ') + num(Math.abs(d)));
  };
  return [el('p', { className: 'apoio legenda' }, 'Leitura do relógio e valor da conta'), el('div', { className: 'grafico' }, el('ul', { className: 'colunas', aria: { label: 'Consumo das últimas contas e a previsão, em ' + c.un } }, l.map((x, k) => {
    const barra = el('i', {}, num(x.uso)); barra.style.height = alt[k] + 'px';
    return el('li', { className: x.agora ? 'agora' : '' }, x.leitura ? el('b', {}, num(x.leitura)) : '', el('span', {}, 'R$ ' + x.v.toFixed(0)), barra, el('small', {}, x.agora ? 'prevista' : x.nome), mudou(k));
  })), risco), el('p', { className: 'apoio legenda fim' }, 'Na barra, o consumo em ' + c.un + '. ▲ gastou mais e ▼ gastou menos que na conta anterior.')];
}
function medidor(id, c) {
  const partes = [el('h2', {}, c.nome)], fato = (a, b) => el('div', {}, el('dt', {}, a), el('dd', {}, b));
  if (c.falta) partes.push(el('p', { className: 'apoio' }, c.falta === 'conta' ? 'Anote a última conta ou uma leitura para começar.' : 'Anote outra leitura em alguns dias para eu prever.'));
  else {
    const dif = c.valor != null && c.anterior ? c.valor - c.anterior : 0;
    partes.push(el('p', { className: 'preve' }, c.valor == null ? num(c.fecha) + ' ' + c.un : reais(c.valor)),
      el('p', { className: 'apoio' }, 'Previsão para a leitura de ' + diaCurto(c.fim) + '. ' + (!c.anterior || c.valor == null ? '' : Math.abs(dif) < 3 ? 'Parecido com a última conta.' : reais(Math.abs(dif)) + (dif > 0 ? ' a mais' : ' a menos') + ' que a última.')));
    const ultima = c.ultima ? fato('Última leitura', num(c.ultima.leitura) + ', em ' + diaCurto(c.ultima.data)) : '';
    if (c.dias) partes.push(el('dl', { className: 'fatos' }, ultima,
      c.ate != null ? fato('Se fechasse em ' + diaCurto(c.ultima.data), reais(c.ate)) : '',
      fato('Gasto desde ' + diaCurto(c.desde), num(c.consumo) + ' ' + c.un + ' em ' + c.dias + (c.dias === 1 ? ' dia' : ' dias')),
      fato('Por dia', num((c.consumo / c.dias).toFixed(id === 'agua' ? 2 : 1)) + ' ' + c.un + (c.normal ? ' (sua média: ' + num(c.normal.toFixed(id === 'agua' ? 2 : 1)) + ')' : '')),
      fato('Deve fechar em', num(c.fecha) + ' ' + c.un)));
    else partes.push(el('dl', { className: 'fatos' }, ultima), el('p', { className: 'aviso' }, 'Ainda sem leitura depois do último talão: usei a sua média.'));
    if (c.passou) partes.push(el('p', { className: 'aviso' }, 'Já passou da data. Quando o talão chegar, toque em Chegou a conta.'));
    else if (c.dias && Date.now() - new Date(c.ultima.data + 'T12:00') > 5 * 864e5) partes.push(el('p', { className: 'aviso' }, 'A última leitura é de ' + diaCurto(c.ultima.data) + '. Anote outra para acertar mais.'));
  }
  partes.push(...colunas(c), el('div', { className: 'dupla' },
    el('button', { type: 'button', className: 'bt principal', onclick: () => anotarLeitura(id) }, 'Anotar leitura'),
    el('button', { type: 'button', className: 'bt neutro', onclick: () => anotarConta(id) }, 'Chegou a conta')));
  return el('article', { className: 'medidor' }, partes);
}
function desenharCasa() {
  const ligada = casaLigada();
  $('h-conectar').hidden = ligada; $('h-atualizar').hidden = !ligada;
  if (!ligada) { $('h-corpo').replaceChildren(); return; }
  estado(casaLendo && casa ? 'Atualizando…' : '');
  const partes = [];
  if (casaErro) partes.push(el('p', { className: 'erro vazio', role: 'alert' }, casaErro));
  if (!casa) partes.push(casaErro ? el('button', { type: 'button', className: 'bt neutro largo', onclick: lerCasa }, 'Tentar de novo') : el('p', { className: 'vazio', role: 'status' }, 'Carregando…'));
  else {
    const b = casa.bandeira;
    partes.push(...['luz', 'agua'].filter((k) => casa.contas[k]).map((k) => medidor(k, casa.contas[k])),
      el('div', { className: 'rodape' }, el('span', {}, 'Bandeira da luz: ' + (CORES[b.cor] || b.cor) + (b.certa ? '' : ' (confira)')), el('button', { type: 'button', className: 'bt texto', onclick: trocarBandeira }, 'Trocar')),
      casa.desfazer ? el('div', { className: 'rodape' }, el('span', {}, 'Digitou errado?'), el('button', { type: 'button', className: 'bt texto', onclick: async () => { if (await perguntar('Desfazer a última anotação?', 'Vale também para o que foi mandado pelo Telegram.', 'Desfazer')) anotar({ acao: 'desfazer' }); } }, 'Desfazer a última')) : '',
      el('p', { className: 'vazio' }, 'É uma estimativa. Quanto mais leituras, mais certa.'));
  }
  $('h-corpo').replaceChildren(...partes.filter(Boolean));
}

/* ---------- Robôs ---------- */
function desenharRobos() {
  const v = painel && painel.vigia;
  if (!painel) { $('b-corpo').replaceChildren(el('p', { className: 'vazio' }, 'Carregando…')); return; }
  if (!v) { $('b-corpo').replaceChildren(el('p', { className: 'vazio' }, 'Ainda não conferi os robôs. Toque em Conferir agora. Para conferir todo dia, rode na planilha do Postador o item 7 do menu.')); return; }
  const ruins = v.itens.filter((i) => i.ok === false).length;
  $('b-corpo').replaceChildren(
    el('p', { className: 'apoio' }, (ruins ? ruins + (ruins === 1 ? ' precisa' : ' precisam') + ' de atenção' : 'Nenhum problema encontrado') + ' · ' + quandoFoi(v.quando)),
    ...v.itens.slice().sort((a, b) => (a.ok === false ? 0 : 1) - (b.ok === false ? 0 : 1)).map((i) =>
      el('div', { className: 'robo' + (i.ok === true ? ' bem' : i.ok === false ? ' mal' : '') }, el('i', { aria: { hidden: 'true' } }), el('span', {}, i.nome), el('small', {}, i.detalhe))));
}
$('b-conferir').onclick = async () => { if (await fazer({ acao: 'conferir' }, 'Conferindo os robôs…')) desenharRobos(); };

/* ---------- Conectar ---------- */
function erroConectar(t) { $('c-erro').textContent = t || ''; $('c-erro').hidden = !t; }
$('f-conectar').onsubmit = async (e) => {
  e.preventDefault();
  const url = $('c-url').value.trim(), senha = $('c-senha').value.trim();
  if (!URL_OK.test(url)) return erroConectar('O endereço começa com https://script.google.com e termina em /exec.');
  if (!senha) return erroConectar('Digite a senha.');
  erroConectar(); $('c-ir').disabled = true; $('c-ir').textContent = 'Conectando…';
  try {
    const nova = { url: enviarPara(url), senha };
    painel = await pedir({ acao: 'inicio' }, nova);
    cfg = nova; $('c-senha').value = ''; $('c-url').value = '';
    modoTrava('criar');
  } catch (err) { erroConectar(err.message); }
  $('c-ir').disabled = false; $('c-ir').textContent = 'Conectar';
};
function senhaMudou() {
  guarda.tirar('cofre'); guarda.tirar('resumo'); cfg = null; painel = null; casa = null;
  mostrarApp(false); erroConectar('A senha mudou. Conecte de novo com a senha atual.');
}
$('c-exemplo').onclick = () => { exemplo = true; $('a-exemplo').hidden = false; $('r-ajustes').hidden = true; $('r-tempo-c').hidden = true; mostrarApp(true); abrir('inicio'); carregar(); };
$('a-sair-exemplo').onclick = () => location.reload();
$('r-sair').onclick = async () => { if (await perguntar('Desconectar este aparelho?', 'O endereço e a senha são apagados daqui. Os seus posts não mudam.', 'Desconectar')) { guarda.limpar(); location.reload(); } };

/* ---------- Código de 6 números: abre o cofre com o endereço e a senha ---------- */
const TEMPOS = [1, 5, 15, 60], N = 6;
const folga = () => { const t = guarda.ler('tempo'); return (TEMPOS.includes(t) ? t : 60) * 60000; };
const trava = { modo: '', digitos: '', primeiro: '', toque: Date.now(), ocupado: false };
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const deB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function chaveDo(codigo, sal) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(codigo), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: 600000 }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function fecharCofre(codigo, valor) {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const dados = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveDo(codigo, sal), new TextEncoder().encode(JSON.stringify(valor)));
  return guarda.por('cofre', { sal: b64(sal), iv: b64(iv), dados: b64(dados) });
}
async function abrirCofre(codigo) {
  const c = guarda.ler('cofre');
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(c.iv) }, await chaveDo(codigo, deB64(c.sal)), deB64(c.dados)))); } catch (e) { return null; }
}
const TITULOS = { abrir: 'Digite seu código', criar: 'Crie um código de 6 números', repetir: 'Digite o mesmo código outra vez', atual: 'Digite o código atual', guardar: 'Digite seu código para guardar a conexão' };
const erroTrava = (t) => { $('k-erro').textContent = t || ''; };
function modoTrava(modo) {
  trava.modo = modo; trava.digitos = '';
  $('k-titulo').textContent = TITULOS[modo];
  $('k-esqueci').hidden = modo !== 'abrir';
  $('k-cancelar').hidden = !(modo === 'atual' || modo === 'guardar' || ((modo === 'criar' || modo === 'repetir') && guarda.ler('cofre')));
  pontos();
  if (!$('trava').open) { $('trava').showModal(); $('trava').focus(); }
}
function pontos() {
  const n = trava.digitos.length;
  $('k-pontos').querySelectorAll('i').forEach((p, i) => p.classList.toggle('cheio', i < n));
  $('k-pontos').setAttribute('aria-label', n ? n + ' de 6 números digitados' : 'Nenhum número digitado');
}
function trancar() {
  cfg = null; casa = null; erroTrava('');
  if ($('caixa').open) $('x-nao').click();
  if ($('ficha').open) $('f-nao').click();
  modoTrava('abrir'); esperar();
}
function destrancar() { trava.toque = Date.now(); trava.modo = ''; trava.digitos = ''; trava.primeiro = ''; trava.guardar = null; erroTrava(''); $('trava').close(); }
$('trava').addEventListener('cancel', (e) => e.preventDefault());
$('trava').addEventListener('close', () => { if (trava.modo) $('trava').showModal(); });

let relogioTrava;
function esperar() {
  clearTimeout(relogioTrava);
  const e = guarda.ler('erros'), falta = e ? Math.ceil((e.ate - Date.now()) / 1000) : 0;
  const preso = falta > 0 && ['abrir', 'atual', 'guardar'].includes(trava.modo);
  $('k-teclas').querySelectorAll('[data-n]').forEach((b) => { b.disabled = preso; });
  if (preso) { erroTrava('Muitas tentativas. Espere ' + falta + (falta === 1 ? ' segundo.' : ' segundos.')); relogioTrava = setTimeout(esperar, 1000); }
  else if (/^Muitas/.test($('k-erro').textContent)) erroTrava('');
  return preso;
}
async function digitar(n) {
  if (trava.ocupado || !trava.modo || trava.digitos.length >= N || esperar()) return;
  erroTrava(''); trava.digitos += n; pontos();
  if (trava.digitos.length < N) return;
  trava.ocupado = true;
  const codigo = trava.digitos, modo = trava.modo;
  try {
    if (modo === 'criar') {
      if (/^(\d)\1+$/.test(codigo) || '01234567890'.includes(codigo) || '09876543210'.includes(codigo)) { modoTrava('criar'); erroTrava('Código fácil demais. Escolha outro.'); return; }
      await new Promise((r) => setTimeout(r, 150)); trava.primeiro = codigo; modoTrava('repetir'); return;
    }
    if (modo === 'repetir') {
      if (codigo !== trava.primeiro) { modoTrava('criar'); erroTrava('Os códigos não são iguais. Comece de novo.'); return; }
      if (!await fecharCofre(codigo, cfg)) { modoTrava('criar'); erroTrava('Não consegui guardar neste aparelho.'); return; }
      destrancar(); entrar(); avisar('Código criado.'); return;
    }
    erroTrava('Abrindo…');
    const aberta = await abrirCofre(codigo);
    if (aberta) {
      guarda.tirar('erros'); cfg = aberta;
      if (modo === 'guardar') {
        cfg.casa = trava.guardar;
        if (!await fecharCofre(codigo, cfg)) { delete cfg.casa; trava.digitos = ''; pontos(); erroTrava('Não consegui guardar neste aparelho.'); return; }
        $('h-senha').value = ''; $('h-url').value = ''; destrancar(); casaCaiu = false; casaErro = ''; guardarResumo('c', { contas: daCasa() }); desenharCasa(); avisar('Contas de Casa conectadas.'); return;
      }
      if (modo === 'atual') { erroTrava(''); modoTrava('criar'); } else { destrancar(); entrar(); }
      return;
    }
    const n5 = ((guarda.ler('erros') || {}).n || 0) + 1;
    // a partir do 5º erro: 30 s, 1 min, 2 min... até 15 min
    guarda.por('erros', { n: n5, ate: n5 < 5 ? 0 : Date.now() + Math.min(900, 30 * 2 ** (n5 - 5)) * 1000 });
    trava.digitos = ''; pontos(); erroTrava('Código errado.'); esperar();
  } finally { trava.ocupado = false; }
}
$('k-teclas').addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (b) digitar(b.dataset.n); });
$('k-apagar').onclick = () => { if (!trava.ocupado) { trava.digitos = trava.digitos.slice(0, -1); pontos(); } };
$('trava').addEventListener('keydown', (e) => { if (/^\d$/.test(e.key)) digitar(e.key); else if (e.key === 'Backspace') $('k-apagar').click(); });
$('k-cancelar').onclick = () => { if (trava.guardar) casa = null; destrancar(); };
$('k-esqueci').onclick = () => {
  if (!confirm('O app vai apagar deste aparelho o endereço e a senha. Os seus posts não mudam.\n\nDepois é só conectar de novo. Continuar?')) return;
  guarda.limpar(); location.reload();
};
$('r-trancar').onclick = trancar;
$('r-codigo').onclick = () => { erroTrava(''); modoTrava('atual'); esperar(); };
$('r-tempo').value = String(folga() / 60000);
$('r-tempo').onchange = () => { guarda.por('tempo', Number($('r-tempo').value)); avisar('O app pede o código depois de ' + $('r-tempo').selectedOptions[0].textContent + ' sem uso.'); };
['pointerdown', 'keydown', 'scroll', 'input'].forEach((t) => document.addEventListener(t, () => { trava.toque = Date.now(); }, { capture: true, passive: true }));
const passou = () => cfg && !trava.modo && !exemplo && !ocupado && guarda.ler('cofre') && Date.now() - trava.toque > folga();
setInterval(() => { if (passou()) trancar(); }, 5000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || exemplo) return;
  if (passou()) trancar(); else if (cfg && !trava.modo && !ocupado) { carregar(); if (vista === 'casa' || vista === 'inicio') lerCasa(); }
});

/* ---------- Início ---------- */
$('versao').textContent = 'Versão ' + VERSAO + ', atualizada em ' + ATUALIZADA;
let entrou = false;
function entrar() {
  mostrarApp(true);
  if (!entrou) { entrou = true; abrir('inicio'); }
  if (!painel || vista === 'inicio') desenhar();
  carregar();   // depois de desbloquear, confere tudo de novo
}

/* ---------- Dados de exemplo ---------- */
const fazConta = { posts: [
  { id: 4, texto: 'A nota chega, o valor bate, mas a retenção ficou de fora.\n\nEste é um texto de exemplo.\n\n#Exemplo', status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false },
  { id: 3, texto: 'Outro rascunho de exemplo, curto e direto.', status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false },
  { id: 2, texto: 'Post de exemplo que já está na fila.', status: 'Aprovado', quando: Date.now() + 3 * 864e5, link: '', obs: '', imagem: false },
  { id: 5, destino: 'Instagram', texto: 'Post de exemplo só para o Instagram.\n\n#exemplo', status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false },
  { id: 1, texto: 'Post de exemplo já publicado.', status: 'Publicado', quando: 0, link: '', obs: 'Publicado (exemplo)', imagem: false }] };
function casaExemplo() {
  const h = (dias) => { const d = new Date(Date.now() + dias * 864e5); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const hist = (l, un) => l.map((v, i) => ({ data: h(-20 - 30 * (l.length - 1 - i)), consumo: Math.round(v * un), dias: 30, valor: v }));
  return { ok: true, casa: 1, desfazer: false, bandeira: { mes: h(0).slice(0, 7), cor: 'verde', certa: true, proximo: h(31).slice(0, 7) }, contas: {
    luz: { nome: 'Luz', un: 'kWh', falta: '', valor: 210.4, ate: 132.1, fecha: 190, consumo: 120, dias: 20, normal: 5.8, desde: h(-20), inicio: 1000, fim: h(10), ultima: { data: h(0), leitura: 1120 }, anterior: 190, historico: hist([180, 205, 190], 0.9) },
    agua: { nome: 'Água', un: 'm³', falta: '', valor: 90, ate: 70, fecha: 8, consumo: 5, dias: 20, normal: 0.27, desde: h(-20), inicio: 200, fim: h(10), ultima: { data: h(0), leitura: 205 }, anterior: 91, historico: hist([85, 98, 91], 0.09) } } };
}
async function apiExemplo(p) {
  await new Promise((r) => setTimeout(r, 250));
  if (p.acao === 'casa') return casaExemplo();
  if (p.acao === 'pratica') return { ok: true, ligado: true, itens: [1, 2].map((n) => ({ link: 'https://usefulai.com/stories/exemplo-' + n, tema: n === 1 ? 'provas' : 'casa', quando: Date.now(), ferramenta: 'IA de exemplo',
    titulo: 'História de exemplo ' + n + ': um título do tamanho que costuma chegar', problema: 'Uma frase de exemplo sobre a pessoa e o problema dela.', oQueFez: 'O que a pessoa fez com a IA, em duas ou três frases de exemplo.',
    resultado: 'No que deu, com os limites.', comando: 'Você é meu professor de [matéria]. Faça uma pergunta por vez e espere minha resposta.', tempo: '10 minutos', custo: 'Grátis' })) };
  if (['leitura', 'conta', 'bandeira', 'desfazer'].includes(p.acao)) return Object.assign(casaExemplo(), { aviso: 'Anotado (exemplo, nada foi guardado).' });
  const post = fazConta.posts.find((x) => x.id === p.id);
  const base = () => ({ ok: true, versao: 6, instagramLigado: true, horariosInstagram: [Date.now() + 864e5], posts: fazConta.posts.map((x) => ({ ...x })), horarios: [Date.now() + 4 * 864e5],
    vigia: { quando: Date.now(), itens: [{ nome: 'Postador', ok: true, detalhe: 'Funcionando' }, { nome: 'Robô de Notícias', ok: true, detalhe: 'Funcionando, com 5 fontes' }, { nome: 'Rotina de exemplo', ok: false, detalhe: 'Não roda há 3 dias.' }, { nome: 'Backup', ok: null, detalhe: 'O primeiro sai no domingo.' }] } });
  if (p.acao === 'clipping') return p.so && p.horas === 168 ? { ok: true, itens: null } : { ok: true, quando: Date.now(), erros: [], assuntos: [], itens: [
    { id: 'a', assunto: 'Reforma tributária', titulo: 'Título de exemplo sobre a reforma tributária', resumo: 'O que mudou, em uma linha. Quem é afetado, em outra.', fonte: 'Fonte de exemplo', link: 'https://example.com/' },
    { id: 'b', assunto: 'Notas fiscais e retenções', titulo: 'Título de exemplo sobre retenção de ISS', resumo: 'Resumo curto de exemplo.', fonte: 'Fonte de exemplo', link: 'https://example.com/' }] };
  if (p.acao === 'ideia') fazConta.posts.unshift({ id: Math.max(...fazConta.posts.map((x) => x.id)) + 1, texto: 'Rascunho de exemplo sobre: ' + p.texto, status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false });
  if (['pronto', 'corrigir', 'editar'].includes(p.acao)) fazConta.posts.unshift({ id: Math.max(...fazConta.posts.map((x) => x.id)) + 1, texto: p.texto, status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false });
  if (p.acao === 'salvar') post.texto = p.texto;
  if (p.acao === 'destino') { post.destino = p.destino; post.status = 'Rascunho'; }
  if (p.acao === 'aprovar') { post.status = 'Aprovado'; post.quando = Date.now() + 4 * 864e5; }
  if (p.acao === 'data') { post.status = 'Aprovado'; post.quando = p.quando; }
  if (p.acao === 'tirar') post.status = 'Rascunho';
  if (p.acao === 'publicar') { post.status = 'Publicado'; post.obs = 'Publicado (exemplo)'; }
  if (p.acao === 'iglegenda' || p.acao === 'igtexto') { post.igLegenda = p.acao === 'igtexto' ? post.texto : 'Legenda de exemplo para o Instagram.\n\n#exemplo'; return Object.assign(base(), { legenda: post.igLegenda }); }
  if (p.acao === 'igsalvar') post.igLegenda = p.texto;
  if (p.acao === 'igjunto') post.instagram = 'Junto';
  if (p.acao === 'igpublicar') post.instagram = 'Publicado';
  if (p.acao === 'descartar') fazConta.posts.splice(fazConta.posts.indexOf(post), 1);
  if (p.acao === 'enviarimagem') post.imagem = true;
  if (p.acao === 'prompt') return Object.assign(base(), { prompt: 'Prompt de exemplo: ilustração quadrada, fundo grafite, título curto no topo.' });
  if (p.acao === 'gerar') throw new Error('Nos dados de exemplo não dá para gerar imagem.');
  return base();
}

if (guarda.ler('cofre')) trancar(); else mostrarApp(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
