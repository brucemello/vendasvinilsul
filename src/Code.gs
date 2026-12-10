/**
 * Painel de Gestão de Vendas — Epson | Vinisul
 * Núcleo: estrutura da planilha, menu, web app e API de dados para o painel.
 */
const APP = { nome: 'Painel de Gestão de Vendas', versao: '2.9.0' };

const SH = {
  BASE: 'Base_Vendas', IMP: 'Importacoes', GES: 'Gestores', VEN: 'Vendedores', MET: 'Metas',
  AUT: 'Automacoes', LOG: 'Log_Disparos', IA: 'Historico_IA', CFG: 'Config',
  EST: 'Estoque', PROD: 'Produtos', UNI: 'Unidades', MF: 'Metas_Filial',
  PIPE: 'Pipeline', FECH: 'Fechamento_Mes', ALIN: 'Alinhamento_Mes'
};

const HDR = {
  Base_Vendas: ['Chave', 'Data', 'Ano', 'Mes', 'Vendedor', 'Gestor', 'Unidade', 'UF', 'Produto', 'Codigo', 'NF',
    'Quantidade', 'Valor_Unitario', 'Valor_Total', 'Cliente', 'CNPJ_CPF', 'Oportunidade', 'Importacao_ID', 'Importado_Em', 'Linha', 'Fonte', 'Categoria', 'Modelo', 'Fase'],
  Importacoes: ['Importacao_ID', 'Data_Hora', 'Origem', 'Arquivo', 'Linhas_Lidas', 'Novas', 'Duplicadas', 'Ignoradas',
    'Periodo_De', 'Periodo_Ate', 'Valor_Novo', 'Usuario'],
  Gestores: ['Nome', 'Email', 'Telefone', 'Unidade', 'Ativo', 'Observacao'],
  Vendedores: ['Nome', 'Gestor', 'Unidade', 'Email', 'Telefone', 'Ativo', 'Admissao', 'Observacao'],
  Metas: ['Ano', 'Mes', 'Nivel', 'Nome', 'Meta_Valor', 'Meta_Qtd', 'Atualizado_Em'],
  Automacoes: ['ID', 'Ativo', 'Nome', 'Tipo', 'Frequencia', 'Dia', 'Hora', 'Parametro', 'Destinatarios', 'Incluir_IA',
    'Ultimo_Disparo', 'Observacao'],
  Log_Disparos: ['Data_Hora', 'Automacao', 'Tipo', 'Destinatarios', 'Status', 'Detalhe'],
  Historico_IA: ['Data_Hora', 'Usuario', 'Pergunta', 'Resposta', 'Modelo'],
  Config: ['Chave', 'Valor', 'Descricao'],
  Estoque: ['Data_Posicao', 'Empresa', 'Unidade', 'Local', 'Localizacao', 'Codigo', 'Descricao', 'Modelo', 'Saldo', 'Importacao_ID'],
  Produtos: ['Modelo', 'Descricao', 'Linha', 'Categoria', 'Custo_Unitario', 'Lead_Time_Dias', 'Estoque_Minimo', 'Ativo', 'Observacao', 'Familia'],
  Unidades: ['Codigo_Estoque', 'Cidade', 'Unidade_Venda', 'Observacao'],
  // metas por filial (regional) e trimestre, separadas por linha; Unidades = unidades de venda da regional (separadas por ;)
  Metas_Filial: ['Ano', 'Linha', 'Regional', 'Unidades', 'T1', 'T2', 'T3', 'T4', 'Total', 'Atualizado_Em'],
  // foto do funil completo (todas as fases); cada importação é uma foto, o painel usa a mais recente
  Pipeline: ['Importacao_ID', 'Data_Foto', 'Linha', 'Tipo', 'Fase', 'Status', 'Oportunidade', 'Unidade', 'Produto', 'Modelo', 'Marca',
    'Vendedor', 'Gestor', 'Valor', 'Quantidade', 'Criado', 'Fechamento', 'Duracao', 'Regiao', 'UF', 'Origem', 'Faturamento', 'Categoria'],
  // relatório "Máquinas com fechamento para este mês" (uma foto por importação; o painel usa a mais recente de cada mês)
  Fechamento_Mes: ['Importacao_ID', 'Mes_Ref', 'Data_Foto', 'Oportunidade', 'Vendedor', 'Gestor', 'Unidade', 'Fechamento', 'Fase', 'Produto',
    'Modelo', 'Marca', 'Categoria', 'Linha', 'Preco_Total', 'Valor_Opp', 'Cidade', 'UF', 'Criado', 'Ultima_Atividade', 'Trade_In'],
  // o que foi combinado com o vendedor para cada oportunidade do mês
  Alinhamento_Mes: ['Mes_Ref', 'Oportunidade', 'Vendedor', 'Gestor', 'Valor', 'Compromisso', 'Nova_Data', 'Proximo_Passo', 'Comentario',
    'Enviado_Em', 'Enviado_Para', 'Confirmado', 'Atualizado_Em', 'Atualizado_Por']
};

/** Códigos de filial do estoque sem número no nome da unidade de venda (ex.: VS-SP). */
const UNIDADES_PADRAO_ = { '21': 'VS-SP', '11': 'VS-PR', '61': 'VS-SC', '31': 'VS-RS', '141': 'VS-RJ-141', '151': 'VS-GO-151', '171': 'VS-MG-171', '191': 'VS-DF-191' };

const CFG_DEFAULT = [
  ['EMPRESA', 'Vinisul • Epson', 'Nome exibido no painel e nos e-mails'],
  ['NOME_GESTORA', '', 'Nome da gestora comercial'],
  ['EMAIL_GESTORA', '', 'E-mail da gestora (recebe resumos e alertas)'],
  ['GEMINI_MODELO', 'gemini-3.6-flash', 'Modelo do Gemini usado nas análises'],
  ['DIAS_ALERTA_SEM_VENDA', '45', 'Dias sem venda para marcar o vendedor em alerta no painel'],
  ['CRESCIMENTO_PADRAO', '15', '% de crescimento sugerido no planejamento de metas'],
  ['URL_PAINEL', '', 'Link do painel (Web App) para incluir nos e-mails'],
  ['ABRIR_PAINEL_AUTOMATICO', 'S', 'Abre o painel sozinho ao abrir a planilha (S/N)'],
  ['ESTOQUE_LOCAIS_DISPONIVEIS', 'ESTOQUE', 'Locais do estoque que contam como disponíveis para venda (separe por ;)'],
  ['ESTOQUE_BASE_MESES', '6', 'Meses fechados usados para calcular o giro médio'],
  ['ESTOQUE_HORIZONTE_MESES', '3', 'Horizonte (meses) da necessidade de compra'],
  ['ESTOQUE_SEGURANCA_MESES', '1', 'Estoque de segurança, em meses de venda'],
  ['ESTOQUE_EXCESSO_MESES', '6', 'Cobertura acima disso é considerada excesso'],
  ['LEAD_TIME_PADRAO', '45', 'Prazo padrão de reposição (dias) quando o produto não tem um'],
  ['MODELOS_INDUSTRIAIS', 'V4000; V7000; F11070; F11070H; F20070; F20070H; F3070; ML8000; MONNALISA', 'Modelos sempre tratados como linha Industrial (separe por ;). A linha definida à mão em Cadastros › Produtos tem prioridade'],
  ['FUNIL_PROBABILIDADES', 'Prospecção=10; Levantamento=20; Orçamento=30; Proposta=40; Negociação=60; Reserva=70; Aguardando documentos=80; Análise financeira=85; Emissão do contrato=90', 'Chance de fechamento (%) de cada fase do funil, usada no pipeline ponderado'],
  ['FUNIL_DIAS_SEM_ATIVIDADE', '7', 'Dias sem atividade para marcar uma oportunidade do mês como parada'],
  ['FUNIL_FASES_ESTOQUE', 'Proposta; Negociação; Análise financeira; Emissão do contrato; Assinatura', 'Fases do funil que contam na demanda do estoque (compra pelo funil)'],
  ['FUNIL_FASES_ESTOQUE', 'Proposta; Negociação; Análise financeira; Emissão do contrato; Assinatura', 'Fases do funil que contam na demanda do estoque (compra pelo funil)']
];

// ---------------------------------------------------------------- Menu / Web App

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📊 Painel de Vendas')
    .addItem('Abrir painel', 'abrirPainel')
    .addItem('Abrir em tela cheia (nova aba)', 'abrirTelaCheia')
    .addSeparator()
    .addItem('Configuração inicial (criar abas)', 'setup')
    .addItem('Instalar / atualizar gatilhos', 'instalarGatilhos')
    .addItem('Executar automações pendentes agora', 'runAutomations')
    .addToUi();
}

function abrirPainel() {
  // abre grande; o próprio painel se ajusta ao tamanho da tela de quem abriu (google.script.host.setWidth/setHeight)
  const html = HtmlService.createHtmlOutputFromFile('Index').setWidth(1800).setHeight(1000);
  SpreadsheetApp.getUi().showModalDialog(html, APP.nome);
}

/** Gatilho instalável de abertura da planilha: abre o painel sozinho (Configurações › Abrir painel ao abrir a planilha). */
function abrirPainelAoAbrir() {
  if (String(cfg_('ABRIR_PAINEL_AUTOMATICO') || 'S').toUpperCase().charAt(0) === 'N') return;
  try { abrirPainel(); } catch (e) { console.log('Painel não abriu automaticamente: ' + e.message); }
}

/** Abre o link do painel (Web App) numa aba do navegador, em tela cheia. */
function abrirTelaCheia() {
  const url = cfg_('URL_PAINEL');
  if (!url) {
    SpreadsheetApp.getUi().alert('Cadastre o link do painel em Configurações › Link do painel (Web App ou link /dev) para abrir em tela cheia.');
    return;
  }
  const html = HtmlService.createHtmlOutput('<script>window.open(' + JSON.stringify(url) + ',"_blank");google.script.host.close();</script>' +
    '<p style="font:14px Arial">Se a aba não abriu, <a href="' + url.replace(/"/g, '&quot;') + '" target="_blank">clique aqui</a>.</p>').setWidth(360).setHeight(90);
  SpreadsheetApp.getUi().showModalDialog(html, 'Abrindo o painel…');
}

/** Garante o gatilho de abertura automática (um só por planilha, de quem instalou primeiro). */
function garantirGatilhoAbertura_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('GATILHO_ABERTURA')) return;
  const meus = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'abrirPainelAoAbrir');
  if (!meus.length) ScriptApp.newTrigger('abrirPainelAoAbrir').forSpreadsheet(ss_()).onOpen().create();
  props.setProperty('GATILHO_ABERTURA', Session.getEffectiveUser().getEmail() || 'sim');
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
  const auts = readTable_(SH.AUT);
  const idsAut = auts.map(a => a.ID);
  const novasAut = AUT_DEFAULT().filter(a => idsAut.indexOf(a.ID) < 0);
  if (novasAut.length) writeTable_(SH.AUT, auts.concat(novasAut));
  sincronizarUnidades_();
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
  PropertiesService.getScriptProperties().deleteProperty('GATILHO_ABERTURA');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'abrirPainelAoAbrir').forEach(t => ScriptApp.deleteTrigger(t));
  garantirGatilhoAbertura_();
  return true;
}

// ---------------------------------------------------------------- Helpers de planilha

let SS_ = null;
function ss_() {
  if (SS_) return SS_; // uma abertura da planilha por chamada (antes abria a cada leitura de aba)
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  SS_ = id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  return SS_;
}

const HDR_OK_ = {};
const SHEETS_ = {};
function sheet_(name) {
  if (SHEETS_[name]) return SHEETS_[name];
  const s = ss_();
  let sh = s.getSheetByName(name);
  if (sh && HDR[name] && !HDR_OK_[name]) {
    // versões novas acrescentam colunas no fim: completa o cabeçalho de planilhas antigas
    const h = HDR[name];
    const atual = sh.getRange(1, 1, 1, h.length).getValues()[0];
    if (atual.some((v, i) => v !== h[i])) {
      sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#0e3d7e').setFontColor('#ffffff');
    }
    HDR_OK_[name] = true;
  }
  if (!sh) {
    // duas chamadas ao mesmo tempo podem tentar criar a mesma aba: quem chegar depois só usa a que já existe
    try {
      sh = s.insertSheet(name);
      const h = HDR[name];
      sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#0e3d7e').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    } catch (e) {
      SpreadsheetApp.flush();
      sh = SpreadsheetApp.openById(s.getId()).getSheetByName(name);
      if (!sh) throw e;
    }
  }
  SHEETS_[name] = sh;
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

// ---------------------------------------------------------------- cache da execução
// Cada chamada ao servidor lê cada aba no máximo uma vez; toda gravação limpa o que depende daquela aba.
const MEMO_ = {};
function memo_(k, fn) { if (!(k in MEMO_)) MEMO_[k] = fn(); return MEMO_[k]; }
const DEPENDE_ = {
  Base_Vendas: ['vendas'], Estoque: ['estoque'], Pipeline: ['pipeline'], Fechamento_Mes: ['fech'], Alinhamento_Mes: ['fech'],
  Produtos: ['regras', 'vendas', 'pipeline'], Config: ['regras', 'vendas', 'pipeline'], Vendedores: ['pipeline', 'fech']
};
function inval_(name) { delete MEMO_['T|' + name]; (DEPENDE_[name] || []).forEach(k => { delete MEMO_[k]; }); }

function readTable_(name) {
  const base = memo_('T|' + name, () => {
    const v = sheet_(name).getDataRange().getValues();
    const h = v.shift() || [];
    return v.filter(r => r.some(c => c !== '' && c !== null))
      .map(r => { const o = {}; h.forEach((k, i) => { o[k] = cellOut_(r[i]); }); return o; });
  });
  return base.map(o => Object.assign({}, o)); // cópia: quem altera não suja o cache
}

function writeTable_(name, objs) {
  inval_(name);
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
  inval_(name);
  const sh = sheet_(name);
  sh.getRange(sh.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function isTrue_(v) { return v === true || /^(true|sim|s|1|x|verdadeiro)$/i.test(String(v).trim()); }

function cfg_(chave) {
  const r = readTable_(SH.CFG).find(x => x.Chave === chave);
  if (r) return String(r.Valor);
  const d = CFG_DEFAULT.find(x => x[0] === chave); // chave nova que ainda não está na aba Config
  return d ? String(d[1]) : '';
}

/** Versões novas trazem chaves novas de configuração: inclui as que faltam na aba Config, com o valor padrão. */
function garantirConfig_() {
  const atuais = readTable_(SH.CFG).map(r => r.Chave);
  const faltam = CFG_DEFAULT.filter(r => atuais.indexOf(r[0]) < 0);
  if (!faltam.length) return;
  const sh = sheet_(SH.CFG);
  sh.getRange(sh.getLastRow() + 1, 1, faltam.length, 3).setValues(faltam);
  inval_(SH.CFG);
}

function norm_(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

// ---------------------------------------------------------------- API do painel

/** Carrega tudo o que o painel precisa em uma única chamada. */
function getBootstrap() {
  try { garantirGatilhoAbertura_(); } catch (e) { /* sem permissão de gatilho para este usuário */ }
  try { garantirConfig_(); } catch (e) { /* planilha só leitura */ }
  // versões novas trazem automações novas: inclui as que faltam sem mexer nas existentes
  const auts = readTable_(SH.AUT);
  if (auts.length) {
    const ids = auts.map(x => x.ID);
    const faltam = AUT_DEFAULT().filter(x => ids.indexOf(x.ID) < 0);
    if (faltam.length) writeTable_(SH.AUT, auts.concat(faltam));
  }
  return {
    vendas: lerVendas_(),
    gestores: readTable_(SH.GES),
    vendedores: readTable_(SH.VEN),
    metas: readTable_(SH.MET),
    automacoes: readTable_(SH.AUT),
    importacoes: readTable_(SH.IMP).reverse().slice(0, 100),
    logs: readTable_(SH.LOG).reverse().slice(0, 100),
    historicoIA: readTable_(SH.IA).reverse().slice(0, 30),
    estoque: lerEstoque_(),
    metasFilial: readTable_(SH.MF),
    produtos: readTable_(SH.PROD),
    unidades: readTable_(SH.UNI),
    pipeline: lerPipeline_(),
    fechamento: lerFechamento_(),
    config: getConfigPublica_(),
    usuario: Session.getActiveUser().getEmail(),
    hoje: fmtDate_(new Date()),
    versao: APP.versao
  };
}

/**
 * Vendas em formato compacto (array de arrays) para o painel:
 * [0 data, 1 vendedor, 2 gestor, 3 unidade, 4 uf, 5 produto, 6 codigo, 7 nf, 8 qtd, 9 valor, 10 cliente, 11 cnpj, 12 oportunidade, 13 importacao,
 *  14 linha, 15 fonte, 16 categoria, 17 modelo, 18 fase]
 */
function lerVendas_() { return memo_('vendas', lerVendasPlanilha_); }
function lerVendasPlanilha_() {
  const sh = sheet_(SH.BASE);
  const n = sh.getLastRow() - 1;
  if (n < 1) return [];
  const regras = regrasLinha_();
  return sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues()
    .filter(r => r[1])
    .map(r => {
      const mod = String(r[22] || modelo_(r[8]));
      let cat = String(r[21] || categoria_(r[8]));
      if (cat !== 'Equipamento' && ehModeloIndustrial_(regras, mod, r[8]) && !/\bpara\b/i.test(r[8])) cat = 'Equipamento';
      // a linha segue o modelo (lista de industriais / cadastro), para reclassificar sem reimportar
      const orig = String(r[19] || 'Transacional'), rep = String(r[20] || 'NF') !== 'NF' && orig === 'Industrial';
      const lin = cat === 'Equipamento' ? linhaItem_(regras, mod, r[8], orig, rep) : orig;
      // por que caiu nessa linha (memória de cálculo): M manual em Produtos, R representação, L lista de industriais, P padrão
      const mot = cat !== 'Equipamento' ? '' : regras.manual[compacto_(mod)] ? 'M' : (rep ? 'R' : (lin === 'Industrial' ? 'L' : 'P'));
      return [
        r[1] instanceof Date ? fmtDate_(r[1]) : String(r[1]).slice(0, 10),
        String(r[4]), String(r[5]), String(r[6]), String(r[7]), String(r[8]), String(r[9]), String(r[10]),
        Number(r[11]) || 0, Number(r[13]) || 0, String(r[14]).trim(), String(r[15]), String(r[16]), String(r[17]),
        lin, String(r[20] || 'NF'), cat, mod, String(r[23] || ''), mot, String(r[0]),
        r[18] instanceof Date ? fmtDT_(r[18]) : String(r[18] || '')
      ];
    });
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
  const permitidas = [SH.GES, SH.VEN, SH.AUT, SH.PROD, SH.UNI];
  if (permitidas.indexOf(nome) < 0) throw new Error('Tabela não permitida: ' + nome);
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (nome === SH.AUT) {
      linhas.forEach((r, i) => { if (!r.ID) r.ID = 'A' + Utilities.getUuid().slice(0, 6).toUpperCase(); });
    }
    if (nome === SH.PROD) {
      // linha alterada à mão passa a valer acima da regra automática
      const antes = {}; readTable_(SH.PROD).forEach(p => { antes[String(p.Modelo).toUpperCase()] = p; });
      linhas.forEach(p => {
        const a = antes[String(p.Modelo).toUpperCase()];
        if ((!a && p.Linha) || (a && String(a.Linha) !== String(p.Linha))) p.Observacao = OBS_LINHA_MANUAL_;
      });
    }
    const chave = { Produtos: 'Modelo', Unidades: 'Codigo_Estoque' }[nome] || 'Nome';
    writeTable_(nome, linhas.filter(r => String(r[chave] || '').trim()));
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

/** Substitui as metas por filial e trimestre de um ano (as duas linhas). */
function salvarMetasFilial(ano, linhas) {
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const agora = fmtDT_(new Date());
    const outras = readTable_(SH.MF).filter(r => Number(r.Ano) !== Number(ano));
    const novas = linhas.filter(r => String(r.Regional || '').trim()).map(r => {
      const t = [1, 2, 3, 4].map(q => Math.round((Number(r['T' + q]) || 0) * 100) / 100);
      return { Ano: Number(ano), Linha: r.Linha, Regional: String(r.Regional).trim().toUpperCase(), Unidades: String(r.Unidades || '').trim(),
        T1: t[0], T2: t[1], T3: t[2], T4: t[3], Total: t.reduce((a, b) => a + b, 0), Atualizado_Em: agora };
    });
    writeTable_(SH.MF, outras.concat(novas).sort((a, b) => a.Ano - b.Ano || String(a.Linha).localeCompare(b.Linha)));
    const sh = sheet_(SH.MF);
    if (sh.getLastRow() > 1) sh.getRange(2, 5, sh.getLastRow() - 1, 5).setNumberFormat('R$ #,##0.00');
  } finally { lock.releaseLock(); }
  return readTable_(SH.MF);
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

// ---------------------------------------------------------------- Estoque, produtos e unidades

/** Última posição de estoque + histórico resumido (total por data). */
function lerEstoque_() { return memo_('estoque', lerEstoquePlanilha_); }
function lerEstoquePlanilha_() {
  const sh = sheet_(SH.EST);
  const n = sh.getLastRow() - 1;
  if (n < 1) return { posicao: '', linhas: [], historico: [] };
  const v = sh.getRange(2, 1, n, HDR.Estoque.length).getValues().filter(r => r[0] !== '' && r[0] !== null);
  const iso = d => d instanceof Date ? fmtDate_(d) : String(d).slice(0, 10);
  const hist = {};
  v.forEach(r => { const d = iso(r[0]); hist[d] = (hist[d] || 0) + (Number(r[8]) || 0); });
  const datas = Object.keys(hist).sort();
  const ultima = datas[datas.length - 1];
  return {
    posicao: ultima,
    // [0 empresa, 1 cidade, 2 local, 3 codigo, 4 descricao, 5 modelo, 6 saldo]
    linhas: v.filter(r => iso(r[0]) === ultima).map(r => [String(r[1]), String(r[2]), String(r[3]), String(r[5]), String(r[6]), String(r[7] || modelo_(r[6])), Number(r[8]) || 0]),
    historico: datas.map(d => ({ data: d, unidades: hist[d] }))
  };
}

// ---------------------------------------------------------------- Linha (transacional × industrial) por modelo

const compacto_ = s => norm_(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const OBS_LINHA_MANUAL_ = 'Linha definida manualmente';

/** Regras de linha: modelos industriais da Configuração + linha definida à mão no cadastro de produtos. */
function regrasLinha_(prods) {
  if (!prods) return memo_('regras', () => regrasLinha_(readTable_(SH.PROD)));
  const lista = String(cfg_('MODELOS_INDUSTRIAIS') || '').split(/[;,\n]/).map(compacto_).filter(String);
  const manual = {};
  (prods || readTable_(SH.PROD)).forEach(p => {
    if (String(p.Observacao || '') !== 'Criado automaticamente' && /^(industrial|transacional)$/i.test(String(p.Linha || '')))
      manual[compacto_(p.Modelo)] = /^ind/i.test(p.Linha) ? 'Industrial' : 'Transacional';
  });
  return { lista: lista, manual: manual };
}

/** Item da lista casa com o modelo (exato) ou, se não for um código de modelo, com a descrição (ex.: MONNALISA). */
function ehModeloIndustrial_(regras, modelo, desc) {
  const m = compacto_(modelo), d = compacto_(desc);
  return regras.lista.some(e => e === m || (!/^[A-Z]{1,2}\d{3,5}[A-Z]{0,2}$/.test(e) && e.length >= 5 && d.indexOf(e) >= 0));
}

/** Linha final de uma máquina: cadastro manual > lista de modelos industriais > transacional. */
function linhaItem_(regras, modelo, desc, linhaOrig, respeitaOrig) {
  const man = regras.manual[compacto_(modelo)];
  if (man) return man;
  // relatório de representação: as máquinas vêm marcadas como industriais no próprio arquivo
  if (respeitaOrig && linhaOrig === 'Industrial') return 'Industrial';
  // a linha industrial é definida pela lista de modelos (Configurações) — o tipo de registro do Salesforce não decide mais
  return ehModeloIndustrial_(regras, modelo, desc) ? 'Industrial' : 'Transacional';
}

/** Cadastra modelos novos (vendas de equipamento + estoque) na aba Produtos. */
function sincronizarProdutos_() {
  const prods = readTable_(SH.PROD);
  const regras = regrasLinha_(prods);
  const tem = {}; prods.forEach(p => { tem[String(p.Modelo).toUpperCase()] = 1; });
  const info = {};
  lerVendas_().forEach(r => {
    if (r[16] !== 'Equipamento' || !r[17]) return;
    const k = r[17].toUpperCase();
    const o = info[k] = info[k] || { desc: {}, ind: 0, rev: 0 };
    o.desc[r[5]] = (o.desc[r[5]] || 0) + 1;
    if (r[14] === 'Industrial') o.ind++; else o.rev++;
  });
  lerEstoque_().linhas.forEach(r => {
    const k = String(r[5]).toUpperCase(); if (!k) return;
    const o = info[k] = info[k] || { desc: {}, ind: 0, rev: 0 };
    o.desc[r[4]] = (o.desc[r[4]] || 0) + 1;
  });
  let novos = 0, mudou = false;
  // linha dos produtos criados automaticamente acompanha onde o modelo mais vende (representação = industrial)
  prods.forEach(p => {
    const o = info[String(p.Modelo).toUpperCase()];
    if (!o || p.Observacao !== 'Criado automaticamente') return;
    const lin = linhaItem_(regras, p.Modelo, p.Descricao, o.ind && o.ind >= o.rev ? 'Industrial' : 'Transacional');
    if (p.Linha !== lin) { p.Linha = lin; mudou = true; }
  });
  Object.keys(info).forEach(k => {
    if (tem[k]) return;
    const d = Object.keys(info[k].desc).sort((a, b) => info[k].desc[b] - info[k].desc[a])[0] || k;
    prods.push({ Modelo: k, Descricao: d, Linha: linhaItem_(regras, k, d, info[k].ind && info[k].ind >= info[k].rev ? 'Industrial' : 'Transacional'), Categoria: 'Equipamento',
      Custo_Unitario: '', Lead_Time_Dias: '', Estoque_Minimo: '', Ativo: true, Observacao: 'Criado automaticamente' });
    novos++;
  });
  if (novos || mudou) writeTable_(SH.PROD, prods.sort((a, b) => String(a.Modelo).localeCompare(String(b.Modelo))));
  return novos;
}

/** Relaciona o código de filial do estoque com a unidade de venda do Salesforce. */
function sincronizarUnidades_() {
  const unis = readTable_(SH.UNI);
  const tem = {}; unis.forEach(u => { tem[String(u.Codigo_Estoque)] = 1; });
  const vendasUni = {}; lerVendas_().forEach(r => { if (r[3]) vendasUni[r[3]] = 1; });
  const porDigito = {}; Object.keys(vendasUni).forEach(u => { const m = u.match(/(\d{2,4})\s*$/); if (m) porDigito[m[1]] = u; });
  const cidades = {}; lerEstoque_().linhas.forEach(r => { cidades[r[0]] = r[1]; });
  Object.keys(UNIDADES_PADRAO_).forEach(c => { if (!(c in cidades)) cidades[c] = ''; });
  let novos = 0;
  Object.keys(cidades).forEach(c => {
    if (tem[c]) return;
    unis.push({ Codigo_Estoque: c, Cidade: cidades[c], Unidade_Venda: porDigito[c] || UNIDADES_PADRAO_[c] || '', Observacao: '' });
    novos++;
  });
  unis.forEach(u => { if (!u.Cidade && cidades[String(u.Codigo_Estoque)]) u.Cidade = cidades[String(u.Codigo_Estoque)]; });
  if (novos || unis.length) writeTable_(SH.UNI, unis.sort((a, b) => Number(a.Codigo_Estoque) - Number(b.Codigo_Estoque)));
  return novos;
}
