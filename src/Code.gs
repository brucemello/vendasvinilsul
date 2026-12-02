/**
 * Painel de Gestão de Vendas — Epson | Vinisul
 * Núcleo: estrutura da planilha, menu, web app e API de dados para o painel.
 */
const APP = { nome: 'Painel de Gestão de Vendas', versao: '1.0.0' };

const SH = {
  BASE: 'Base_Vendas', IMP: 'Importacoes', GES: 'Gestores', VEN: 'Vendedores', MET: 'Metas',
  AUT: 'Automacoes', LOG: 'Log_Disparos', IA: 'Historico_IA', CFG: 'Config'
};

const HDR = {
  Base_Vendas: ['Chave', 'Data', 'Ano', 'Mes', 'Vendedor', 'Gestor', 'Unidade', 'UF', 'Produto', 'Codigo', 'NF',
    'Quantidade', 'Valor_Unitario', 'Valor_Total', 'Cliente', 'CNPJ_CPF', 'Oportunidade', 'Importacao_ID', 'Importado_Em', 'Linha'],
  Importacoes: ['Importacao_ID', 'Data_Hora', 'Origem', 'Arquivo', 'Linhas_Lidas', 'Novas', 'Duplicadas', 'Ignoradas',
    'Periodo_De', 'Periodo_Ate', 'Valor_Novo', 'Usuario'],
  Gestores: ['Nome', 'Email', 'Telefone', 'Unidade', 'Ativo', 'Observacao'],
  Vendedores: ['Nome', 'Gestor', 'Unidade', 'Email', 'Telefone', 'Ativo', 'Admissao', 'Observacao'],
  Metas: ['Ano', 'Mes', 'Nivel', 'Nome', 'Meta_Valor', 'Meta_Qtd', 'Atualizado_Em'],
  Automacoes: ['ID', 'Ativo', 'Nome', 'Tipo', 'Frequencia', 'Dia', 'Hora', 'Parametro', 'Destinatarios', 'Incluir_IA',
    'Ultimo_Disparo', 'Observacao'],
  Log_Disparos: ['Data_Hora', 'Automacao', 'Tipo', 'Destinatarios', 'Status', 'Detalhe'],
  Historico_IA: ['Data_Hora', 'Usuario', 'Pergunta', 'Resposta', 'Modelo'],
  Config: ['Chave', 'Valor', 'Descricao']
};

const CFG_DEFAULT = [
  ['EMPRESA', 'Vinisul • Epson', 'Nome exibido no painel e nos e-mails'],
  ['NOME_GESTORA', '', 'Nome da gestora comercial'],
  ['EMAIL_GESTORA', '', 'E-mail da gestora (recebe resumos e alertas)'],
  ['GEMINI_MODELO', 'gemini-3.6-flash', 'Modelo do Gemini usado nas análises'],
  ['DIAS_ALERTA_SEM_VENDA', '45', 'Dias sem venda para marcar o vendedor em alerta no painel'],
  ['CRESCIMENTO_PADRAO', '15', '% de crescimento sugerido no planejamento de metas'],
  ['URL_PAINEL', '', 'Link do painel (Web App) para incluir nos e-mails']
];

// ---------------------------------------------------------------- Menu / Web App

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📊 Painel de Vendas')
    .addItem('Abrir painel', 'abrirPainel')
    .addSeparator()
    .addItem('Configuração inicial (criar abas)', 'setup')
    .addItem('Instalar / atualizar gatilhos', 'instalarGatilhos')
    .addItem('Executar automações pendentes agora', 'runAutomations')
    .addToUi();
}

function abrirPainel() {
  const html = HtmlService.createHtmlOutputFromFile('Index').setWidth(1600).setHeight(950);
  SpreadsheetApp.getUi().showModalDialog(html, APP.nome);
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP.nome)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// ---------------------------------------------------------------- Setup

function setup() {
  PropertiesService.getScriptProperties().setProperty('SPREADSHEET_ID', SpreadsheetApp.getActive().getId());
  Object.keys(HDR).forEach(n => sheet_(n));
  // Config: garante todas as chaves
  const cfgSh = sheet_(SH.CFG);
  const atuais = readTable_(SH.CFG).map(r => r.Chave);
  const faltam = CFG_DEFAULT.filter(r => atuais.indexOf(r[0]) < 0);
  if (faltam.length) cfgSh.getRange(cfgSh.getLastRow() + 1, 1, faltam.length, 3).setValues(faltam);
  if (readTable_(SH.AUT).length === 0) writeTable_(SH.AUT, AUT_DEFAULT());
  instalarGatilhos();
  try {
    SpreadsheetApp.getUi().alert('Painel configurado ✅\n\nAbra pelo menu "📊 Painel de Vendas > Abrir painel" e faça a primeira importação.');
  } catch (e) { /* execução fora da planilha */ }
  return true;
}

function instalarGatilhos() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'runAutomations')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runAutomations').timeBased().everyHours(1).create();
  return true;
}

// ---------------------------------------------------------------- Helpers de planilha

function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
}

function sheet_(name) {
  const s = ss_();
  let sh = s.getSheetByName(name);
  if (!sh) {
    sh = s.insertSheet(name);
    const h = HDR[name];
    sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#0e3d7e').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function tz_() { return ss_().getSpreadsheetTimeZone() || 'America/Sao_Paulo'; }

function fmtDate_(d) { return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd'); }
function fmtDT_(d) { return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd HH:mm'); }

function cellOut_(v) {
  if (v instanceof Date) {
    return (v.getHours() || v.getMinutes()) ? fmtDT_(v) : fmtDate_(v);
  }
  return v;
}

function readTable_(name) {
  const sh = sheet_(name);
  const v = sh.getDataRange().getValues();
  const h = v.shift() || [];
  return v.filter(r => r.some(c => c !== '' && c !== null))
    .map(r => { const o = {}; h.forEach((k, i) => { o[k] = cellOut_(r[i]); }); return o; });
}

function writeTable_(name, objs) {
  const sh = sheet_(name);
  const h = HDR[name];
  const last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, Math.max(sh.getLastColumn(), h.length)).clearContent();
  if (objs.length) {
    sh.getRange(2, 1, objs.length, h.length)
      .setValues(objs.map(o => h.map(k => (o[k] === undefined || o[k] === null) ? '' : o[k])));
  }
}

function appendRows_(name, rows) {
  if (!rows.length) return;
  const sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function isTrue_(v) { return v === true || /^(true|sim|s|1|x|verdadeiro)$/i.test(String(v).trim()); }

function cfg_(chave) {
  const r = readTable_(SH.CFG).find(x => x.Chave === chave);
  return r ? String(r.Valor) : '';
}

function norm_(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// ---------------------------------------------------------------- API do painel

/** Carrega tudo o que o painel precisa em uma única chamada. */
function getBootstrap() {
  return {
    vendas: lerVendas_(),
    gestores: readTable_(SH.GES),
    vendedores: readTable_(SH.VEN),
    metas: readTable_(SH.MET),
    automacoes: readTable_(SH.AUT),
    importacoes: readTable_(SH.IMP).reverse().slice(0, 100),
    logs: readTable_(SH.LOG).reverse().slice(0, 100),
    historicoIA: readTable_(SH.IA).reverse().slice(0, 30),
    config: getConfigPublica_(),
    usuario: Session.getActiveUser().getEmail(),
    hoje: fmtDate_(new Date()),
    versao: APP.versao
  };
}

/**
 * Vendas em formato compacto (array de arrays) para o painel:
 * [0 data, 1 vendedor, 2 gestor, 3 unidade, 4 uf, 5 produto, 6 codigo, 7 nf, 8 qtd, 9 valor, 10 cliente, 11 cnpj, 12 oportunidade, 13 importacao]
 */
function lerVendas_() {
  const sh = sheet_(SH.BASE);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues()
    .filter(r => r[1])
    .map(r => [
      r[1] instanceof Date ? fmtDate_(r[1]) : String(r[1]).slice(0, 10),
      String(r[4]), String(r[5]), String(r[6]), String(r[7]), String(r[8]), String(r[9]), String(r[10]),
      Number(r[11]) || 0, Number(r[13]) || 0, String(r[14]).trim(), String(r[15]), String(r[16]), String(r[17])
    ]);
}

function getConfigPublica_() {
  const o = {};
  readTable_(SH.CFG).forEach(r => { o[r.Chave] = String(r.Valor); });
  o.geminiConfigurado = !!PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  return o;
}

function salvarConfig(obj) {
  const props = PropertiesService.getScriptProperties();
  if (obj.GEMINI_API_KEY) props.setProperty('GEMINI_API_KEY', String(obj.GEMINI_API_KEY).trim());
  if (obj.REMOVER_GEMINI_KEY) props.deleteProperty('GEMINI_API_KEY');
  delete obj.GEMINI_API_KEY; delete obj.REMOVER_GEMINI_KEY; delete obj.geminiConfigurado;
  const linhas = readTable_(SH.CFG);
  Object.keys(obj).forEach(k => {
    const r = linhas.find(x => x.Chave === k);
    if (r) r.Valor = obj[k]; else linhas.push({ Chave: k, Valor: obj[k], Descricao: '' });
  });
  writeTable_(SH.CFG, linhas);
  return getConfigPublica_();
}

/** Salva uma tabela de cadastro inteira (Gestores, Vendedores, Automacoes). */
function salvarTabela(nome, linhas) {
  const permitidas = [SH.GES, SH.VEN, SH.AUT];
  if (permitidas.indexOf(nome) < 0) throw new Error('Tabela não permitida: ' + nome);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (nome === SH.AUT) {
      linhas.forEach((r, i) => { if (!r.ID) r.ID = 'A' + Utilities.getUuid().slice(0, 6).toUpperCase(); });
    }
    writeTable_(nome, linhas.filter(r => String(r.Nome || '').trim()));
  } finally { lock.releaseLock(); }
  return readTable_(nome);
}

/** Substitui as metas de um ano + nível (mantém as demais). */
function salvarMetas(ano, nivel, linhas) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const agora = fmtDT_(new Date());
    const outras = readTable_(SH.MET).filter(r => !(Number(r.Ano) === Number(ano) && r.Nivel === nivel));
    const novas = linhas
      .filter(r => Number(r.Meta_Valor) > 0 || Number(r.Meta_Qtd) > 0)
      .map(r => ({ Ano: Number(ano), Mes: Number(r.Mes), Nivel: nivel, Nome: r.Nome || 'Geral',
        Meta_Valor: Math.round(Number(r.Meta_Valor) * 100) / 100, Meta_Qtd: Number(r.Meta_Qtd) || '', Atualizado_Em: agora }));
    const tudo = outras.concat(novas).sort((a, b) => a.Ano - b.Ano || String(a.Nivel).localeCompare(b.Nivel) ||
      String(a.Nome).localeCompare(b.Nome) || a.Mes - b.Mes);
    writeTable_(SH.MET, tudo);
  } finally { lock.releaseLock(); }
  return readTable_(SH.MET);
}

/** Adiciona ao cadastro vendedores e gestores que aparecem na base e ainda não existem. */
function sincronizarEquipe() {
  const vendas = lerVendas_();
  const ges = readTable_(SH.GES), ven = readTable_(SH.VEN);
  const gSet = {}; ges.forEach(g => { gSet[norm_(g.Nome)] = 1; });
  const vSet = {}; ven.forEach(v => { vSet[norm_(v.Nome)] = 1; });
  let ng = 0, nv = 0;
  // último gestor/unidade de cada vendedor (venda mais recente)
  const ult = {};
  vendas.slice().sort((a, b) => a[0] < b[0] ? -1 : 1).forEach(r => { ult[r[1]] = { gestor: r[2], unidade: r[3] }; });
  vendas.forEach(r => {
    if (r[2] && !gSet[norm_(r[2])]) { gSet[norm_(r[2])] = 1; ges.push({ Nome: r[2], Email: '', Telefone: '', Unidade: r[3], Ativo: true, Observacao: 'Criado pela importação' }); ng++; }
  });
  Object.keys(ult).forEach(nome => {
    if (nome && !vSet[norm_(nome)]) {
      vSet[norm_(nome)] = 1;
      ven.push({ Nome: nome, Gestor: ult[nome].gestor, Unidade: ult[nome].unidade, Email: '', Telefone: '', Ativo: true, Admissao: '', Observacao: 'Criado pela importação' });
      nv++;
    }
  });
  if (ng) writeTable_(SH.GES, ges);
  if (nv) writeTable_(SH.VEN, ven);
  return { gestoresNovos: ng, vendedoresNovos: nv, gestores: readTable_(SH.GES), vendedores: readTable_(SH.VEN) };
}
