/**
 * Automações de controle e cobrança (disparos por e-mail).
 * Um gatilho horário chama runAutomations(); cada regra da aba "Automacoes" define tipo, frequência,
 * dia, hora, parâmetro e destinatários. A gestora liga/desliga e edita tudo pelo painel.
 *
 * Tipos:
 *  RESUMO               – resumo do mês corrente (faturamento x meta, projeção, ranking, alertas) [+ IA]
 *  SEM_VENDA            – cobra vendedores sem venda há N dias (Parametro = N)
 *  META_RISCO           – cobra quem está abaixo de X% do ritmo esperado da meta no mês (Parametro = X)
 *  FECHAMENTO           – fechamento do mês anterior (por gestor, vendedor, produto) [+ IA]
 *  RANKING              – ranking parcial do mês para a equipe
 *  LEMBRETE_IMPORTACAO  – lembra a gestora de importar quando a última importação tem mais de N dias
 *  ESTOQUE              – estoque × giro: ruptura, risco, excesso, sem giro e sugestão de compra (Parametro = horizonte em meses)
 *  FUNIL_MES            – oportunidades com fechamento no mês + o acordado (cada vendedor recebe as suas; a gestora o consolidado)
 *
 * Destinatários: GESTORA, GESTORES, VENDEDORES e/ou e-mails separados por ";".
 *  - Em SEM_VENDA e META_RISCO, "VENDEDORES" = cada vendedor recebe o seu e-mail individual, com o gestor em cópia.
 */

const MESES_ = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const MESES_LONGO_ = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function AUT_DEFAULT() {
  return [
    { ID: 'A01', Ativo: true, Nome: 'Resumo semanal da gestora', Tipo: 'RESUMO', Frequencia: 'SEMANAL', Dia: 1, Hora: 8, Parametro: '', Destinatarios: 'GESTORA', Incluir_IA: 'S', Ultimo_Disparo: '', Observacao: 'Toda segunda às 8h' },
    { ID: 'A02', Ativo: false, Nome: 'Cobrança: vendedores sem venda', Tipo: 'SEM_VENDA', Frequencia: 'SEMANAL', Dia: 1, Hora: 9, Parametro: 30, Destinatarios: 'VENDEDORES;GESTORA', Incluir_IA: 'N', Ultimo_Disparo: '', Observacao: 'Ative depois de cadastrar os e-mails da equipe' },
    { ID: 'A03', Ativo: false, Nome: 'Meta em risco (meio do mês)', Tipo: 'META_RISCO', Frequencia: 'MENSAL', Dia: 15, Hora: 9, Parametro: 80, Destinatarios: 'VENDEDORES;GESTORES;GESTORA', Incluir_IA: 'N', Ultimo_Disparo: '', Observacao: 'Abaixo de 80% do ritmo esperado' },
    { ID: 'A04', Ativo: true, Nome: 'Fechamento mensal', Tipo: 'FECHAMENTO', Frequencia: 'MENSAL', Dia: 3, Hora: 8, Parametro: '', Destinatarios: 'GESTORA', Incluir_IA: 'S', Ultimo_Disparo: '', Observacao: 'Dia 3 de cada mês' },
    { ID: 'A05', Ativo: false, Nome: 'Ranking parcial para a equipe', Tipo: 'RANKING', Frequencia: 'SEMANAL', Dia: 5, Hora: 17, Parametro: 10, Destinatarios: 'VENDEDORES;GESTORES', Incluir_IA: 'N', Ultimo_Disparo: '', Observacao: 'Sexta às 17h — Top 10' },
    { ID: 'A06', Ativo: true, Nome: 'Lembrete de importação', Tipo: 'LEMBRETE_IMPORTACAO', Frequencia: 'SEMANAL', Dia: 1, Hora: 7, Parametro: 35, Destinatarios: 'GESTORA', Incluir_IA: 'N', Ultimo_Disparo: '', Observacao: 'Se a última importação tiver mais de 35 dias' },
    { ID: 'A07', Ativo: true, Nome: 'Estoque e sugestão de compra', Tipo: 'ESTOQUE', Frequencia: 'SEMANAL', Dia: 1, Hora: 8, Parametro: 3, Destinatarios: 'GESTORA', Incluir_IA: 'S', Ultimo_Disparo: '', Observacao: 'Ruptura, risco, excesso e o que comprar para os próximos 3 meses' },
    { ID: 'A08', Ativo: false, Nome: 'Cobrança do funil do mês', Tipo: 'FUNIL_MES', Frequencia: 'SEMANAL', Dia: 1, Hora: 9, Parametro: '', Destinatarios: 'VENDEDORES;GESTORA', Incluir_IA: 'N', Ultimo_Disparo: '', Observacao: 'Toda segunda: cada vendedor recebe as oportunidades do mês e o que foi acordado' }
  ];
}

// ---------------------------------------------------------------- Agendador

function runAutomations() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const agora = new Date();
    const regras = readTable_(SH.AUT);
    let mudou = false;
    regras.forEach(r => {
      if (!isTrue_(r.Ativo) || !devidaAgora_(r, agora)) return;
      try {
        const det = executarRegra_(r, false);
        log_(r, 'OK', det);
      } catch (e) {
        log_(r, 'ERRO', e.message);
      }
      r.Ultimo_Disparo = fmtDT_(agora);
      mudou = true;
    });
    if (mudou) writeTable_(SH.AUT, regras);
  } finally { lock.releaseLock(); }
}

function devidaAgora_(r, agora) {
  const hoje = fmtDate_(agora);
  if (String(r.Ultimo_Disparo || '').slice(0, 10) === hoje) return false;
  if (agora.getHours() < Number(r.Hora || 0)) return false;
  const dow = agora.getDay() === 0 ? 7 : agora.getDay(); // 1=seg … 7=dom
  const dia = Number(r.Dia || 1);
  switch (String(r.Frequencia).toUpperCase()) {
    case 'DIARIA': return true;
    case 'DIAS_UTEIS': return dow <= 5;
    case 'SEMANAL': return dow === dia;
    case 'MENSAL': {
      const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
      return agora.getDate() === Math.min(dia, ultimoDia);
    }
    default: return false;
  }
}

/** Painel: envia a automação apenas para quem está usando (modo teste). */
function testarAutomacao(id) {
  const r = readTable_(SH.AUT).find(x => x.ID === id);
  if (!r) throw new Error('Automação não encontrada');
  const det = executarRegra_(r, true);
  log_(r, 'TESTE', det);
  return det;
}

/** Painel: dispara de verdade agora. */
function executarAutomacaoAgora(id) {
  const regras = readTable_(SH.AUT);
  const r = regras.find(x => x.ID === id);
  if (!r) throw new Error('Automação não encontrada');
  let det;
  try { det = executarRegra_(r, false); log_(r, 'OK (manual)', det); }
  catch (e) { log_(r, 'ERRO', e.message); throw e; }
  r.Ultimo_Disparo = fmtDT_(new Date());
  writeTable_(SH.AUT, regras);
  return det;
}

function log_(r, status, det) {
  appendRows_(SH.LOG, [[new Date(), r.Nome, r.Tipo, r.Destinatarios, status, String(det || '').slice(0, 5000)]]);
}

function executarRegra_(r, teste) {
  const ctx = contexto_(teste);
  switch (String(r.Tipo).toUpperCase()) {
    case 'RESUMO': return regraResumo_(r, ctx);
    case 'SEM_VENDA': return regraSemVenda_(r, ctx);
    case 'META_RISCO': return regraMetaRisco_(r, ctx);
    case 'FECHAMENTO': return regraFechamento_(r, ctx);
    case 'RANKING': return regraRanking_(r, ctx);
    case 'LEMBRETE_IMPORTACAO': return regraLembrete_(r, ctx);
    case 'ESTOQUE': return regraEstoque_(r, ctx);
    case 'FUNIL_MES': return regraFunilMes_(r, ctx);
    default: throw new Error('Tipo de automação desconhecido: ' + r.Tipo);
  }
}

// ---------------------------------------------------------------- Análise no servidor

function contexto_(teste) {
  const vendas = lerVendas_();
  const cfg = getConfigPublica_();
  const ges = readTable_(SH.GES), ven = readTable_(SH.VEN), metas = readTable_(SH.MET);
  const corte = vendas.reduce((m, v) => v[0] > m ? v[0] : m, '');
  const hojeISO = fmtDate_(new Date());
  // data de referência = data de hoje, mas nunca além do último dia com dados + 1 mês (evita alarmes falsos sem importação)
  const ref = corte || hojeISO;
  return {
    teste: teste, usuario: Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail(),
    vendas: vendas, cfg: cfg, gestores: ges, vendedores: ven, metas: metas, corte: corte, ref: ref, hoje: hojeISO, enviados: 0
  };
}

function soma_(arr, fn) { return arr.reduce((s, x) => s + (fn ? fn(x) : x), 0); }

function vendasPeriodo_(ctx, de, ate) { return ctx.vendas.filter(v => v[0] >= de && v[0] <= ate); }

function metaDe_(ctx, ano, mes, nivel, nome) {
  // metas por filial e trimestre (quando cadastradas) definem a meta geral e por linha: cada mês = trimestre ÷ 3
  if (nivel === 'Geral' || nivel === 'Linha') {
    ctx.mf = ctx.mf || readTable_(SH.MF);
    const mf = ctx.mf.filter(r => Number(r.Ano) === ano && (nivel === 'Geral' || r.Linha === nome));
    if (mf.length) return soma_(mf, r => (Number(r['T' + Math.ceil(mes / 3)]) || 0) / 3);
  }
  const ms = ctx.metas.filter(m => Number(m.Ano) === ano && Number(m.Mes) === mes);
  if (nivel === 'Geral') {
    const g = ms.filter(m => m.Nivel === 'Geral');
    if (g.length) return soma_(g, m => Number(m.Meta_Valor) || 0);
    const v = ms.filter(m => m.Nivel === 'Vendedor');
    if (v.length) return soma_(v, m => Number(m.Meta_Valor) || 0);
    return soma_(ms.filter(m => m.Nivel === 'Linha'), m => Number(m.Meta_Valor) || 0);
  }
  if (nivel === 'Gestor') {
    const g = ms.filter(m => m.Nivel === 'Gestor' && norm_(m.Nome) === norm_(nome));
    if (g.length) return soma_(g, m => Number(m.Meta_Valor) || 0);
    const doGestor = ctx.vendedores.filter(v => norm_(v.Gestor) === norm_(nome)).map(v => norm_(v.Nome));
    return soma_(ms.filter(m => m.Nivel === 'Vendedor' && doGestor.indexOf(norm_(m.Nome)) >= 0), m => Number(m.Meta_Valor) || 0);
  }
  return soma_(ms.filter(m => m.Nivel === nivel && norm_(m.Nome) === norm_(nome)), m => Number(m.Meta_Valor) || 0);
}

function agruparValor_(vendas, idx) {
  const o = {};
  vendas.forEach(v => { const k = v[idx] || '(sem)'; o[k] = (o[k] || 0) + v[9]; });
  return Object.keys(o).map(k => ({ nome: k, valor: o[k] })).sort((a, b) => b.valor - a.valor);
}

function vendedoresAtivos_(ctx) {
  if (ctx.vendedores.length) return ctx.vendedores.filter(v => isTrue_(v.Ativo));
  const nomes = {}; ctx.vendas.forEach(v => { nomes[v[1]] = v[2]; });
  return Object.keys(nomes).map(n => ({ Nome: n, Gestor: nomes[n], Email: '', Ativo: true }));
}

function ultimaVenda_(ctx) {
  const o = {};
  ctx.vendas.forEach(v => { const k = norm_(v[1]); if (!o[k] || v[0] > o[k]) o[k] = v[0]; });
  return o;
}

function diasEntre_(isoA, isoB) {
  const a = new Date(isoA + 'T12:00:00'), b = new Date(isoB + 'T12:00:00');
  return Math.round((b - a) / 86400000);
}

function infoMes_(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const dias = new Date(a, m, 0).getDate();
  return { ano: a, mes: m, dia: d, dias: dias, de: iso.slice(0, 8) + '01', ate: iso.slice(0, 8) + ('0' + dias).slice(-2) };
}

function mesAnterior_(iso) {
  const [a, m] = iso.split('-').map(Number);
  const d = new Date(a, m - 2, 1);
  return infoMes_(d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()).slice(-2));
}

// ---------------------------------------------------------------- Destinatários e envio

function emailsGestores_(ctx) { return ctx.gestores.filter(g => isTrue_(g.Ativo) && g.Email).map(g => String(g.Email).trim()); }
function emailGestorDe_(ctx, nomeGestor) {
  const g = ctx.gestores.find(x => norm_(x.Nome) === norm_(nomeGestor));
  return g && g.Email ? String(g.Email).trim() : '';
}

function destinos_(r, ctx) {
  const toks = String(r.Destinatarios || '').split(/[;,\n]/).map(s => s.trim()).filter(String);
  const out = { lista: [], vendedores: false, gestores: false };
  toks.forEach(t => {
    const u = t.toUpperCase();
    if (u === 'GESTORA') { if (ctx.cfg.EMAIL_GESTORA) out.lista.push(ctx.cfg.EMAIL_GESTORA); }
    else if (u === 'GESTORES') { out.gestores = true; out.lista = out.lista.concat(emailsGestores_(ctx)); }
    else if (u === 'VENDEDORES') { out.vendedores = true; }
    else if (/@/.test(t)) out.lista.push(t);
  });
  out.lista = out.lista.filter((e, i, a) => a.indexOf(e) === i);
  return out;
}

function enviar_(ctx, para, cc, assunto, html) {
  para = [].concat(para || []).filter(String);
  cc = [].concat(cc || []).filter(String).filter(e => para.indexOf(e) < 0);
  if (!para.length && !cc.length) return false;
  if (ctx.teste) {
    html = '<div style="background:#fff4d6;border:1px solid #f2a600;padding:10px;font:13px Arial;margin-bottom:12px">' +
      '<b>MODO TESTE</b> — em produção este e-mail iria para: ' + para.join(', ') + (cc.length ? ' (cc: ' + cc.join(', ') + ')' : '') + '</div>' + html;
    para = [ctx.usuario]; cc = []; assunto = '[TESTE] ' + assunto;
  }
  MailApp.sendEmail({ to: para.join(','), cc: cc.join(','), subject: assunto, htmlBody: html, name: ctx.cfg.EMPRESA || APP.nome });
  ctx.enviados++;
  return true;
}

// ---------------------------------------------------------------- Templates de e-mail

const BRL_ = v => 'R$ ' + Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const PCT_ = v => isFinite(v) ? (v * 100).toFixed(1).replace('.', ',') + '%' : '—';
const DTBR_ = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4) : '—';
const ESC_ = s => String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function emailHtml_(ctx, titulo, subtitulo, corpo) {
  const link = ctx.cfg.URL_PAINEL ? '<p style="margin:24px 0 0"><a href="' + ESC_(ctx.cfg.URL_PAINEL) +
    '" style="background:#1b64be;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Abrir o painel</a></p>' : '';
  return '<div style="font-family:Arial,Helvetica,sans-serif;color:#191919;max-width:720px;margin:auto">' +
    '<div style="background:#0e3d7e;color:#fff;padding:18px 22px;border-radius:8px 8px 0 0">' +
    '<div style="font-size:12px;opacity:.8;letter-spacing:.5px;text-transform:uppercase">' + ESC_(ctx.cfg.EMPRESA || '') + '</div>' +
    '<div style="font-size:20px;font-weight:bold;margin-top:4px">' + ESC_(titulo) + '</div>' +
    (subtitulo ? '<div style="font-size:13px;opacity:.85;margin-top:4px">' + ESC_(subtitulo) + '</div>' : '') + '</div>' +
    '<div style="border:1px solid #e3e6ec;border-top:0;padding:20px 22px;border-radius:0 0 8px 8px">' + corpo + link +
    '<p style="color:#888;font-size:11px;margin-top:24px">Dados até ' + DTBR_(ctx.corte) + ' • Enviado automaticamente pelo Painel de Gestão de Vendas.</p>' +
    '</div></div>';
}

function kpis_(itens) {
  return '<table role="presentation" style="width:100%;border-collapse:separate;border-spacing:8px 0;margin:0 -8px 16px"><tr>' +
    itens.map(k => '<td style="background:#f4f7fc;border-radius:8px;padding:12px;vertical-align:top">' +
      '<div style="font-size:11px;color:#666;text-transform:uppercase">' + ESC_(k[0]) + '</div>' +
      '<div style="font-size:20px;font-weight:bold;color:#0e3d7e;margin-top:4px">' + ESC_(k[1]) + '</div>' +
      (k[2] ? '<div style="font-size:12px;color:#666;margin-top:2px">' + ESC_(k[2]) + '</div>' : '') + '</td>').join('') +
    '</tr></table>';
}

function tabela_(cab, linhas, alinhar) {
  alinhar = alinhar || [];
  return '<table style="width:100%;border-collapse:collapse;font-size:13px;margin:8px 0 16px">' +
    '<tr>' + cab.map((c, i) => '<th style="text-align:' + (alinhar[i] || 'left') + ';border-bottom:2px solid #0e3d7e;padding:6px 8px;color:#0e3d7e">' + ESC_(c) + '</th>').join('') + '</tr>' +
    linhas.map((l, j) => '<tr style="background:' + (j % 2 ? '#fafbfd' : '#fff') + '">' +
      l.map((c, i) => '<td style="text-align:' + (alinhar[i] || 'left') + ';border-bottom:1px solid #eef0f4;padding:6px 8px">' + c + '</td>').join('') + '</tr>').join('') +
    '</table>';
}

function h3_(t) { return '<h3 style="color:#0e3d7e;font-size:15px;margin:18px 0 4px">' + ESC_(t) + '</h3>'; }

function selo_(pct) {
  if (!isFinite(pct)) return '<span style="color:#888">sem meta</span>';
  const cor = pct >= 1 ? '#008a17' : pct >= 0.8 ? '#b37400' : '#c62828';
  const ic = pct >= 1 ? '✔' : pct >= 0.8 ? '▲' : '✖';
  return '<span style="color:' + cor + ';font-weight:bold">' + ic + ' ' + PCT_(pct) + '</span>';
}

function mdParaHtml_(md) {
  let h = ESC_(md)
    .replace(/^### (.*)$/gm, '<h4 style="color:#0e3d7e;margin:12px 0 4px">$1</h4>')
    .replace(/^## (.*)$/gm, '<h3 style="color:#0e3d7e;margin:14px 0 4px">$1</h3>')
    .replace(/^# (.*)$/gm, '<h3 style="color:#0e3d7e;margin:14px 0 4px">$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>')
    .replace(/^\s*\d+\. (.*)$/gm, '<li>$1</li>');
  h = h.replace(/(<li>.*<\/li>\n?)+/g, m => '<ul style="margin:4px 0 8px 18px;padding:0">' + m + '</ul>');
  return h.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, ' ');
}

function blocoIA_(ctx, r, resumoJson, pedido) {
  if (!isTrue_(r.Incluir_IA) || !ctx.cfg.geminiConfigurado) return '';
  try {
    const t = geminiGerar_('CONTEXTO:\n```json\n' + JSON.stringify(resumoJson) + '\n```\n\nPEDIDO: ' + pedido, { maxTokens: 3000 }).texto;
    return '<div style="background:#f4f7fc;border-left:4px solid #1b64be;padding:12px 16px;margin-top:16px;border-radius:4px">' +
      '<div style="font-weight:bold;color:#1b64be;margin-bottom:6px">✨ Análise do Gemini</div>' + mdParaHtml_(t) + '</div>';
  } catch (e) {
    return '<p style="color:#888;font-size:12px">(Análise do Gemini indisponível: ' + ESC_(e.message) + ')</p>';
  }
}

// ---------------------------------------------------------------- Regras

function statusMes_(ctx, mesInfo) {
  const vs = vendasPeriodo_(ctx, mesInfo.de, mesInfo.ate);
  const total = soma_(vs, v => v[9]);
  const meta = metaDe_(ctx, mesInfo.ano, mesInfo.mes, 'Geral');
  const diaRef = ctx.ref.slice(0, 7) === mesInfo.de.slice(0, 7) ? Number(ctx.ref.slice(8, 10)) : mesInfo.dias;
  const proj = diaRef ? total / diaRef * mesInfo.dias : total;
  const porVend = agruparValor_(vs, 1).map(x => {
    const m = metaDe_(ctx, mesInfo.ano, mesInfo.mes, 'Vendedor', x.nome);
    return { nome: x.nome, valor: x.valor, meta: m, pct: m ? x.valor / m : NaN };
  });
  return { vendas: vs, total: total, meta: meta, pct: meta ? total / meta : NaN, proj: proj, diaRef: diaRef, porVend: porVend,
    porGestor: agruparValor_(vs, 2), porProduto: agruparValor_(vs, 5), porUnidade: agruparValor_(vs, 3), nfs: vs.length };
}

function regraResumo_(r, ctx) {
  if (!ctx.corte) return 'Base vazia — nada a enviar.';
  const mi = infoMes_(ctx.ref);
  const st = statusMes_(ctx, mi);
  const ant = statusMes_(ctx, mesAnterior_(ctx.ref));
  const ytd = vendasPeriodo_(ctx, mi.ano + '-01-01', ctx.ref);
  const totYtd = soma_(ytd, v => v[9]);
  let metaAno = 0; for (let m = 1; m <= 12; m++) metaAno += metaDe_(ctx, mi.ano, m, 'Geral');
  const ult = ultimaVenda_(ctx);
  const limite = Number(ctx.cfg.DIAS_ALERTA_SEM_VENDA || 45);
  const parados = vendedoresAtivos_(ctx).map(v => ({ nome: v.Nome, dias: ult[norm_(v.Nome)] ? diasEntre_(ult[norm_(v.Nome)], ctx.ref) : 999 }))
    .filter(v => v.dias >= limite).sort((a, b) => b.dias - a.dias);

  let corpo = kpis_([
    ['Faturamento ' + MESES_[mi.mes - 1], BRL_(st.total), st.meta ? 'Meta ' + BRL_(st.meta) : 'Sem meta cadastrada'],
    ['Atingimento', PCT_(st.pct), 'Projeção do mês ' + BRL_(st.proj)],
    ['Acumulado ' + mi.ano, BRL_(totYtd), metaAno ? PCT_(totYtd / metaAno) + ' da meta anual' : ''],
    ['NFs no mês', String(st.nfs), 'Mês anterior: ' + ant.nfs]
  ]);
  corpo += h3_('Top 5 vendedores do mês');
  corpo += tabela_(['#', 'Vendedor', 'Faturamento', 'Meta', 'Ating.'],
    st.porVend.slice(0, 5).map((v, i) => [i + 1, ESC_(v.nome), BRL_(v.valor), v.meta ? BRL_(v.meta) : '—', selo_(v.pct)]),
    ['center', 'left', 'right', 'right', 'right']);
  corpo += h3_('Por gestor');
  corpo += tabela_(['Gestor', 'Faturamento', 'Meta', 'Ating.'], st.porGestor.map(g => {
    const m = metaDe_(ctx, mi.ano, mi.mes, 'Gestor', g.nome);
    return [ESC_(g.nome), BRL_(g.valor), m ? BRL_(m) : '—', selo_(m ? g.valor / m : NaN)];
  }), ['left', 'right', 'right', 'right']);
  if (parados.length) {
    corpo += h3_('⚠ Vendedores sem venda há ' + limite + '+ dias (' + parados.length + ')');
    corpo += '<p style="font-size:13px">' + parados.map(p => ESC_(p.nome) + ' (' + (p.dias >= 999 ? 'nunca' : p.dias + 'd') + ')').join(' • ') + '</p>';
  }
  corpo += blocoIA_(ctx, r, {
    mes: MESES_LONGO_[mi.mes - 1] + '/' + mi.ano, dadosAte: ctx.corte, faturamentoMes: st.total, metaMes: st.meta, projecaoMes: st.proj,
    mesAnterior: ant.total, acumuladoAno: totYtd, metaAno: metaAno, topVendedores: st.porVend.slice(0, 10),
    gestores: st.porGestor, produtos: st.porProduto.slice(0, 8), semVenda: parados.slice(0, 15)
  }, 'Escreva um resumo executivo curto (máx. 180 palavras) para a gestora: situação do mês, principal risco e 3 ações para esta semana.');

  const d = destinos_(r, ctx);
  enviar_(ctx, d.lista, [], 'Resumo de vendas — ' + MESES_LONGO_[mi.mes - 1] + '/' + mi.ano,
    emailHtml_(ctx, 'Resumo de vendas', MESES_LONGO_[mi.mes - 1] + ' de ' + mi.ano + ' • parcial até ' + DTBR_(ctx.corte), corpo));
  return 'Resumo enviado para ' + (d.lista.join(', ') || '(ninguém — cadastre o e-mail da gestora)') + '.';
}

function regraSemVenda_(r, ctx) {
  const n = Number(r.Parametro || 30);
  const ult = ultimaVenda_(ctx);
  const ref = ctx.hoje < ctx.ref ? ctx.ref : ctx.hoje;
  const lista = vendedoresAtivos_(ctx).map(v => {
    const u = ult[norm_(v.Nome)];
    return { v: v, ultima: u || '', dias: u ? diasEntre_(u, ref) : 999 };
  }).filter(x => x.dias >= n).sort((a, b) => b.dias - a.dias);
  if (!lista.length) return 'Nenhum vendedor sem venda há ' + n + '+ dias.';

  const d = destinos_(r, ctx);
  let individuais = 0;
  if (d.vendedores) {
    lista.forEach((x, i) => {
      if (!x.v.Email) return;
      if (ctx.teste && i > 0) return; // no teste, só um exemplo individual
      const corpo = '<p>Olá, <b>' + ESC_(String(x.v.Nome).split(' ')[0]) + '</b>!</p>' +
        '<p>' + (x.ultima ? 'Sua última venda registrada foi em <b>' + DTBR_(x.ultima) + '</b> — há <b>' + x.dias + ' dias</b>.'
          : 'Ainda não há vendas registradas para você no período analisado.') + '</p>' +
        '<p>Queremos te apoiar a destravar os próximos negócios. Atualize seu pipeline e alinhe com seu gestor as oportunidades com previsão de fechamento nos próximos 15 dias.</p>' +
        '<p>Contamos com você! 💪</p>';
      if (enviar_(ctx, x.v.Email, emailGestorDe_(ctx, x.v.Gestor), 'Vamos retomar as vendas? Última venda há ' + (x.dias >= 999 ? '—' : x.dias) + ' dias',
        emailHtml_(ctx, 'Acompanhamento comercial', '', corpo))) individuais++;
    });
  }
  const corpoG = '<p>Vendedores ativos sem venda há <b>' + n + ' dias ou mais</b> (referência: ' + DTBR_(ref) + ').</p>' +
    tabela_(['Vendedor', 'Gestor', 'Última venda', 'Dias', 'E-mail cadastrado'],
      lista.map(x => [ESC_(x.v.Nome), ESC_(x.v.Gestor || ''), DTBR_(x.ultima), x.dias >= 999 ? '—' : x.dias, x.v.Email ? '✔' : '<span style="color:#c62828">não</span>']),
      ['left', 'left', 'center', 'right', 'center']);
  const destG = d.lista;
  enviar_(ctx, destG, [], '⚠ ' + lista.length + ' vendedor(es) sem venda há ' + n + '+ dias', emailHtml_(ctx, 'Vendedores sem venda', n + '+ dias', corpoG));
  return lista.length + ' vendedor(es) sem venda; ' + individuais + ' e-mail(s) individual(is); consolidado para ' + (destG.join(', ') || 'ninguém') + '.';
}

function regraMetaRisco_(r, ctx) {
  const lim = Number(r.Parametro || 80) / 100;
  const ref = ctx.ref;
  const mi = infoMes_(ref);
  const st = statusMes_(ctx, mi);
  const fracao = st.diaRef / mi.dias;
  const vendAtivos = vendedoresAtivos_(ctx);
  const realizado = {}; st.porVend.forEach(v => { realizado[norm_(v.nome)] = v.valor; });
  const lista = vendAtivos.map(v => {
    const meta = metaDe_(ctx, mi.ano, mi.mes, 'Vendedor', v.Nome);
    const real = realizado[norm_(v.Nome)] || 0;
    const esperado = meta * fracao;
    return { v: v, meta: meta, real: real, esperado: esperado, ritmo: esperado ? real / esperado : NaN, falta: Math.max(meta - real, 0) };
  }).filter(x => x.meta > 0 && x.ritmo < lim).sort((a, b) => a.ritmo - b.ritmo);
  if (!st.meta && !lista.length) return 'Sem metas cadastradas para ' + MESES_[mi.mes - 1] + '/' + mi.ano + '.';
  if (!lista.length) return 'Todos os vendedores com meta estão acima de ' + PCT_(lim) + ' do ritmo esperado.';

  const d = destinos_(r, ctx);
  let ind = 0;
  if (d.vendedores) {
    lista.forEach((x, i) => {
      if (!x.v.Email || (ctx.teste && i > 0)) return;
      const corpo = '<p>Olá, <b>' + ESC_(String(x.v.Nome).split(' ')[0]) + '</b>!</p>' +
        kpis_([['Meta do mês', BRL_(x.meta)], ['Realizado', BRL_(x.real), PCT_(x.real / x.meta) + ' da meta'], ['Falta', BRL_(x.falta), (mi.dias - st.diaRef) + ' dias restantes']]) +
        '<p>Pelo ritmo esperado até o dia ' + st.diaRef + ', você deveria estar em <b>' + BRL_(x.esperado) + '</b>. ' +
        'Vamos priorizar as oportunidades mais quentes e alinhar com seu gestor um plano para fechar o mês?</p>';
      if (enviar_(ctx, x.v.Email, emailGestorDe_(ctx, x.v.Gestor), 'Meta de ' + MESES_LONGO_[mi.mes - 1] + ': faltam ' + BRL_(x.falta),
        emailHtml_(ctx, 'Acompanhamento da meta', MESES_LONGO_[mi.mes - 1] + '/' + mi.ano, corpo))) ind++;
    });
  }
  const corpoG = '<p>Vendedores abaixo de <b>' + PCT_(lim) + '</b> do ritmo esperado da meta (dia ' + st.diaRef + ' de ' + mi.dias + ').</p>' +
    kpis_([['Equipe no mês', BRL_(st.total), st.meta ? 'Meta ' + BRL_(st.meta) : ''], ['Atingimento', PCT_(st.pct)], ['Projeção', BRL_(st.proj)]]) +
    tabela_(['Vendedor', 'Gestor', 'Meta', 'Realizado', 'Ritmo', 'Falta'],
      lista.map(x => [ESC_(x.v.Nome), ESC_(x.v.Gestor || ''), BRL_(x.meta), BRL_(x.real), selo_(x.ritmo), BRL_(x.falta)]),
      ['left', 'left', 'right', 'right', 'right', 'right']);
  enviar_(ctx, d.lista, [], '⚠ Meta em risco: ' + lista.length + ' vendedor(es) — ' + MESES_LONGO_[mi.mes - 1],
    emailHtml_(ctx, 'Meta em risco', MESES_LONGO_[mi.mes - 1] + '/' + mi.ano, corpoG));
  return lista.length + ' em risco; ' + ind + ' individual(is); consolidado para ' + (d.lista.join(', ') || 'ninguém') + '.';
}

function regraFechamento_(r, ctx) {
  const hojeMes = infoMes_(ctx.hoje);
  const mi = mesAnterior_(ctx.hoje);
  if (ctx.corte < mi.ate && ctx.corte.slice(0, 7) < mi.de.slice(0, 7)) {
    // ainda não importaram o mês fechado — avisa em vez de mandar números incompletos
    const d0 = destinos_(r, ctx);
    enviar_(ctx, ctx.cfg.EMAIL_GESTORA || d0.lista, [], 'Fechamento de ' + MESES_LONGO_[mi.mes - 1] + ' aguardando importação',
      emailHtml_(ctx, 'Fechamento aguardando dados', '', '<p>A base vai só até <b>' + DTBR_(ctx.corte) + '</b>. Importe o relatório de ' +
        MESES_LONGO_[mi.mes - 1] + ' para gerar o fechamento.</p>'));
    return 'Base desatualizada (até ' + ctx.corte + '); lembrete enviado.';
  }
  const st = statusMes_(ctx, mi);
  const ytd = vendasPeriodo_(ctx, mi.ano + '-01-01', mi.ate);
  const totYtd = soma_(ytd, v => v[9]);
  let metaYtd = 0, metaAno = 0;
  for (let m = 1; m <= 12; m++) { const x = metaDe_(ctx, mi.ano, m, 'Geral'); metaAno += x; if (m <= mi.mes) metaYtd += x; }
  const antAno = vendasPeriodo_(ctx, (mi.ano - 1) + mi.de.slice(4), (mi.ano - 1) + mi.ate.slice(4));
  const totAntAno = soma_(antAno, v => v[9]);

  let corpo = kpis_([
    ['Faturamento', BRL_(st.total), st.meta ? 'Meta ' + BRL_(st.meta) : 'Sem meta'],
    ['Atingimento', PCT_(st.pct), totAntAno ? 'vs ano anterior ' + PCT_(st.total / totAntAno - 1) : ''],
    ['Acumulado ' + mi.ano, BRL_(totYtd), metaYtd ? PCT_(totYtd / metaYtd) + ' da meta YTD' : ''],
    ['NFs / Ticket', st.nfs + ' NFs', 'Ticket ' + BRL_(st.nfs ? st.total / st.nfs : 0)]
  ]);
  corpo += h3_('Gestores');
  corpo += tabela_(['Gestor', 'Faturamento', 'Meta', 'Ating.'], st.porGestor.map(g => {
    const m = metaDe_(ctx, mi.ano, mi.mes, 'Gestor', g.nome);
    return [ESC_(g.nome), BRL_(g.valor), m ? BRL_(m) : '—', selo_(m ? g.valor / m : NaN)];
  }), ['left', 'right', 'right', 'right']);
  corpo += h3_('Vendedores');
  corpo += tabela_(['#', 'Vendedor', 'Faturamento', 'Meta', 'Ating.'],
    st.porVend.map((v, i) => [i + 1, ESC_(v.nome), BRL_(v.valor), v.meta ? BRL_(v.meta) : '—', selo_(v.pct)]),
    ['center', 'left', 'right', 'right', 'right']);
  corpo += h3_('Produtos mais vendidos');
  corpo += tabela_(['Produto', 'Faturamento'], st.porProduto.slice(0, 8).map(p => [ESC_(p.nome), BRL_(p.valor)]), ['left', 'right']);
  corpo += blocoIA_(ctx, r, {
    mes: MESES_LONGO_[mi.mes - 1] + '/' + mi.ano, faturamento: st.total, meta: st.meta, mesmoMesAnoAnterior: totAntAno,
    acumuladoAno: totYtd, metaAcumulada: metaYtd, metaAno: metaAno, gestores: st.porGestor, vendedores: st.porVend,
    unidades: st.porUnidade, produtos: st.porProduto.slice(0, 10)
  }, 'Faça a análise do fechamento do mês: destaques, pontos de atenção, comparação com meta e com o ano anterior, e plano de ação para o próximo mês.');

  const d = destinos_(r, ctx);
  enviar_(ctx, d.lista, [], 'Fechamento de vendas — ' + MESES_LONGO_[mi.mes - 1] + '/' + mi.ano,
    emailHtml_(ctx, 'Fechamento mensal', MESES_LONGO_[mi.mes - 1] + ' de ' + mi.ano, corpo));
  return 'Fechamento de ' + MESES_[mi.mes - 1] + '/' + mi.ano + ' enviado para ' + (d.lista.join(', ') || 'ninguém') + '.';
}

function regraRanking_(r, ctx) {
  if (!ctx.corte) return 'Base vazia.';
  const top = Number(r.Parametro || 10);
  const mi = infoMes_(ctx.ref);
  const st = statusMes_(ctx, mi);
  const medalha = i => ['🥇', '🥈', '🥉'][i] || (i + 1);
  const corpo = '<p>Ranking parcial de <b>' + MESES_LONGO_[mi.mes - 1] + '</b> (dados até ' + DTBR_(ctx.corte) + ').</p>' +
    tabela_(['', 'Vendedor', 'Faturamento', 'Ating. meta'],
      st.porVend.slice(0, top).map((v, i) => [medalha(i), ESC_(v.nome), BRL_(v.valor), selo_(v.pct)]), ['center', 'left', 'right', 'right']) +
    '<p>Bora pra cima, time! 🚀</p>';
  const d = destinos_(r, ctx);
  let para = d.lista.slice();
  if (d.vendedores) para = para.concat(vendedoresAtivos_(ctx).filter(v => v.Email).map(v => String(v.Email).trim()));
  para = para.filter((e, i, a) => a.indexOf(e) === i);
  // vai em cópia oculta para não expor a lista de e-mails
  if (!para.length) return 'Ninguém com e-mail cadastrado.';
  const html = emailHtml_(ctx, 'Ranking de vendas', MESES_LONGO_[mi.mes - 1] + '/' + mi.ano, corpo);
  if (ctx.teste) enviar_(ctx, para, [], 'Ranking de vendas — ' + MESES_LONGO_[mi.mes - 1], html);
  else MailApp.sendEmail({ to: ctx.cfg.EMAIL_GESTORA || para[0], bcc: para.join(','), subject: 'Ranking de vendas — ' + MESES_LONGO_[mi.mes - 1], htmlBody: html, name: ctx.cfg.EMPRESA || APP.nome });
  return 'Ranking enviado para ' + para.length + ' pessoa(s).';
}

function regraLembrete_(r, ctx) {
  const n = Number(r.Parametro || 35);
  const imps = readTable_(SH.IMP).filter(i => !/^\[DESFEITA\]/.test(String(i.Arquivo)));
  const ultima = imps.length ? String(imps[imps.length - 1].Data_Hora).slice(0, 10) : '';
  const dias = ultima ? diasEntre_(ultima, ctx.hoje) : 999;
  if (dias < n && !ctx.teste) return 'Última importação há ' + dias + ' dias — sem necessidade de lembrete.';
  const d = destinos_(r, ctx);
  enviar_(ctx, d.lista, [], '📥 Hora de atualizar o painel de vendas',
    emailHtml_(ctx, 'Atualize a base de vendas', '', '<p>A última importação foi ' + (ultima ? 'em <b>' + DTBR_(ultima) + '</b> (' + dias + ' dias)' : '<b>nunca</b>') +
      ' e os dados vão até <b>' + DTBR_(ctx.corte) + '</b>.</p><p>Exporte o relatório "Vendeu/Ganhou" do Salesforce e importe no painel (aba <b>Importar</b>). ' +
      'Pode importar o relatório completo: o painel ignora as NFs que já existem.</p>'));
  return 'Lembrete enviado (última importação há ' + dias + ' dias).';
}

// ---------------------------------------------------------------- Estoque × vendas (mesmas regras do painel)

/**
 * Para cada modelo de equipamento:
 *  giro médio = unidades vendidas nos últimos N meses fechados / N
 *  disponível = saldo nos locais configurados como disponíveis (padrão: ESTOQUE)
 *  cobertura  = disponível / giro (meses)
 *  necessidade = giro × (horizonte + prazo de reposição) × fator da meta + estoque de segurança
 *  sugestão de compra = necessidade − disponível (se positivo)
 * O fator da meta ajusta o giro quando há metas cadastradas para o horizonte (meta ÷ ritmo atual).
 */
function analiseEstoque_(ctx, horizonte) {
  const est = lerEstoque_();
  if (!est.linhas.length) return null;
  const cfg = ctx.cfg;
  const N = Number(cfg.ESTOQUE_BASE_MESES || 3), H = Number(horizonte || cfg.ESTOQUE_HORIZONTE_MESES || 3);
  const SEG = Number(cfg.ESTOQUE_SEGURANCA_MESES || 1), EXC = Number(cfg.ESTOQUE_EXCESSO_MESES || 6), LEAD = Number(cfg.LEAD_TIME_PADRAO || 45);
  const disp = String(cfg.ESTOQUE_LOCAIS_DISPONIVEIS || 'ESTOQUE').toUpperCase().split(/[;,]/).map(x => x.trim()).filter(String);
  const prods = {}; readTable_(SH.PROD).forEach(p => { prods[String(p.Modelo).toUpperCase()] = p; });
  // meses fechados da base
  const [cy, cm, cd] = (ctx.corte || ctx.hoje).split('-').map(Number);
  const completo = cd === new Date(cy, cm, 0).getDate();
  const fim = new Date(cy, completo ? cm - 1 : cm - 2, 1);
  const meses = []; for (let i = N - 1; i >= 0; i--) { const d = new Date(fim.getFullYear(), fim.getMonth() - i, 1); meses.push(d.getFullYear() * 100 + d.getMonth() + 1); }
  const doze = []; for (let i = 11; i >= 0; i--) { const d = new Date(fim.getFullYear(), fim.getMonth() - i, 1); doze.push(d.getFullYear() * 100 + d.getMonth() + 1); }
  const ym = v => Number(v[0].slice(0, 4)) * 100 + Number(v[0].slice(5, 7));
  const eq = ctx.vendas.filter(v => v[16] === 'Equipamento');
  const m = {};
  const get = k => m[k] = m[k] || { modelo: k, desc: '', qBase: 0, q12: 0, v12: 0, vTot: 0, qTot: 0, disp: 0, outros: 0, ult: '', porLocal: {} };
  eq.forEach(v => {
    const o = get(String(v[17]).toUpperCase()); const p = ym(v);
    if (!o.desc) o.desc = v[5];
    if (meses.indexOf(p) >= 0) o.qBase += v[8];
    if (doze.indexOf(p) >= 0) { o.q12 += v[8]; o.v12 += v[9]; }
    o.qTot += v[8]; o.vTot += v[9];
    if (v[0] > o.ult) o.ult = v[0];
  });
  est.linhas.forEach(l => {
    const o = get(String(l[5]).toUpperCase()); if (!o.desc) o.desc = l[4];
    if (disp.indexOf(String(l[2]).toUpperCase()) >= 0) o.disp += l[6]; else o.outros += l[6];
    o.porLocal[l[2]] = (o.porLocal[l[2]] || 0) + l[6];
  });
  // fator da meta: meta dos próximos H meses ÷ ritmo atual de faturamento (equipamentos)
  const ritmo = eq.filter(v => meses.indexOf(ym(v)) >= 0).reduce((s, v) => s + v[9], 0) / N;
  // a conta parte de hoje: até o pedido chegar (prazo de reposição) as vendas saem do estoque atual; a compra cobre H meses depois da chegada.
  // mês com meta: giro × (meta ÷ ritmo); mês sem meta cadastrada: giro puro
  const fatCache = {};
  const fatorMes = (y, mm) => { const k = y * 12 + mm; if (!(k in fatCache)) { const x = metaDe_(ctx, y, mm, 'Geral'); fatCache[k] = x && ritmo ? x / ritmo : 1; } return fatCache[k]; };
  const demandaPeriodo = (g, iniIso, dias) => { let tot = 0, rest = dias; let d = new Date(iniIso + 'T12:00:00'); let guarda = 0;
    while (rest > 0 && guarda++ < 60) { const y = d.getFullYear(), mm = d.getMonth() + 1, dm = new Date(y, mm, 0).getDate(); const ate = Math.min(rest, dm - d.getDate() + 1); tot += g * fatorMes(y, mm) * ate / dm; rest -= ate; d = new Date(y, mm, 1, 12); } return tot; };
  const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return fmtDate_(d); };
  const hojeIso = ctx.hoje, horDias = Math.round(H * 30.44);
  let metaH = 0, nMeta = 0; const ch = new Date(somaDias(hojeIso, LEAD) + 'T12:00:00');
  for (let i = 0; i < H; i++) { const d = new Date(ch.getFullYear(), ch.getMonth() + i, 1); const x = metaDe_(ctx, d.getFullYear(), d.getMonth() + 1, 'Geral'); if (x) { metaH += x; nMeta++; } }
  const fator = metaH && ritmo ? metaH / (ritmo * nMeta) : 1;
  const linhas = Object.keys(m).map(k => {
    const o = m[k], p = prods[k] || {};
    if (p.Ativo !== undefined && p.Ativo !== '' && !isTrue_(p.Ativo)) return null;
    if (!o.disp && !o.outros && !o.qBase) return null;
    const giro = o.qBase / N;
    const lead = Number(p.Lead_Time_Dias || LEAD) / 30;
    const preco = o.q12 ? o.v12 / o.q12 : (o.qTot ? o.vTot / o.qTot : 0);
    const cobertura = giro ? o.disp / giro : (o.disp ? Infinity : 0);
    const leadDias = Number(p.Lead_Time_Dias || LEAD), chegada = somaDias(hojeIso, leadDias);
    const consumo = demandaPeriodo(giro, hojeIso, leadDias), estChegada = Math.max(0, o.disp - consumo);
    const segUn = Math.max(giro * SEG, Number(p.Estoque_Minimo || 0));
    const demandaH = demandaPeriodo(giro, chegada, horDias);
    const necessidade = consumo + demandaH + segUn;
    const industrial = (p.Linha || '') === 'Industrial';
    // industrial (representação) é faturado pela Epson sob encomenda: não entra na sugestão de compra
    // uma única venda no período não justifica compra para estoque (trata como venda sob pedido)
    const esporadico = o.qBase <= 1 && o.disp <= 0 && !Number(p.Estoque_Minimo || 0);
    const sugestao = industrial || esporadico ? 0 : Math.max(0, Math.ceil(demandaH + segUn - estChegada));
    const diasSemVenda = o.ult ? diasEntre_(o.ult, ctx.corte || ctx.hoje) : 9999;
    let status = 'OK';
    if (industrial && o.disp <= 0) status = 'Sob encomenda';
    else if (o.disp <= 0 && giro === 0) status = 'Sem demanda';
    else if (esporadico) status = 'Esporádico';
    else if (o.disp <= 0 && giro > 0) status = 'Ruptura';
    else if (giro === 0 && o.disp > 0) status = diasSemVenda > 90 ? 'Sem giro' : 'Excesso';
    else if (giro > 0 && cobertura < lead + SEG) status = 'Risco';
    else if (cobertura > EXC) status = 'Excesso';
    return { modelo: k, descricao: p.Descricao || o.desc, linha: p.Linha || 'Transacional', giro: giro, disp: o.disp, outros: o.outros,
      cobertura: cobertura, preco: preco, custo: Number(p.Custo_Unitario || 0), necessidade: necessidade, sugestao: sugestao,
      valorSugestao: sugestao * (Number(p.Custo_Unitario || 0) || preco), ultimaVenda: o.ult, diasSemVenda: diasSemVenda, status: status, porLocal: o.porLocal };
  }).filter(Boolean).sort((a, b) => b.giro - a.giro);
  return { posicao: est.posicao, base: N, horizonte: H, fatorMeta: fator, metaHorizonte: metaH, ritmoMensal: ritmo, locaisDisponiveis: disp, modelos: linhas };
}

function regraEstoque_(r, ctx) {
  const a = analiseEstoque_(ctx, Number(r.Parametro || 0) || undefined);
  if (!a) return 'Sem posição de estoque importada.';
  const por = st => a.modelos.filter(x => x.status === st);
  const rup = por('Ruptura'), ris = por('Risco'), exc = por('Excesso'), sem = por('Sem giro');
  const comprar = a.modelos.filter(x => x.sugestao > 0).sort((x, y) => y.valorSugestao - x.valorSugestao);
  const un = a.modelos.reduce((s, x) => s + x.disp, 0);
  const valorEst = a.modelos.reduce((s, x) => s + x.disp * x.preco, 0);
  const cob = x => isFinite(x.cobertura) ? x.cobertura.toFixed(1).replace('.', ',') + ' m' : '—';
  let corpo = kpis_([
    ['Disponível para venda', un + ' un', 'Potencial ' + BRL_(valorEst)],
    ['Ruptura / risco', rup.length + ' / ' + ris.length, 'modelos'],
    ['Excesso / sem giro', exc.length + ' / ' + sem.length, 'modelos'],
    ['Sugestão de compra', comprar.reduce((s, x) => s + x.sugestao, 0) + ' un', BRL_(comprar.reduce((s, x) => s + x.valorSugestao, 0))]
  ]);
  corpo += '<p style="font-size:12px;color:#666">Posição de ' + DTBR_(a.posicao) + ' • giro médio dos últimos ' + a.base + ' meses fechados • horizonte de ' + a.horizonte +
    ' meses + prazo de reposição' + (a.metaHorizonte ? ' • demanda ajustada à meta (×' + a.fatorMeta.toFixed(2).replace('.', ',') + ')' : '') + '.</p>';
  if (comprar.length) {
    corpo += h3_('O que comprar');
    corpo += tabela_(['Modelo', 'Status', 'Giro/mês', 'Disponível', 'Cobertura', 'Comprar', 'Valor est.'],
      comprar.slice(0, 15).map(x => [ESC_(x.modelo), x.status === 'Ruptura' ? '<b style="color:#c62828">✖ Ruptura</b>' : x.status === 'Risco' ? '<b style="color:#b37400">▲ Risco</b>' : ESC_(x.status),
        x.giro.toFixed(1).replace('.', ','), x.disp, cob(x), '<b>' + x.sugestao + '</b>', BRL_(x.valorSugestao)]), ['left', 'left', 'right', 'right', 'right', 'right', 'right']);
  }
  if (exc.length || sem.length) {
    corpo += h3_('Estoque parado ou em excesso');
    corpo += tabela_(['Modelo', 'Status', 'Disponível', 'Cobertura', 'Última venda', 'Valor parado'],
      exc.concat(sem).sort((x, y) => y.disp * y.preco - x.disp * x.preco).slice(0, 12).map(x => [ESC_(x.modelo), ESC_(x.status), x.disp, cob(x), DTBR_(x.ultimaVenda), BRL_(x.disp * x.preco)]),
      ['left', 'left', 'right', 'right', 'center', 'right']);
  }
  corpo += blocoIA_(ctx, r, { posicao: a.posicao, horizonteMeses: a.horizonte, fatorMeta: a.fatorMeta, ritmoMensal: a.ritmoMensal,
    modelos: a.modelos.slice(0, 30).map(x => ({ modelo: x.modelo, linha: x.linha, status: x.status, giroMes: +x.giro.toFixed(2), disponivel: x.disp, outrosLocais: x.outros,
      coberturaMeses: isFinite(x.cobertura) ? +x.cobertura.toFixed(1) : null, sugestaoCompra: x.sugestao, precoMedio: Math.round(x.preco) })) },
    'Analise o estoque contra o giro de vendas: o que comprar primeiro, o que está parado e como girar (promoção, transferência entre filiais, demonstração), em até 200 palavras.');
  const d = destinos_(r, ctx);
  enviar_(ctx, d.lista, [], 'Estoque × vendas: ' + rup.length + ' ruptura(s), ' + ris.length + ' em risco',
    emailHtml_(ctx, 'Estoque e sugestão de compra', 'Posição de ' + DTBR_(a.posicao), corpo));
  return a.modelos.length + ' modelos; ' + rup.length + ' ruptura, ' + ris.length + ' risco, ' + comprar.length + ' com sugestão de compra.';
}
