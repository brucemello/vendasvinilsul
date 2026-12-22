/**
 * Funil de vendas: foto do pipeline completo (todas as fases), fechamento do mês,
 * alinhamento com os vendedores (o "acordado") e envio por e-mail.
 */

const COMPROMISSOS_ = ['Commit', 'Provável', 'Upside', 'Adiada', 'Perdida'];
const FOTOS_PIPELINE_ = 6;   // fotos do funil mantidas (Desfazer volta para a anterior)
const FOTOS_FECH_MES_ = 6;   // últimos relatórios de fechamento guardados (o painel usa o mais recente; os anteriores servem para comparar)

const isoCel_ = v => v instanceof Date ? fmtDate_(v) : String(v === null || v === undefined ? '' : v).slice(0, 10);

/** Remove as linhas de uma importação numa aba cuja 1ª coluna é o Importacao_ID. */
function removerPorId_(nome, id) {
  const sh = sheet_(nome);
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const w = HDR[nome].length;
  const dados = sh.getRange(2, 1, n, w).getValues();
  const manter = dados.filter(r => r[0] !== id);
  const rem = dados.length - manter.length;
  if (rem) {
    inval_(nome);
    sh.getRange(2, 1, n, w).clearContent();
    if (manter.length) sh.getRange(2, 1, manter.length, w).setValues(manter);
  }
  return rem;
}

/** Mantém só as fotos mais recentes (por grupo) de uma aba. idxGrupo = coluna que separa os grupos (ou -1). */
function podarFotos_(nome, max, idxGrupo) {
  const sh = sheet_(nome);
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const w = HDR[nome].length;
  // primeiro só as colunas de id/grupo: a aba inteira só é lida quando há foto velha para apagar
  const chaves = sh.getRange(2, 1, n, Math.max(1, idxGrupo + 1)).getValues();
  const cont = {};
  chaves.forEach(r => { const g = idxGrupo >= 0 ? isoCel_(r[idxGrupo]).slice(0, 7) : '*'; (cont[g] = cont[g] || {})[r[0]] = 1; });
  if (!Object.keys(cont).some(g => Object.keys(cont[g]).filter(String).length > max)) return;
  inval_(nome);
  const dados = sh.getRange(2, 1, n, w).getValues();
  const ids = {};
  dados.forEach(r => { const g = idxGrupo >= 0 ? isoCel_(r[idxGrupo]).slice(0, 7) : '*'; (ids[g] = ids[g] || {})[r[0]] = 1; });
  const manterIds = {};
  Object.keys(ids).forEach(g => Object.keys(ids[g]).sort().slice(-max).forEach(id => { manterIds[g + '|' + id] = 1; }));
  const manter = dados.filter(r => manterIds[(idxGrupo >= 0 ? isoCel_(r[idxGrupo]).slice(0, 7) : '*') + '|' + r[0]]);
  if (manter.length !== dados.length) {
    sh.getRange(2, 1, n, w).clearContent();
    if (manter.length) sh.getRange(2, 1, manter.length, w).setValues(manter);
  }
}

/** Inclui no cadastro vendedores ainda não cadastrados. pares = [[nome, unidade]]. */
function incluirVendedores_(pares) {
  const ven = readTable_(SH.VEN);
  const tem = {}; ven.forEach(v => { tem[norm_(v.Nome)] = 1; });
  let n = 0;
  pares.forEach(([nome, uni]) => {
    nome = String(nome || '').trim();
    if (!nome || tem[norm_(nome)]) return;
    tem[norm_(nome)] = 1; n++;
    ven.push({ Nome: nome, Gestor: '', Unidade: uni || '', Email: '', Telefone: '', Ativo: true, Admissao: '', Observacao: 'Criado pela importação do funil' });
  });
  if (n) writeTable_(SH.VEN, ven);
  return n;
}

// ---------------------------------------------------------------- pipeline (funil completo)

function gravarPipeline_(pipe, id, agora) {
  const foto = fmtDate_(agora);
  appendRows_(SH.PIPE, pipe.map(r => [id, foto].concat(r)));
  podarFotos_(SH.PIPE, FOTOS_PIPELINE_, -1);
}

/**
 * Foto mais recente do funil.
 * linhas: [0 linha, 1 tipo, 2 fase, 3 status, 4 oportunidade, 5 unidade, 6 produto, 7 modelo, 8 marca, 9 vendedor, 10 gestor,
 *          11 valor, 12 qtd, 13 criado, 14 fechamento, 15 duração, 16 região, 17 UF, 18 origem, 19 faturamento, 20 categoria]
 */
function lerPipeline_() { return memo_('pipeline', lerPipelinePlanilha_); }
function lerPipelinePlanilha_() {
  const sh = sheet_(SH.PIPE);
  const n = sh.getLastRow() - 1;
  if (n < 1) return { foto: '', importacao: '', linhas: [], fotos: [] };
  // lê só as colunas de id e data para achar a foto mais recente; depois só as linhas dela
  const idx = sh.getRange(2, 1, n, 2).getValues();
  const fotos = {}; idx.forEach(r => { if (r[0]) fotos[r[0]] = isoCel_(r[1]); });
  const ids = Object.keys(fotos).sort();
  const ult = ids[ids.length - 1];
  let ini = -1, fim = -1;
  idx.forEach((r, i) => { if (r[0] === ult) { if (ini < 0) ini = i; fim = i; } });
  const v = ini < 0 ? [] : sh.getRange(2 + ini, 1, fim - ini + 1, HDR.Pipeline.length).getValues().filter(r => r[0]);
  const regras = regrasLinha_();
  const cad = {}; readTable_(SH.VEN).forEach(x => { cad[norm_(x.Nome)] = x; });
  return {
    foto: fotos[ult] || '', importacao: ult || '', fotos: ids.map(id => ({ id: id, data: fotos[id] })),
    linhas: v.filter(r => r[0] === ult).map(r => {
      const orig = /represent/i.test(r[3]) ? 'Industrial' : 'Transacional';
      const cat = String(r[22] || categoria_(r[8]));
      return [cat === 'Equipamento' ? linhaItem_(regras, r[9], r[8], orig) : orig, String(r[3]), String(r[4]), String(r[5]), String(r[6]),
        String(r[7]), String(r[8]), String(r[9]), String(r[10]), String(r[11]), String(r[12] || (cad[norm_(r[11])] || {}).Gestor || ''),
        Number(r[13]) || 0, Number(r[14]) || 1, isoCel_(r[15]), isoCel_(r[16]), Number(r[17]) || '', String(r[18]), String(r[19]),
        String(r[20]), isoCel_(r[21]), cat];
    })
  };
}

/** Unidade de venda de cada oportunidade na foto mais recente do funil (lê só as colunas necessárias). */
function unidadesPorOpp_() {
  if (MEMO_.pipeline) { const o = {}; MEMO_.pipeline.linhas.forEach(r => { if (r[5]) o[norm_(r[4])] = r[5]; }); return o; }
  const sh = sheet_(SH.PIPE);
  const n = sh.getLastRow() - 1;
  const o = {};
  if (n < 1) return o;
  const ids = sh.getRange(2, 1, n, 1).getValues().map(r => r[0]);
  const ult = ids.filter(String).sort().pop();
  const ini = ids.indexOf(ult), fim = ids.lastIndexOf(ult);
  sh.getRange(2 + ini, 1, fim - ini + 1, 8).getValues().forEach(r => { if (r[0] === ult && r[7]) o[norm_(r[6])] = String(r[7]); });
  return o;
}

// ---------------------------------------------------------------- fechamento do mês

function gravarFechamento_(p, id, agora) {
  const res = resumoFechamento_(p);
  const foto = fmtDate_(agora);
  appendRows_(SH.FECH, p.registros.map(r => [id, p.mesRef, foto, r.opp, r.vendedor, r.gestor, r.unidade, r.fechamento, r.fase, r.produto,
    r.modelo, r.marca, r.categoria, r.linha, r.preco, r.valorOpp, r.cidade, r.uf, r.criado, r.atividade, r.tradein]));
  podarFotos_(SH.FECH, FOTOS_FECH_MES_, -1);
  return res;
}

/**
 * Fotos do fechamento do mês (a mais recente de cada mês, últimos 6 meses) + alinhamentos.
 * linhas: [0 mês, 1 oportunidade, 2 vendedor, 3 gestor, 4 unidade, 5 fechamento, 6 fase, 7 produto, 8 modelo, 9 marca, 10 categoria,
 *          11 linha, 12 preço, 13 valor opp, 14 cidade, 15 UF, 16 criado, 17 última atividade, 18 trade-in]
 */
function lerFechamento_() { return memo_('fech', lerFechamentoPlanilha_); }
function lerFechamentoPlanilha_() {
  const sh = sheet_(SH.FECH);
  const n = sh.getLastRow() - 1;
  const vazio = { fotos: [], linhas: [], alinhamentos: [], meses: [] };
  if (n < 1) return vazio;
  const v = sh.getRange(2, 1, n, HDR.Fechamento_Mes.length).getValues().filter(r => r[0]);
  // usa só o último relatório importado; cada oportunidade entra no mês da sua data de fechamento
  const fotos = {}; let ult = '';
  v.forEach(r => { fotos[r[0]] = { id: r[0], mes: isoCel_(r[1]).slice(0, 7), data: isoCel_(r[2]) }; if (String(r[0]) > ult) ult = String(r[0]); });
  const mesDe = r => isoCel_(r[7]).slice(0, 7) || isoCel_(r[1]).slice(0, 7);
  const atuais = v.filter(r => String(r[0]) === ult);
  const cont = {}; atuais.forEach(r => { const m = mesDe(r); (cont[m] = cont[m] || {})[String(r[3])] = 1; });
  const meses = Object.keys(cont).sort();
  const usar = {}; usar[ult] = 1;
  const cad = {}; readTable_(SH.VEN).forEach(x => { cad[norm_(x.Nome)] = x; });
  const alin = readTable_(SH.ALIN).filter(a => meses.indexOf(String(a.Mes_Ref).slice(0, 7)) >= 0)
    .map(a => { a.Mes_Ref = String(a.Mes_Ref).slice(0, 7); a.Nova_Data = String(a.Nova_Data || '').slice(0, 10); return a; });
  // histórico por oportunidade em todos os relatórios guardados: [opp, vendedor, criado, [[índice da foto, fechamento, fase, valor], …]]
  const ids = Object.keys(fotos).sort(), ix = {}; ids.forEach((id, i) => { ix[id] = i; });
  const hist = {};
  v.forEach(r => {
    const o = String(r[3]); const h = hist[o] = hist[o] || { vend: String(r[4]), criado: isoCel_(r[18]), f: {} };
    const k = ix[r[0]]; const e = h.f[k] = h.f[k] || [k, isoCel_(r[7]), String(r[8]), 0]; e[3] += Number(r[14]) || 0;
  });
  return {
    fotos: ids.map(k => fotos[k]),
    historico: Object.keys(hist).map(o => [o, hist[o].vend, hist[o].criado, Object.keys(hist[o].f).map(k => { const e = hist[o].f[k]; e[3] = Math.round(e[3]); return e; })]),
    meses: meses.map(m => ({ mes: m, foto: fotos[ult].data, importacao: ult, n: Object.keys(cont[m]).length })),
    linhas: atuais.map(r => [mesDe(r), String(r[3]), String(r[4]), String(r[5] || (cad[norm_(r[4])] || {}).Gestor || ''),
      String(r[6] || (cad[norm_(r[4])] || {}).Unidade || ''), isoCel_(r[7]), String(r[8]), String(r[9]), String(r[10]), String(r[11]), String(r[12]),
      String(r[13]), Number(r[14]) || 0, Number(r[15]) || 0, String(r[16]), String(r[17]), isoCel_(r[18]), isoCel_(r[19]), String(r[20])]),
    alinhamentos: alin
  };
}

/** Grava o alinhamento (compromisso, nova data, próximo passo…) das oportunidades de um mês. */
function salvarAlinhamento(mes, linhas) {
  mes = String(mes).slice(0, 7);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const todos = readTable_(SH.ALIN).map(a => { a.Mes_Ref = String(a.Mes_Ref).slice(0, 7); return a; });
    const idx = {}; todos.forEach((a, i) => { idx[a.Mes_Ref + '|' + norm_(a.Oportunidade)] = i; });
    const agora = fmtDT_(new Date()), quem = Session.getActiveUser().getEmail();
    (linhas || []).forEach(l => {
      if (!String(l.Oportunidade || '').trim()) return;
      const k = mes + '|' + norm_(l.Oportunidade);
      const base = idx[k] !== undefined ? todos[idx[k]] : { Mes_Ref: mes, Oportunidade: l.Oportunidade, Enviado_Em: '', Enviado_Para: '' };
      ['Vendedor', 'Gestor', 'Valor', 'Compromisso', 'Nova_Data', 'Proximo_Passo', 'Comentario', 'Confirmado'].forEach(c => {
        if (l[c] !== undefined) base[c] = l[c];
      });
      base.Atualizado_Em = agora; base.Atualizado_Por = quem;
      if (idx[k] === undefined) { idx[k] = todos.length; todos.push(base); }
    });
    writeTable_(SH.ALIN, todos.sort((a, b) => String(a.Mes_Ref).localeCompare(String(b.Mes_Ref)) || String(a.Vendedor).localeCompare(String(b.Vendedor))));
  } finally { lock.releaseLock(); }
  return lerFechamento_().alinhamentos;
}

/** Oportunidades do mês agrupadas, com o alinhamento. */
function oppsMes_(fech, mes) {
  const alin = {}; fech.alinhamentos.filter(a => a.Mes_Ref === mes).forEach(a => { alin[norm_(a.Oportunidade)] = a; });
  const m = {};
  fech.linhas.filter(r => r[0] === mes).forEach(r => {
    const o = m[r[1]] = m[r[1]] || { opp: r[1], vendedor: r[2], gestor: r[3], unidade: r[4], fechamento: r[5], fase: r[6], valor: 0, maquinas: 0, itens: [], atividade: r[17] };
    o.valor += r[12];
    if (r[10] === 'Equipamento') { o.maquinas += r[12]; o.itens.push(r[7]); }
    if (r[17] > (o.atividade || '')) o.atividade = r[17];
  });
  return Object.keys(m).map(k => { const o = m[k]; o.alin = alin[norm_(o.opp)] || {}; if (!o.itens.length) o.itens = ['(itens/acessórios)']; return o; });
}

function corpoAcordado_(lista, nome, mes, cab) {
  const [a, mm] = mes.split('-').map(Number);
  const tot = soma_(lista, o => o.valor);
  const por = c => soma_(lista.filter(o => (o.alin.Compromisso || '') === c), o => o.valor);
  const nomeMes = MESES_LONGO_[mm - 1] + '/' + a;
  return (cab || '<p>Olá, <b>' + ESC_(String(nome).split(' ')[0]) + '</b>!</p><p>Segue o que alinhamos para as suas oportunidades com fechamento em <b>' + nomeMes + '</b>. ' +
    'Se algo estiver diferente do combinado, responda este e-mail.</p>') +
    kpis_([['Oportunidades', String(lista.length), BRL_(tot)], ['Commit', BRL_(por('Commit')), 'fecha no mês'], ['Provável + Upside', BRL_(por('Provável') + por('Upside')), ''],
      ['Sem alinhamento', String(lista.filter(o => !o.alin.Compromisso).length), 'oportunidade(s)']]) +
    tabela_(['Oportunidade', 'Máquina', 'Fase', 'Fechamento', 'Valor', 'Acordado', 'Nova data', 'Próximo passo'],
      lista.sort((x, y) => y.valor - x.valor).map(o => [ESC_(o.opp), ESC_(o.itens.slice(0, 2).join(', ')), ESC_(o.fase), DTBR_(o.fechamento), BRL_(o.valor),
        o.alin.Compromisso ? '<b>' + ESC_(o.alin.Compromisso) + '</b>' : '<span style="color:#b37400">a alinhar</span>',
        o.alin.Nova_Data ? DTBR_(String(o.alin.Nova_Data).slice(0, 10)) : '—', ESC_(o.alin.Proximo_Passo || '') + (o.alin.Comentario ? '<br><span style="color:#666">' + ESC_(o.alin.Comentario) + '</span>' : '')]),
      ['left', 'left', 'left', 'center', 'right', 'center', 'center', 'left']);
}

/**
 * Envia o acordado do mês: um e-mail por vendedor (com o gestor e a gestora em cópia).
 * vendedores: lista de nomes (vazio = todos com oportunidade no mês). teste = envia só para quem está usando.
 */
function enviarAcordado(mes, vendedores, teste) {
  mes = String(mes).slice(0, 7);
  const fech = lerFechamento_();
  const cfg = getConfigPublica_();
  const ven = readTable_(SH.VEN), ges = readTable_(SH.GES);
  const ctx = { teste: !!teste, usuario: Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail(), cfg: cfg,
    gestores: ges, vendedores: ven, corte: (fech.meses.find(m => m.mes === mes) || {}).foto || fmtDate_(new Date()), enviados: 0 };
  const opps = oppsMes_(fech, mes);
  const grupos = {}; opps.forEach(o => { (grupos[o.vendedor] = grupos[o.vendedor] || []).push(o); });
  const alvo = (vendedores && vendedores.length ? vendedores : Object.keys(grupos)).filter(v => grupos[v]);
  const [a, mm] = mes.split('-').map(Number);
  const out = { enviados: [], semEmail: [] };
  const enviadoPara = {};
  alvo.forEach((nome, i) => {
    if (ctx.teste && i > 0) return;
    const cad = ven.find(v => norm_(v.Nome) === norm_(nome)) || {};
    const email = String(cad.Email || '').trim();
    if (!email && !ctx.teste) { out.semEmail.push(nome); return; }
    const cc = [emailGestorDe_(ctx, cad.Gestor || grupos[nome][0].gestor), cfg.EMAIL_GESTORA, ctx.usuario].filter(String);
    let para = [email], ccF = cc.filter((e, j, arr) => e && arr.indexOf(e) === j && e !== email), assunto = 'Alinhamento do fechamento de ' + MESES_[mm - 1] + '/' + a + ' — ' + nome;
    let html = emailHtml_(ctx, 'Fechamento do mês — o que alinhamos', nome + ' • ' + MESES_LONGO_[mm - 1] + '/' + a, corpoAcordado_(grupos[nome], nome, mes));
    if (ctx.teste) {
      html = '<div style="background:#fff4d6;border:1px solid #f2a600;padding:10px;font:13px Arial;margin-bottom:12px"><b>MODO TESTE</b> — em produção iria para: ' +
        ESC_(email || '(sem e-mail no cadastro)') + (ccF.length ? ' (cc: ' + ESC_(ccF.join(', ')) + ')' : '') + '</div>' + html;
      para = [ctx.usuario]; ccF = []; assunto = '[TESTE] ' + assunto;
    }
    MailApp.sendEmail({ to: para.join(','), cc: ccF.join(','), replyTo: cfg.EMAIL_GESTORA || ctx.usuario, subject: assunto, htmlBody: html, name: cfg.EMPRESA || APP.nome });
    out.enviados.push(nome + (ctx.teste ? ' (teste)' : ''));
    if (!ctx.teste) enviadoPara[norm_(nome)] = [email].concat(ccF).join(', ');
  });
  if (!ctx.teste && Object.keys(enviadoPara).length) {
    // registra o envio no alinhamento de cada oportunidade
    const agora = fmtDT_(new Date());
    salvarAlinhamento(mes, opps.filter(o => enviadoPara[norm_(o.vendedor)]).map(o => ({ Oportunidade: o.opp, Vendedor: o.vendedor, Gestor: o.gestor, Valor: o.valor })));
    const todos = readTable_(SH.ALIN);
    todos.forEach(r => {
      if (String(r.Mes_Ref).slice(0, 7) === mes && enviadoPara[norm_(r.Vendedor)]) { r.Enviado_Em = agora; r.Enviado_Para = enviadoPara[norm_(r.Vendedor)]; }
    });
    writeTable_(SH.ALIN, todos);
  }
  log_({ Nome: 'Acordado do fechamento ' + mes, Tipo: 'ACORDADO', Destinatarios: alvo.join('; ') }, ctx.teste ? 'TESTE' : 'OK',
    out.enviados.length + ' e-mail(s): ' + out.enviados.join(', ') + (out.semEmail.length ? ' • sem e-mail: ' + out.semEmail.join(', ') : ''));
  out.alinhamentos = lerFechamento_().alinhamentos;
  return out;
}

/** Automação FUNIL_MES: cada vendedor recebe as oportunidades do mês com o acordado; a gestora recebe o consolidado. */
function regraFunilMes_(r, ctx) {
  const fech = lerFechamento_();
  if (!fech.meses.length) return 'Nenhum relatório de fechamento do mês importado.';
  const mes = fech.meses[fech.meses.length - 1].mes;
  const opps = oppsMes_(fech, mes);
  const d = destinos_(r, ctx);
  let ind = 0;
  if (d.vendedores) {
    const grupos = {}; opps.forEach(o => { (grupos[o.vendedor] = grupos[o.vendedor] || []).push(o); });
    Object.keys(grupos).forEach((nome, i) => {
      if (ctx.teste && i > 0) return;
      const cad = ctx.vendedores.find(v => norm_(v.Nome) === norm_(nome)) || {};
      if (!cad.Email) return;
      if (enviar_(ctx, cad.Email, emailGestorDe_(ctx, cad.Gestor), 'Suas oportunidades do mês — ' + nome,
        emailHtml_(ctx, 'Fechamento do mês', nome, corpoAcordado_(grupos[nome], nome, mes)))) ind++;
    });
  }
  const porVend = {}; opps.forEach(o => { const x = porVend[o.vendedor] = porVend[o.vendedor] || { n: 0, v: 0, c: 0, sem: 0 }; x.n++; x.v += o.valor; if (o.alin.Compromisso === 'Commit') x.c += o.valor; if (!o.alin.Compromisso) x.sem++; });
  const corpo = corpoAcordado_(opps, '', mes, '<p>Oportunidades com fechamento no mês e o que foi alinhado com cada vendedor.</p>') +
    h3_('Por vendedor') + tabela_(['Vendedor', 'Oport.', 'Valor', 'Commit', 'A alinhar'],
      Object.keys(porVend).sort((a, b) => porVend[b].v - porVend[a].v).map(k => [ESC_(k), porVend[k].n, BRL_(porVend[k].v), BRL_(porVend[k].c), porVend[k].sem]),
      ['left', 'right', 'right', 'right', 'right']);
  enviar_(ctx, d.lista, [], 'Funil do mês: ' + opps.length + ' oportunidade(s)', emailHtml_(ctx, 'Funil do mês', mes, corpo));
  return opps.length + ' oportunidade(s); ' + ind + ' e-mail(s) individual(is).';
}

/** Modelo da apresentação executiva (pptx em base64), usado pelo painel para gerar o arquivo. */
function getModeloApresentacao() {
  return HtmlService.createHtmlOutputFromFile('ModeloPptx').getContent().trim();
}

/** Cria uma planilha Google (no Drive de quem gerou) a partir da planilha montada no painel: valores, fórmulas e formatação. */
function criarPlanilhaGoogle(json) {
  const o = JSON.parse(json);
  const ss = SpreadsheetApp.create(String(o.titulo || 'Planilha'));
  // cria todas as abas antes de escrever, para as fórmulas entre abas já acharem os nomes
  const abas = o.abas.map((a, i) => i === 0 ? ss.getSheets()[0].setName(a.nome) : ss.insertSheet(a.nome, i));
  o.abas.forEach((a, i) => {
    const sh = abas[i];
    const nr = a.v.length, nc = nr ? a.v[0].length : 0; if (!nr || !nc) return;
    if (sh.getMaxColumns() < nc) sh.insertColumnsAfter(sh.getMaxColumns(), nc - sh.getMaxColumns());
    if (sh.getMaxRows() < nr) sh.insertRowsAfter(sh.getMaxRows(), nr - sh.getMaxRows());
    const r = sh.getRange(1, 1, nr, nc);
    r.setNumberFormats(a.fmt.map(l => l.map(f => f || 'General')));
    r.setValues(a.v);
    r.setFontWeights(a.b); r.setFontStyles(a.i); r.setFontColors(a.cor); r.setFontSizes(a.tam);
    r.setBackgrounds(a.fundo); r.setHorizontalAlignments(a.al); r.setVerticalAlignment('middle');
    (a.merges || []).forEach(m => { try { sh.getRange(m).merge(); } catch (e) { } });
    (a.larg || []).forEach((w, c) => sh.setColumnWidth(c + 1, Math.round(Math.max(4, w) * 7.5)));
    if (a.congelar) sh.setFrozenRows(a.congelar);
    sh.setHiddenGridlines(true);
  });
  SpreadsheetApp.flush();
  return { id: ss.getId(), url: ss.getUrl(), nome: ss.getName() };
}
