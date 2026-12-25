/* Central HAlexandre
   Este arquivo é público: aqui não há senha, chave, endereço nem post nenhum.
   O endereço e a senha são digitados no aparelho e ficam só nele, embaralhados com o seu código de 6 números. */
'use strict';
const $ = (id) => document.getElementById(id);
const URL_OK = /^https:\/\/script\.google\.com\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/exec$/;
const PROVA = '2027-03-14';            // data prevista da prova do CRC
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
let vista = 'clipping';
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
  if (!c) throw new Error('O app está bloqueado.');
  let resp, j;
  try {
    // text/plain evita a consulta prévia (OPTIONS), que o Apps Script não responde
    resp = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit',
      body: JSON.stringify(Object.assign({ senha: c.senha }, corpo)), signal: AbortSignal.timeout(150000) });
  } catch (e) {
    throw new Error(navigator.onLine === false ? 'Sem internet.' : 'O Google não respondeu. Confira a internet e atualize a tela antes de repetir.');
  }
  try { j = JSON.parse(await resp.text()); } catch (e) {
    throw new Error('O Postador não reconheceu o app. Confira se o código novo foi publicado como Nova versão.');
  }
  if (j.erro === 'Pedido desconhecido.') j.erro = 'Essa função precisa do código novo do Postador. Cole, salve e publique como Nova versão.';
  if (!j.ok) throw Object.assign(new Error(j.erro || 'Não deu certo.'), { senha: j.senha, painel: j.posts ? j : null });
  return j;
}
const enviarPara = (c) => { const u = new URL(c); u.search = '?app=1'; return u.href; };

let ocupado = false;
/** Faz uma mudança: trava os botões, mostra o andamento e atualiza a tela. */
async function fazer(corpo, andamento) {
  if (ocupado) return null;
  ocupado = true; estado(andamento || 'Salvando…'); travarBotoes(true);
  let r = null;
  try {
    r = await pedir(Object.assign({ pedido: novoPedido() }, corpo));
    if (r.posts) painel = r;
    if (r.aviso) avisar(r.aviso);
  } catch (err) {
    if (err.painel) painel = err.painel;
    if (err.senha) senhaMudou(); else avisar(err.message, true);
  }
  ocupado = false; estado(''); travarBotoes(false);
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
function perguntar(titulo, texto, sim, campo) {
  return new Promise((fim) => {
    $('x-titulo').textContent = titulo; $('x-texto').textContent = texto || ''; $('x-texto').hidden = !texto;
    $('x-sim').textContent = sim;
    $('x-campo').hidden = campo === undefined; $('x-campo').value = ''; $('x-campo').placeholder = campo || '';
    $('x-campo').setAttribute('aria-label', titulo);
    const sair = (v) => { $('caixa').close(); fim(v); };
    $('x-sim').onclick = () => sair(campo === undefined ? true : $('x-campo').value.trim());
    $('x-nao').onclick = () => sair(null);
    $('caixa').oncancel = (e) => { e.preventDefault(); sair(null); };
    $('caixa').showModal();
    (campo === undefined ? $('x-titulo') : $('x-campo')).focus();
  });
}

/* ---------- Telas ---------- */
function abrir(v) {
  vista = v;
  ['clipping', 'posts', 'post', 'robos'].forEach((n) => { $('v-' + n).hidden = n !== v; });
  document.querySelectorAll('#cabeca [data-c]').forEach((c) => { c.hidden = c.dataset.c !== v; });
  document.querySelectorAll('#abas button').forEach((b) => {
    if (b.dataset.t === (v === 'post' ? 'posts' : v)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  desenhar();
  window.scrollTo(0, 0);
}
document.querySelectorAll('#abas button').forEach((b) => { b.onclick = async () => { if (await podeSair()) abrir(b.dataset.t); }; });
function mostrarApp(sim) { $('t-app').hidden = !sim; $('abas').hidden = !sim; $('t-conectar').hidden = sim; }
function desenhar() {
  if (vista === 'clipping') { desenharCrc(); desenharClipping(); }
  if (vista === 'posts') desenharPosts();
  if (vista === 'post') desenharPost();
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
  estado('Atualizando…');
  try {
    const r = await pedir({ acao: 'inicio' });
    painel = r; estado('');
    if (vista !== 'post') desenhar();
  } catch (err) { if (err.senha) senhaMudou(); else estado(err.message); }
}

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
async function buscarClipping(opcoes) {
  if (buscando) return;
  const h = horas;
  buscando = opcoes && opcoes.so ? 1 : 2; clips['erro' + h] = ''; desenharClipping();
  try { clips[h] = await pedir(Object.assign({ acao: 'clipping', horas: h }, opcoes)); }
  catch (err) { if (err.senha) senhaMudou(); clips['erro' + h] = err.message; if (!clips[h]) clips[h] = { itens: null }; }
  buscando = 0; if (vista === 'clipping') desenharClipping();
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
function noticia(i) {
  const b = el('button', { type: 'button', className: 'bt texto' }, viraram[i.id] ? 'Ver rascunho' : 'Virar post');
  b.onclick = async () => {
    if (viraram[i.id]) { abrirPosts('rascunhos'); return; }
    const r = await fazer({ acao: 'ideia', texto: i.titulo.slice(0, 200) + '\n' + i.link }, 'Escrevendo o rascunho…');
    if (r) { viraram[i.id] = true; b.textContent = 'Ver rascunho'; avisar('Rascunho pronto em Posts.'); }
  };
  return el('article', { className: 'noticia' }, el('a', { href: linkOk(i.link), target: '_blank', rel: 'noopener noreferrer' }, i.titulo),
    i.resumo ? el('p', {}, i.resumo) : '', el('div', {}, el('small', {}, i.fonte), b));
}

/* ---------- Posts ---------- */
let filtro = 'rascunhos';
const GRUPO = { rascunhos: ['Rascunho', 'Erro'], fila: ['Aprovado'], publicados: ['Publicado'] };
const VAZIO = { rascunhos: 'Nenhum rascunho esperando você.', fila: 'A fila está vazia. Aprove um rascunho para ele entrar aqui.', publicados: 'Nenhum post publicado ainda.' };
const doGrupo = (g) => painel.posts.filter((p) => GRUPO[g].includes(p.status));
ligarSeg('p-filtro', (v) => { filtro = v; desenharPosts(); });
function abrirPosts(g) { filtro = g; abrir('posts'); }
function desenharPosts() {
  $('p-filtro').querySelectorAll('button').forEach((b) => {
    const v = b.dataset.v;
    b.setAttribute('aria-pressed', String(v === filtro));
    b.textContent = { rascunhos: 'Rascunhos', fila: 'Fila', publicados: 'Publicados' }[v] + (painel && v !== 'publicados' ? ' ' + doGrupo(v).length : '');
  });
  if (!painel) { $('p-corpo').replaceChildren(el('p', { className: 'vazio' }, 'Carregando…')); return; }
  const lista = doGrupo(filtro).sort((a, b) => filtro === 'fila' ? a.quando - b.quando : b.id - a.id);
  $('p-corpo').replaceChildren(...(lista.length ? lista.map((p) => el('button', { type: 'button', className: 'linha', onclick: () => { aberto = p.id; abrir('post'); } },
    el('small', {}, ['Post ' + p.id, p.status === 'Aprovado' ? 'sai ' + quandoFoi(p.quando) : '', p.imagem ? 'com imagem' : '', p.status === 'Erro' ? 'não saiu' : ''].filter(Boolean).join(' · ')),
    el('span', {}, p.texto))) : [el('p', { className: 'vazio' }, VAZIO[filtro])]));
}
$('p-nova').onclick = async () => {
  const t = await perguntar('Nova ideia', 'Uma frase ou um link. O Gemini escreve o rascunho.', 'Escrever', 'Ex.: retenção de ISS em obra');
  if (!t) return;
  const r = await fazer({ acao: 'ideia', texto: t }, 'Escrevendo o rascunho…');
  if (r) { aberto = Math.max(...r.posts.map((p) => p.id)); abrir('post'); }
};

let imagens = {};      // imagem de cada post, só na memória
let gerada = null;     // imagem nova, esperando você escolher
let prompt = null;     // prompt escrito para o post aberto
let editado = null;    // texto mudado e ainda não salvo
const mudou = () => { const t = $('d-texto'), p = painel && painel.posts.find((x) => x.id === aberto); return vista === 'post' && t && p && t.value !== p.texto; };
async function podeSair() {
  if (ocupado) { avisar('Espere terminar.'); return false; }
  if (mudou() && !await perguntar('Sair sem salvar?', 'O texto que você mudou será perdido.', 'Sair')) return false;
  gerada = null; editado = null;
  return true;
}
$('d-voltar').onclick = async () => { if (await podeSair()) abrir('posts'); };

function desenharPost() {
  const p = painel && painel.posts.find((x) => x.id === aberto);
  if (!p) { abrir('posts'); return; }
  const corpo = $('d-corpo'), botao = (t, classe, acao) => el('button', { type: 'button', className: 'bt ' + classe, onclick: acao }, t);
  const voltar = (r) => { if (!r) return; imagens = {}; gerada = null; editado = null; abrir('posts'); };
  const ficar = (r) => { if (r) desenharPost(); };
  const partes = [];
  $('d-titulo').textContent = 'Post ' + p.id;

  if (p.status === 'Publicado') {
    partes.push(el('p', { className: 'apoio' }, p.obs), el('p', { className: 'lido' }, p.texto));
    if (/^https:/.test(p.link)) partes.push(el('a', { href: p.link, target: '_blank', rel: 'noopener' }, 'Abrir no LinkedIn'));
    corpo.replaceChildren(...partes); return;
  }
  if (p.status === 'Erro') partes.push(el('p', { className: 'erro' }, 'Não consegui confirmar a publicação. Veja no LinkedIn se ele saiu antes de aprovar de novo. ' + p.obs));
  if (p.status === 'Aprovado') partes.push(el('p', { className: 'apoio' }, 'Na fila: sai ' + quandoFoi(p.quando)));

  const texto = el('textarea', { id: 'd-texto', value: editado && editado.id === p.id ? editado.texto : p.texto, aria: { label: 'Texto do post' } });
  const conta = el('span'), salvar = botao('Salvar texto', 'neutro', async () => ficar(await fazer({ acao: 'salvar', id: p.id, texto: texto.value })));
  const contar = () => { conta.textContent = texto.value.length + ' de 3000'; conta.className = texto.value.length > 3000 ? 'ruim' : ''; salvar.hidden = texto.value === p.texto; };
  texto.oninput = () => { editado = { id: p.id, texto: texto.value }; contar(); }; contar();
  partes.push(texto, el('p', { className: 'conta' }, conta));

  // Se você mexeu no texto, ele é salvo antes de qualquer decisão
  const comTexto = async (corpoPedido, andamento) => {
    if (texto.value !== p.texto && !await fazer({ acao: 'salvar', id: p.id, texto: texto.value })) return null;
    return fazer(corpoPedido, andamento);
  };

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
  const pedirPrompt = botao('Criar prompt', 'neutro', async () => {
    const r = await comTexto({ acao: 'prompt', id: p.id }, 'Escrevendo o prompt…');
    if (r && r.prompt) { prompt = { id: p.id, texto: r.prompt }; desenharPost(); $('d-prompt').scrollIntoView({ block: 'center' }); }
  });
  const enviar = botao('Enviar imagem pronta', 'neutro', () => { $('d-arquivo').value = ''; $('d-arquivo').click(); });
  $('d-arquivo').onchange = async () => {
    const arq = $('d-arquivo').files[0];
    if (!arq) return;
    let dados;
    try { dados = await encolher(arq); } catch (e) { return avisar('Não consegui abrir essa imagem. Tente JPG ou PNG.', true); }
    const r = await comTexto({ acao: 'enviarimagem', id: p.id, imagem: dados }, 'Enviando a imagem…');
    if (r) { imagens[p.id] = dados; gerada = null; prompt = null; desenharPost(); }
  };
  const bloco = el('div');
  if (prompt && prompt.id === p.id) {
    const caixa = el('textarea', { id: 'd-prompt', rows: 8, readOnly: true, value: prompt.texto, aria: { label: 'Prompt da imagem' } });
    bloco.append(caixa, el('p', { className: 'apoio' }, 'Cole no Gemini com o seu emblema anexado. Depois toque em Enviar imagem pronta.'),
      el('div', { className: 'dupla largo' },
        botao('Copiar', 'principal', async () => { try { await navigator.clipboard.writeText(prompt.texto); avisar('Prompt copiado.'); } catch (e) { caixa.focus(); caixa.select(); avisar('Toque em Copiar no menu que apareceu.'); } }),
        el('a', { className: 'bt neutro', href: 'https://gemini.google.com/app', target: '_blank', rel: 'noopener' }, 'Abrir o Gemini')));
  }
  const imagem = [el('h2', {}, 'Imagem'), el('div', { className: 'dupla' }, gerar, pedirPrompt), bloco, enviar];
  const descartar = botao('Descartar', 'texto perigo', async () => { if (await perguntar('Descartar o post ' + p.id + '?', 'Ele sai do app e do Telegram, mas continua na planilha.', 'Descartar')) voltar(await fazer({ acao: 'descartar', id: p.id })); });
  const semImagem = p.imagem && !gerada ? botao('Tirar a imagem', 'texto', async () => { const r = await fazer({ acao: 'semimagem', id: p.id }); delete imagens[p.id]; ficar(r); }) : '';

  if (p.status === 'Aprovado') {
    const quando = el('input', { type: 'datetime-local', value: local(p.quando) });
    partes.push(el('div', { className: 'botoes' }, salvar,
      el('label', { className: 'campo' }, el('span', {}, 'Dia e hora de sair'), quando),
      botao('Mudar data', 'neutro', async () => { const ms = new Date(quando.value).getTime(); if (!(ms > Date.now())) return avisar('Escolha uma data futura.'); ficar(await comTexto({ acao: 'data', id: p.id, quando: ms })); }),
      botao('Publicar agora', 'principal', async () => {
        if (await perguntar('Publicar agora no LinkedIn?', 'O post ' + p.id + ' vai para o seu perfil na hora' + (p.imagem ? ', com a imagem.' : ', sem imagem.'), 'Publicar')) {
          const r = await comTexto({ acao: 'publicar', id: p.id }, 'Publicando…');
          if (r) { filtro = 'publicados'; voltar(r); } else if (painel) abrir('posts');
        }
      }),
      botao('Tirar da fila', 'texto', async () => ficar(await comTexto({ acao: 'tirar', id: p.id })))), el('div', { className: 'botoes' }, ...imagem, semImagem));
  } else {
    partes.push(el('div', { className: 'botoes' }, salvar,
      botao('Aprovar' + (painel.horarios[0] ? ' · sai ' + quandoFoi(painel.horarios[0]) : ''), 'principal', async () => { const r = await comTexto({ acao: 'aprovar', id: p.id }); if (r) { filtro = 'fila'; voltar(r); } }),
      botao('Pedir mudança', 'neutro', async () => {
        const t = await perguntar('O que mudar?', 'Em branco, o Gemini escreve outra versão do zero.' + (mudou() ? ' As suas mudanças no texto serão perdidas.' : ''), 'Refazer', 'Ex.: mais curto, sem lista');
        if (t !== null) { const r = await fazer({ acao: 'refazer', id: p.id, texto: t }, 'Reescrevendo…'); if (r) { editado = null; prompt = null; } ficar(r); }
      })), el('div', { className: 'botoes' }, ...imagem, semImagem, descartar));
  }
  corpo.replaceChildren(...partes);
}
/** Deixa a arte em JPG com até 1600 pixels: leve para enviar e nítida no LinkedIn. */
async function encolher(arq) {
  const foto = await createImageBitmap(arq);
  const k = Math.min(1, 1600 / Math.max(foto.width, foto.height));
  const tela = el('canvas', { width: Math.round(foto.width * k), height: Math.round(foto.height * k) });
  const c = tela.getContext('2d');
  c.fillStyle = '#000'; c.fillRect(0, 0, tela.width, tela.height);
  c.drawImage(foto, 0, 0, tela.width, tela.height);
  return tela.toDataURL('image/jpeg', 0.9);
}
const local = (ms) => { const d = new Date(ms); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + 'T' + p2(d.getHours()) + ':' + p2(d.getMinutes()); };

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
  guarda.tirar('cofre'); cfg = null; painel = null;
  mostrarApp(false); erroConectar('A senha mudou. Conecte de novo com a senha atual.');
}
$('c-exemplo').onclick = () => { exemplo = true; $('a-exemplo').hidden = false; $('r-ajustes').hidden = true; $('r-tempo-c').hidden = true; mostrarApp(true); abrir('clipping'); carregar(); };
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
const TITULOS = { abrir: 'Digite seu código', criar: 'Crie um código de 6 números', repetir: 'Digite o mesmo código outra vez', atual: 'Digite o código atual' };
const erroTrava = (t) => { $('k-erro').textContent = t || ''; };
function modoTrava(modo) {
  trava.modo = modo; trava.digitos = '';
  $('k-titulo').textContent = TITULOS[modo];
  $('k-esqueci').hidden = modo !== 'abrir';
  $('k-cancelar').hidden = !(modo === 'atual' || ((modo === 'criar' || modo === 'repetir') && guarda.ler('cofre')));
  pontos();
  if (!$('trava').open) { $('trava').showModal(); $('trava').focus(); }
}
function pontos() {
  const n = trava.digitos.length;
  $('k-pontos').querySelectorAll('i').forEach((p, i) => p.classList.toggle('cheio', i < n));
  $('k-pontos').setAttribute('aria-label', n ? n + ' de 6 números digitados' : 'Nenhum número digitado');
}
function trancar() {
  cfg = null; erroTrava('');
  if ($('caixa').open) $('x-nao').click();
  modoTrava('abrir'); esperar();
}
function destrancar() { trava.toque = Date.now(); trava.modo = ''; trava.digitos = ''; trava.primeiro = ''; erroTrava(''); $('trava').close(); }
$('trava').addEventListener('cancel', (e) => e.preventDefault());
$('trava').addEventListener('close', () => { if (trava.modo) $('trava').showModal(); });

let relogioTrava;
function esperar() {
  clearTimeout(relogioTrava);
  const e = guarda.ler('erros'), falta = e ? Math.ceil((e.ate - Date.now()) / 1000) : 0;
  const preso = falta > 0 && (trava.modo === 'abrir' || trava.modo === 'atual');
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
$('k-cancelar').onclick = destrancar;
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
  if (passou()) trancar(); else if (cfg && !trava.modo && !ocupado) carregar();
});

/* ---------- Início ---------- */
let entrou = false;
function entrar() {
  mostrarApp(true);
  if (!entrou) { entrou = true; abrir('clipping'); }
  if (!painel) { desenhar(); carregar(); }
}

/* ---------- Dados de exemplo ---------- */
const fazConta = { posts: [
  { id: 4, texto: 'A nota chega, o valor bate, mas a retenção ficou de fora.\n\nEste é um texto de exemplo.\n\n#Exemplo', status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false },
  { id: 3, texto: 'Outro rascunho de exemplo, curto e direto.', status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false },
  { id: 2, texto: 'Post de exemplo que já está na fila.', status: 'Aprovado', quando: Date.now() + 3 * 864e5, link: '', obs: '', imagem: false },
  { id: 1, texto: 'Post de exemplo já publicado.', status: 'Publicado', quando: 0, link: '', obs: 'Publicado (exemplo)', imagem: false }] };
async function apiExemplo(p) {
  await new Promise((r) => setTimeout(r, 250));
  const post = fazConta.posts.find((x) => x.id === p.id);
  const base = () => ({ ok: true, posts: fazConta.posts.map((x) => ({ ...x })), horarios: [Date.now() + 4 * 864e5],
    vigia: { quando: Date.now(), itens: [{ nome: 'Postador', ok: true, detalhe: 'Funcionando' }, { nome: 'Robô de Notícias', ok: true, detalhe: 'Funcionando, com 5 fontes' }, { nome: 'Rotina de exemplo', ok: false, detalhe: 'Não roda há 3 dias.' }, { nome: 'Backup', ok: null, detalhe: 'O primeiro sai no domingo.' }] } });
  if (p.acao === 'clipping') return p.so && p.horas === 168 ? { ok: true, itens: null } : { ok: true, quando: Date.now(), erros: [], assuntos: [], itens: [
    { id: 'a', assunto: 'Reforma tributária', titulo: 'Título de exemplo sobre a reforma tributária', resumo: 'O que mudou, em uma linha. Quem é afetado, em outra.', fonte: 'Fonte de exemplo', link: 'https://example.com/' },
    { id: 'b', assunto: 'Notas fiscais e retenções', titulo: 'Título de exemplo sobre retenção de ISS', resumo: 'Resumo curto de exemplo.', fonte: 'Fonte de exemplo', link: 'https://example.com/' }] };
  if (p.acao === 'ideia') fazConta.posts.unshift({ id: Math.max(...fazConta.posts.map((x) => x.id)) + 1, texto: 'Rascunho de exemplo sobre: ' + p.texto, status: 'Rascunho', quando: 0, link: '', obs: '', imagem: false });
  if (p.acao === 'salvar') post.texto = p.texto;
  if (p.acao === 'aprovar') { post.status = 'Aprovado'; post.quando = Date.now() + 4 * 864e5; }
  if (p.acao === 'data') post.quando = p.quando;
  if (p.acao === 'tirar') post.status = 'Rascunho';
  if (p.acao === 'publicar') { post.status = 'Publicado'; post.obs = 'Publicado (exemplo)'; }
  if (p.acao === 'descartar') fazConta.posts.splice(fazConta.posts.indexOf(post), 1);
  if (p.acao === 'enviarimagem') post.imagem = false;
  if (p.acao === 'prompt') return Object.assign(base(), { prompt: 'Prompt de exemplo: ilustração quadrada, fundo grafite, título curto no topo.' });
  if (p.acao === 'gerar') throw new Error('Nos dados de exemplo não dá para gerar imagem.');
  return base();
}

if (guarda.ler('cofre')) trancar(); else mostrarApp(false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
