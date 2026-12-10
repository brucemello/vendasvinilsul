/**
 * Importação de três formatos, detectados automaticamente pelo cabeçalho:
 *  - NF       : relatório Salesforce "Vendeu/Ganhou" (Data emissão NF, Valor Total…)  → vendas transacionais faturadas
 *  - FUNIL    : relatório Salesforce "Funil de Vendas de Máquinas" (Tipo de registro, Fase, Preço de venda…)
 *               "Máquina Representação" → linha Industrial; "Máquina Revenda" → linha Transacional
 *               Só as fases ganhas viram venda; todas as fases (abertas, perdidas, adiadas) vão para a aba Pipeline (foto do funil).
 *  - FECHAMENTO: relatório "Máquinas com fechamento para este mês" (Data de fechamento, Proprietário, Preço total…)
 *               → aba Fechamento_Mes, base do alinhamento mensal com os vendedores
 *  - ESTOQUE  : planilha de saldos (Empresa, Unidade, Local, Código, Descrição, Saldo) → posição de estoque
 *
 * Regras de duplicidade:
 *  - Reimportar o mesmo arquivo não duplica (chave por linha).
 *  - Revenda do funil é ignorada quando a mesma oportunidade + modelo já veio do relatório de NFs.
 *  - Ao importar NFs, linhas do funil da mesma oportunidade + modelo são substituídas pelas NFs (fonte mais precisa).
 *  - Estoque: cada importação é uma posição (data); reimportar a mesma data substitui.
 */

// ---------------------------------------------------------------- utilidades

function parseNum_(v) {
  if (typeof v === 'number') return v;
  let s = String(v === null || v === undefined ? '' : v).replace(/R\$|\s| /g, '');
  if (!s) return NaN;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  return parseFloat(s);
}

/** Retorna 'yyyy-mm-dd' ou null. */
function parseDataISO_(v) {
  if (v instanceof Date && !isNaN(v)) {
    return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
  }
  const s = String(v === null || v === undefined ? '' : v).trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  return null;
}

/** Modelo normalizado a partir da descrição (F6470H, S60600L, G6070, V7000…), para casar vendas e estoque. */
function modelo_(desc) {
  const s = String(desc || '').toUpperCase().replace(/\(\*\)/g, ' ');
  const m = s.match(/(?:^|[\s\-\/])([A-Z]{1,2}\d{3,5}[A-Z]{0,2})(?=$|[\s\-\/,)(])/);
  if (m) return m[1];
  const ml = s.match(/MONNA\s*LISA.*?\b(ML)[\s\-]?(\d{4,5})/) || s.match(/\b(ML)[\s\-](\d{4,5})\b/);
  if (ml) return ml[1] + ml[2];
  return s.replace(/^IMPRESSORA\s+/, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

function categoria_(desc) {
  const s = String(desc || '');
  if (/^\s*(impressora|plotter|m[aá]quina|equipamento|cortadora|monna\s*lisa)/i.test(s)) return 'Equipamento';
  return 'Suprimento/Peça';
}

function mapearColunas_(headerRow, colmap) {
  const h = headerRow.map(norm_);
  const map = {}, usadas = {};
  colmap.forEach(([campo, regs]) => {
    for (const re of regs) {
      const i = h.findIndex((t, idx) => !usadas[idx] && re.test(t));
      if (i >= 0) { map[campo] = i; usadas[i] = 1; break; }
    }
  });
  return map;
}

function acharCabecalho_(values, teste) {
  for (let i = 0; i < Math.min(values.length, 40); i++) {
    if (teste(values[i].map(norm_))) return i;
  }
  return -1;
}

const ehRodape_ = nv => /^(subtotal|total|soma|contagem|med\.?)$/.test(nv) || /^informac|^copyright|^confidencial/.test(nv);

// ---------------------------------------------------------------- detecção

function detectarTipo_(values) {
  for (let i = 0; i < Math.min(values.length, 40); i++) {
    const t = values[i].map(norm_);
    if (t.some(c => /^saldo/.test(c)) && t.some(c => /^codigo|^cod\.?$/.test(c))) return 'ESTOQUE';
    // só células curtas contam como cabeçalho: o bloco "Filtrado por" do Salesforce traz frases como "Tipo de registro de oportunidade igual a…"
    const cab = t.filter(c => c.length <= 45);
    if (cab.some(c => /^data de fechamento/.test(c)) && cab.some(c => /^preco total/.test(c)) && cab.some(c => /propriet/.test(c))) return 'FECHAMENTO';
    if (cab.some(c => /tipo de registro/.test(c)) || (cab.some(c => /^fase/.test(c)) && cab.some(c => /preco de venda/.test(c)))) return 'FUNIL';
    if (t.some(c => /data emiss/.test(c)) && t.some(c => /valor total/.test(c))) return 'NF';
  }
  throw new Error('Formato não reconhecido. Esperado: relatório de NFs (Vendeu/Ganhou), Funil de Vendas de Máquinas, Máquinas com fechamento para este mês ou planilha de saldos de estoque.');
}

// ---------------------------------------------------------------- parsers

const COLMAP_NF_ = [
  ['vendedor', [/propriet.*oportunidade/, /^vendedor/, /propriet/]],
  ['unidade', [/unidade de venda/, /^unidade/]],
  ['uf', [/^estado/, /^uf$/]],
  ['produto', [/^produto: nome/, /^produto$/, /nome do produto/, /^produto/]],
  ['data', [/data emiss/, /^data nf/, /^data$/]],
  ['nf', [/numero da nf/, /^nf$/, /nota fiscal/, /^n.? ?nf/]],
  ['qtd', [/^quantidade/, /^qtd/]],
  ['codigo', [/codigo do produto/, /^codigo/, /^sku/]],
  ['vu', [/valor unit/]],
  ['vt', [/valor total/, /^valor$/]],
  ['cliente', [/razao social/, /^cliente/, /conta pessoal/]],
  ['cnpj', [/cnpj/]],
  ['gestor', [/superior imediato/, /^gestor/, /^superior/]],
  ['opp', [/nome da oportunidade/, /^oportunidade/]]
];

function parseNF_(values) {
  const hIdx = acharCabecalho_(values, t => t.some(c => /data emiss/.test(c)) && t.some(c => /valor total/.test(c)));
  if (hIdx < 0) throw new Error('Não encontrei o cabeçalho do relatório de NFs.');
  const map = mapearColunas_(values[hIdx], COLMAP_NF_);
  ['vendedor', 'data', 'vt'].forEach(c => { if (map[c] === undefined) throw new Error('Coluna obrigatória não encontrada: ' + c); });
  const get = (row, c) => map[c] === undefined ? '' : row[map[c]];
  const regs = []; let atual = '', ignoradas = 0;
  for (let i = hIdx + 1; i < values.length; i++) {
    const row = values[i];
    if (!row || !row.some(c => String(c === null || c === undefined ? '' : c).trim())) continue;
    const v0 = String(get(row, 'vendedor') || '').trim();
    if (ehRodape_(norm_(v0))) continue;
    if (v0) atual = v0;
    const data = parseDataISO_(get(row, 'data'));
    const vt = parseNum_(get(row, 'vt'));
    const nf = String(get(row, 'nf') || '').trim().replace(/\.0+$/, '');
    if (!data || isNaN(vt) || (map.nf !== undefined && !nf)) { if (get(row, 'produto') || get(row, 'cliente')) ignoradas++; continue; }
    const qtd = parseNum_(get(row, 'qtd')), vu = parseNum_(get(row, 'vu'));
    const produto = String(get(row, 'produto') || '').trim();
    regs.push({
      fonte: 'NF', linha: 'Transacional', data: data, vendedor: atual, gestor: String(get(row, 'gestor') || '').trim(),
      unidade: String(get(row, 'unidade') || '').trim(), uf: String(get(row, 'uf') || '').trim().toUpperCase(),
      produto: produto, codigo: String(get(row, 'codigo') || '').trim(), nf: nf,
      qtd: isNaN(qtd) ? 1 : qtd, vu: isNaN(vu) ? vt : vu, vt: vt,
      cliente: String(get(row, 'cliente') || '').replace(/\s+/g, ' ').trim(),
      cnpj: String(get(row, 'cnpj') || '').trim(), opp: String(get(row, 'opp') || '').trim(),
      categoria: categoria_(produto), modelo: modelo_(produto), fase: 'Faturado'
    });
  }
  return { tipo: 'NF', registros: regs, ignoradas: ignoradas };
}

const COLMAP_FUNIL_ = [
  ['tipo', [/tipo de registro/]],
  ['fase', [/^fase/]],
  ['opp', [/nome da oportunidade/]],
  ['unidade', [/unidade de venda/, /^unidade/]],
  ['produto', [/^nome$/, /^produto/, /nome do produto/]],
  ['marca', [/marca do produto/, /^marca$/, /marca/]],
  ['vendedor', [/propriet/, /^vendedor/]],
  ['valor', [/preco de venda/, /^valor/]],
  ['criado', [/data de criacao/]],
  ['fechamento', [/data de fechamento/]],
  ['regiao', [/^regiao/]],
  ['operacao', [/tipo operacao/]],
  ['faturamento', [/data de faturamento/]],
  ['qtd', [/^quantidade/]],
  ['duracao', [/^duracao/]],
  ['origem', [/origem/]]
];

/** Status da fase do Salesforce. */
function statusFase_(fase) {
  const f = norm_(fase);
  if (/ganh/.test(f)) return 'Ganha';
  if (/perdid/.test(f)) return 'Perdida';
  if (/adiad/.test(f)) return 'Adiada';
  return 'Aberta';
}

function parseFunil_(values) {
  const hIdx = acharCabecalho_(values, t => t.some(c => /tipo de registro|^fase/.test(c)) && t.some(c => /preco de venda|^valor/.test(c)));
  if (hIdx < 0) throw new Error('Não encontrei o cabeçalho do funil.');
  const map = mapearColunas_(values[hIdx], COLMAP_FUNIL_);
  ['opp', 'produto', 'valor'].forEach(c => { if (map[c] === undefined) throw new Error('Coluna obrigatória não encontrada no funil: ' + c); });
  const get = (row, c) => map[c] === undefined ? '' : row[map[c]];
  // gestor vem do cadastro (o funil não traz o superior)
  const cad = {}; readTable_(SH.VEN).forEach(v => { cad[norm_(v.Nome)] = v; });
  const hoje = fmtDate_(new Date());
  const regras = regrasLinha_();
  const regs = [], pipe = []; let tipo = '', fase = '', ignoradas = 0;
  for (let i = hIdx + 1; i < values.length; i++) {
    const row = values[i];
    if (!row || !row.some(c => String(c === null || c === undefined ? '' : c).trim())) continue;
    // linhas de subtotal do Salesforce: rótulo nas primeiras colunas e a contagem caindo na coluna da oportunidade
    if (row.slice(0, Math.min(map.opp, 4)).some(c => typeof c === 'string' && /^(soma|contagem|med\.?)$/.test(norm_(c)))) continue;
    const t = String(get(row, 'tipo') || '').trim(), f = String(get(row, 'fase') || '').trim();
    if (t && !ehRodape_(norm_(t))) tipo = t;
    if (f && !ehRodape_(norm_(f))) fase = f;
    const opp = String(get(row, 'opp') || '').trim();
    const valor = parseNum_(get(row, 'valor'));
    const produto = String(get(row, 'produto') || '').trim();
    if (!opp || !produto || isNaN(valor)) { if (opp || produto) ignoradas++; continue; }
    const fat = parseDataISO_(get(row, 'faturamento'));
    const fech = parseDataISO_(get(row, 'fechamento'));
    const criado = parseDataISO_(get(row, 'criado'));
    const data = fat || (fech && fech <= hoje ? fech : (criado || fech));
    if (!data) { ignoradas++; continue; }
    const vend = String(get(row, 'vendedor') || '').trim();
    const c = cad[norm_(vend)] || {};
    const qtd = parseNum_(get(row, 'qtd'));
    const st = statusFase_(fase);
    const modelo = modelo_(produto), cat = categoria_(produto);
    const linha = cat === 'Equipamento' ? linhaItem_(regras, modelo, produto, /represent/i.test(tipo) ? 'Industrial' : 'Transacional', /represent/i.test(tipo)) : (/represent/i.test(tipo) ? 'Industrial' : 'Transacional');
    const regiao = String(get(row, 'regiao') || '').trim();
    pipe.push([linha, tipo, fase, st, opp, String(get(row, 'unidade') || '').trim(), produto, modelo, String(get(row, 'marca') || '').trim().toUpperCase(),
      vend, c.Gestor || '', valor, isNaN(qtd) ? 1 : qtd, criado || '', fech || '', parseNum_(get(row, 'duracao')) || '', regiao,
      (regiao.match(/([A-Z]{2})\s*$/) || [])[1] || '', String(get(row, 'origem') || '').trim(), fat || '', cat]);
    if (st !== 'Ganha') continue; // só o que foi ganho é venda
    regs.push({ // na base fica a linha do tipo de registro (revenda/representação); a leitura aplica a regra por modelo
      fonte: 'Funil', linha: /represent/i.test(tipo) ? 'Industrial' : 'Transacional', data: data, vendedor: vend,
      gestor: c.Gestor || '', unidade: String(get(row, 'unidade') || '').trim(),
      uf: (String(get(row, 'regiao') || '').match(/([A-Z]{2})\s*$/) || [])[1] || '',
      produto: produto, codigo: '', nf: '', qtd: isNaN(qtd) ? 1 : qtd, vu: valor, vt: valor * (isNaN(qtd) ? 1 : qtd),
      cliente: opp.split(' : ')[0].trim(), cnpj: '', opp: opp,
      categoria: cat, modelo: modelo, fase: fase || 'Ganho'
    });
  }
  return { tipo: 'FUNIL', registros: regs, pipeline: pipe, ignoradas: ignoradas };
}

// ---------------------------------------------------------------- fechamento do mês

const COLMAP_FECH_ = [
  ['fechamento', [/^data de fechamento/]],
  ['vendedor', [/propriet/]],
  ['opp', [/nome da oportunidade/]],
  ['fase', [/^fase/]],
  ['produto', [/^nome$/, /^produto/]],
  ['atividade', [/ultima atividade/]],
  ['preco', [/^preco total/]],
  ['cidade', [/^cidade/]],
  ['uf', [/^estado/, /^uf$/]],
  ['criado', [/data de criacao/]],
  ['valorOpp', [/^valor$/, /^valor da oportunidade/]],
  ['tradein', [/^trade in$/]],
  ['marca', [/marca/]],
  ['unidade', [/unidade de venda/]]
];

/** Item que é a máquina em si (não acessório, tinta ou opcional da oportunidade). */
function ehMaquinaFech_(nome) {
  const s = String(nome || '');
  if (/\bpara\b|opcional|tinta|kit |cabe[cç]a|captador|dryer|reel|rolo|refil|filtro|garantia|instala[cç]/i.test(s)) return false;
  return categoria_(s) === 'Equipamento' || /impressora|plotter|cortadora|laser|m[aá]quina|printer|versaljet|classic|flat|roll to roll|uv led|dtf|dtg|sublima/i.test(s);
}

function parseFechamento_(values) {
  const hIdx = acharCabecalho_(values, t => t.some(c => /^data de fechamento/.test(c)) && t.some(c => /^preco total/.test(c)));
  if (hIdx < 0) throw new Error('Não encontrei o cabeçalho do relatório de fechamento do mês.');
  const map = mapearColunas_(values[hIdx], COLMAP_FECH_);
  ['opp', 'produto', 'preco'].forEach(c => { if (map[c] === undefined) throw new Error('Coluna obrigatória não encontrada no fechamento do mês: ' + c); });
  const get = (row, c) => map[c] === undefined ? '' : row[map[c]];
  const cad = {}; readTable_(SH.VEN).forEach(v => { cad[norm_(v.Nome)] = v; });
  // unidade de venda: pela foto do funil (mesma oportunidade) ou pelo cadastro do vendedor
  const uniOpp = unidadesPorOpp_();
  const regras = regrasLinha_();
  const regs = []; let fech = '', vend = '', opp = '', ignoradas = 0;
  for (let i = hIdx + 1; i < values.length; i++) {
    const row = values[i];
    if (!row || !row.some(c => String(c === null || c === undefined ? '' : c).trim())) continue;
    const f0 = String(get(row, 'fechamento') || '').trim();
    if (ehRodape_(norm_(f0)) || row.slice(0, 6).some(c => typeof c === 'string' && /^(soma|contagem|total|subtotal)$/.test(norm_(c)))) continue;
    if (f0) fech = parseDataISO_(get(row, 'fechamento')) || fech;
    const v0 = String(get(row, 'vendedor') || '').trim(); if (v0) vend = v0;
    const o0 = String(get(row, 'opp') || '').trim(); if (o0) opp = o0;
    const produto = String(get(row, 'produto') || '').trim();
    const preco = parseNum_(get(row, 'preco'));
    if (!opp || !produto || isNaN(preco)) { if (produto) ignoradas++; continue; }
    const c = cad[norm_(vend)] || {};
    const modelo = modelo_(produto), maq = ehMaquinaFech_(produto);
    regs.push({ opp: opp, vendedor: vend, gestor: c.Gestor || '', unidade: String(get(row, 'unidade') || '').trim() || uniOpp[norm_(opp)] || c.Unidade || '',
      fechamento: fech, fase: String(get(row, 'fase') || '').trim(), produto: produto, modelo: modelo, marca: String(get(row, 'marca') || '').trim(),
      categoria: maq ? 'Equipamento' : 'Suprimento/Peça', linha: maq ? linhaItem_(regras, modelo, produto, 'Transacional') : '',
      preco: preco, valorOpp: parseNum_(get(row, 'valorOpp')) || 0, cidade: String(get(row, 'cidade') || '').trim(),
      uf: String(get(row, 'uf') || '').trim().toUpperCase(), criado: parseDataISO_(get(row, 'criado')) || '',
      atividade: parseDataISO_(get(row, 'atividade')) || '', tradein: isTrue_(get(row, 'tradein')) ? 'S' : '' });
  }
  // o relatório cobre vários meses de fechamento: o painel usa sempre o último relatório importado, mês a mês
  const meses = [...new Set(regs.map(r => String(r.fechamento || '').slice(0, 7)).filter(String))].sort();
  const mesRef = meses[0] || fmtDate_(new Date()).slice(0, 7);
  return { tipo: 'FECHAMENTO', registros: regs, mesRef: mesRef, meses: meses, ignoradas: ignoradas };
}

function resumoFechamento_(p) {
  const opps = {}, vend = {};
  p.registros.forEach(r => { const o = opps[r.opp] = opps[r.opp] || { v: 0, maq: 0 }; o.v += r.preco; if (r.categoria === 'Equipamento') o.maq += r.preco; vend[r.vendedor] = 1; });
  const ks = Object.keys(opps);
  const ant = lerFechamento_().fotos.slice(-1)[0];
  const ms = p.meses || [p.mesRef];
  return { tipo: 'FECHAMENTO', lidas: p.registros.length, novas: p.registros.length, ignoradas: p.ignoradas, mesRef: ms.length > 1 ? ms[0] + ' a ' + ms[ms.length - 1] : ms[0], meses: ms,
    oportunidades: ks.length, vendedores: Object.keys(vend).length, valorTotal: ks.reduce((s, k) => s + opps[k].v, 0),
    valorMaquinas: ks.reduce((s, k) => s + opps[k].maq, 0), substitui: !!ant, fotoAnterior: ant ? ant.data : '' };
}

function resumoPipeline_(pipe) {
  if (!pipe || !pipe.length) return null;
  const o = { linhas: pipe.length, Aberta: 0, Ganha: 0, Perdida: 0, Adiada: 0, valorAberto: 0, opps: 0 };
  const opps = {};
  pipe.forEach(r => { o[r[3]] = (o[r[3]] || 0) + 1; if (r[3] === 'Aberta') o.valorAberto += Number(r[11]) || 0; opps[r[4]] = 1; });
  o.opps = Object.keys(opps).length;
  o.completo = pipe.some(r => r[3] !== 'Ganha');
  return o;
}

const COLMAP_EST_ = [
  ['empresa', [/^empresa/, /^filial/, /^cod.*filial/]],
  ['cidade', [/^unidade/, /^cidade/]],
  ['local', [/^local$/, /^deposito/, /^armazem/]],
  ['localizacao', [/^localizacao/, /^endereco/]],
  ['codigo', [/^codigo/, /^cod\.?$/, /^sku/]],
  ['descricao', [/^descricao/, /^produto/]],
  ['saldo', [/^saldo/, /^quantidade/, /^qtd/]]
];

function parseEstoque_(values) {
  const hIdx = acharCabecalho_(values, t => t.some(c => /^saldo/.test(c)) && t.some(c => /^codigo|^cod\.?$/.test(c)));
  const map = mapearColunas_(values[hIdx], COLMAP_EST_);
  ['codigo', 'saldo'].forEach(c => { if (map[c] === undefined) throw new Error('Coluna obrigatória não encontrada no estoque: ' + c); });
  const get = (row, c) => map[c] === undefined ? '' : row[map[c]];
  const regs = []; let ignoradas = 0;
  for (let i = hIdx + 1; i < values.length; i++) {
    const row = values[i];
    const cod = String(get(row, 'codigo') || '').trim();
    const saldo = parseNum_(get(row, 'saldo'));
    if (!cod || ehRodape_(norm_(cod))) continue;
    if (isNaN(saldo)) { ignoradas++; continue; }
    const desc = String(get(row, 'descricao') || '').trim();
    regs.push({ empresa: String(get(row, 'empresa') || '').trim().replace(/\.0+$/, ''), cidade: String(get(row, 'cidade') || '').trim(),
      local: String(get(row, 'local') || 'ESTOQUE').trim().toUpperCase(), localizacao: String(get(row, 'localizacao') || '').trim(),
      codigo: cod, descricao: desc, modelo: modelo_(desc || cod), saldo: saldo });
  }
  return { tipo: 'ESTOQUE', registros: regs, ignoradas: ignoradas };
}

function parseGrade_(values) {
  const tipo = detectarTipo_(values);
  if (tipo === 'ESTOQUE') return parseEstoque_(values);
  if (tipo === 'FUNIL') return parseFunil_(values);
  if (tipo === 'FECHAMENTO') return parseFechamento_(values);
  return parseNF_(values);
}

/** Compatibilidade com a versão 1. */
function parseSalesforceGrid_(values) { return parseNF_(values); }

// ---------------------------------------------------------------- chaves e dedupe

function chaveVenda_(r) {
  // funil: a oportunidade + o produto identificam a linha (data e valor podem mudar no Salesforce e são atualizados)
  if (r.fonte === 'Funil') return ['FUNIL', norm_(r.opp), norm_(r.produto)].join('|');
  return [r.nf, r.codigo, norm_(r.vendedor), r.data, Number(r.vt).toFixed(2)].join('|');
}
const chaveOppModelo_ = (opp, modelo) => norm_(opp) + '|' + String(modelo || '').toUpperCase();
const chaveOppProduto_ = (opp, produto) => norm_(opp) + '|' + norm_(produto);

/** Lê chaves, oportunidades das NFs e as linhas do funil já gravadas (para atualizar em vez de duplicar). */
function estadoBase_() {
  const sh = sheet_(SH.BASE);
  const n = sh.getLastRow() - 1;
  const chaves = {}, oppNF = {}, funil = {};
  if (n > 0) {
    sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues().forEach((r, i) => {
      chaves[r[0]] = 1;
      if (String(r[20] || 'NF') === 'NF' && r[16]) oppNF[chaveOppModelo_(r[16], r[22] || modelo_(r[8]))] = 1;
      if (String(r[20]) === 'Funil') { const k = chaveOppProduto_(r[16], r[8]); (funil[k] = funil[k] || []).push({ idx: i, row: r }); }
    });
  }
  return { chaves: chaves, oppNF: oppNF, funil: funil };
}

/** Campos do funil que, se mudarem no Salesforce, atualizam a linha já gravada. */
function mudouFunil_(row, r) {
  const iso = row[1] instanceof Date ? fmtDate_(row[1]) : String(row[1]).slice(0, 10);
  return iso !== r.data || Math.abs((Number(row[13]) || 0) - r.vt) > 0.005 || String(row[4]) !== r.vendedor ||
    String(row[23] || '') !== r.fase || String(row[19] || '') !== r.linha || String(row[6] || '') !== r.unidade || Number(row[11]) !== r.qtd;
}

/** Separa o que entra, o que atualiza, o que já existe e o que é duplicado entre NF e funil. */
function classificar_(p) {
  const est = estadoBase_();
  const vistos = {}, novas = [], jaNaBase = [], cobertasPorNF = [], atualizar = [];
  const oppNFArquivo = {};
  if (p.tipo === 'NF') p.registros.forEach(r => { if (r.opp) oppNFArquivo[chaveOppModelo_(r.opp, r.modelo)] = 1; });
  p.registros.forEach(r => {
    let k = chaveVenda_(r);
    if (p.tipo === 'FUNIL') {
      // mesma oportunidade com o mesmo produto em várias linhas: a 1ª casa com a 1ª gravada, a 2ª com a 2ª…
      let n = 1; while (vistos[k + '#' + n]) n++; k = k + '#' + n; vistos[k] = 1; r.chave = k;
      const exist = (est.funil[chaveOppProduto_(r.opp, r.produto)] || [])[n - 1];
      if (exist) { if (mudouFunil_(exist.row, r)) atualizar.push({ idx: exist.idx, r: r, antes: exist.row }); else jaNaBase.push(r); return; }
    } else {
      if (vistos[k]) return;
      vistos[k] = 1; r.chave = k;
      if (est.chaves[k]) { jaNaBase.push(r); return; }
    }
    if (r.fonte === 'Funil' && r.linha === 'Transacional' && est.oppNF[chaveOppModelo_(r.opp, r.modelo)]) { cobertasPorNF.push(r); return; }
    novas.push(r);
  });
  return { novas: novas, jaNaBase: jaNaBase, cobertasPorNF: cobertasPorNF, atualizar: atualizar, oppNFArquivo: oppNFArquivo };
}

function resumoVendas_(p, c) {
  const datas = c.novas.map(r => r.data).sort();
  const porLinha = {};
  c.novas.forEach(r => { const k = r.linha; porLinha[k] = porLinha[k] || { qtd: 0, valor: 0, linhas: 0 }; porLinha[k].linhas++; porLinha[k].qtd += r.qtd; porLinha[k].valor += r.vt; });
  const deltaAtual = c.atualizar.reduce((s, a) => s + a.r.vt - (Number(a.antes[13]) || 0), 0);
  return {
    tipo: p.tipo, lidas: p.registros.length, novas: c.novas.length, duplicadas: c.jaNaBase.length, cobertasPorNF: c.cobertasPorNF.length,
    atualizadas: c.atualizar.length, deltaAtualizadas: deltaAtual,
    ignoradas: p.ignoradas, de: datas[0] || '', ate: datas[datas.length - 1] || '',
    valorNovo: c.novas.reduce((s, r) => s + r.vt, 0), porLinha: porLinha,
    suprimentos: c.novas.filter(r => r.categoria !== 'Equipamento').length,
    vendedores: Object.keys(c.novas.reduce((o, r) => { o[r.vendedor] = 1; return o; }, {})).length
  };
}

/** Linhas da última posição de estoque (com a data), para atualização parcial. */
function ultimaPosicaoEstoque_() {
  const sh = sheet_(SH.EST);
  const n = sh.getLastRow() - 1;
  if (n < 1) return { data: '', linhas: [] };
  const iso = d => d instanceof Date ? fmtDate_(d) : String(d).slice(0, 10);
  const v = sh.getRange(2, 1, n, HDR.Estoque.length).getValues().filter(r => r[0] !== '' && r[0] !== null);
  const ultima = v.map(r => iso(r[0])).sort().pop();
  return { data: ultima, linhas: v.filter(r => iso(r[0]) === ultima) };
}
const chaveItemEstoque_ = (empresa, local, codigo) => [String(empresa).replace(/\.0+$/, ''), String(local).toUpperCase(), String(codigo).toUpperCase()].join('|');

function resumoEstoque_(p, dataPosicao, modo) {
  const locais = {}, filiais = {}, modelos = {};
  p.registros.forEach(r => { locais[r.local] = (locais[r.local] || 0) + r.saldo; filiais[r.cidade || r.empresa] = 1; modelos[r.modelo] = 1; });
  const ult = ultimaPosicaoEstoque_();
  const existe = lerEstoque_().historico.some(h => h.data === dataPosicao);
  const filiaisUlt = {}; ult.linhas.forEach(r => { filiaisUlt[String(r[1])] = 1; });
  const nFil = Object.keys(filiais).length, nFilUlt = Object.keys(filiaisUlt).length;
  // arquivo bem menor que a última posição = provavelmente uma atualização pontual
  const sugestao = ult.linhas.length && (nFil < nFilUlt || p.registros.length < ult.linhas.length * 0.5) ? 'PARCIAL' : 'COMPLETA';
  const modoUsado = modo || sugestao;
  let unidadesFinal = p.registros.reduce((s, r) => s + r.saldo, 0), alterados = 0, incluidos = 0;
  if (modoUsado === 'PARCIAL' && ult.linhas.length) {
    const base = {}; ult.linhas.forEach(r => { base[chaveItemEstoque_(r[1], r[3], r[5])] = Number(r[8]) || 0; });
    p.registros.forEach(r => { const k = chaveItemEstoque_(r.empresa, r.local, r.codigo); if (k in base) { if (base[k] !== r.saldo) alterados++; } else incluidos++; base[k] = r.saldo; });
    unidadesFinal = Object.keys(base).reduce((s, k) => s + base[k], 0);
  }
  return { tipo: 'ESTOQUE', lidas: p.registros.length, unidades: p.registros.reduce((s, r) => s + r.saldo, 0), locais: locais,
    filiais: nFil, modelos: Object.keys(modelos).length, ignoradas: p.ignoradas,
    dataPosicao: dataPosicao, substitui: existe, novas: p.registros.length,
    modo: modoUsado, modoSugerido: sugestao, ultimaPosicao: ult.data, filiaisUltima: nFilUlt, itensUltima: ult.linhas.length,
    unidadesUltima: ult.linhas.reduce((s, r) => s + (Number(r[8]) || 0), 0), unidadesFinal: unidadesFinal, alterados: alterados, incluidos: incluidos };
}

// ---------------------------------------------------------------- API

/** Pré-visualiza sem gravar. opcoes.dataPosicao (yyyy-mm-dd) e opcoes.modoEstoque (COMPLETA|PARCIAL) para estoque. */
function previsualizarGrade(values, opcoes) {
  opcoes = opcoes || {};
  const p = parseGrade_(values);
  if (p.tipo === 'ESTOQUE') return resumoEstoque_(p, opcoes.dataPosicao || fmtDate_(new Date()), opcoes.modoEstoque);
  if (p.tipo === 'FECHAMENTO') return resumoFechamento_(p);
  const res = resumoVendas_(p, classificar_(p));
  if (p.pipeline) res.pipeline = resumoPipeline_(p.pipeline);
  return res;
}

/** Importa a grade vinda do navegador (CSV/XLSX). */
function importarGrade(values, origem, arquivo, opcoes) {
  return gravar_(parseGrade_(values), origem || 'Arquivo', arquivo || '', opcoes || {});
}

/** Importa direto de uma Google Sheet pelo link (usa a aba do gid do link, senão a primeira). */
function importarDeUrl(url, opcoes) {
  const planilha = SpreadsheetApp.openByUrl(url);
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1];
  let aba = planilha.getSheets()[0];
  if (gid) aba = planilha.getSheets().find(s => String(s.getSheetId()) === gid) || aba;
  const values = aba.getDataRange().getValues().map(r => r.map(c => c instanceof Date ? parseDataISO_(c) : c));
  return gravar_(parseGrade_(values), 'Google Sheets', planilha.getName() + ' › ' + aba.getName(), opcoes || {});
}

function gravar_(p, origem, arquivo, opcoes) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const id = 'IMP-' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd-HHmmss');
    const agora = new Date();
    let res;
    if (p.tipo === 'ESTOQUE') res = gravarEstoque_(p, id, opcoes.dataPosicao || fmtDate_(agora), opcoes.modoEstoque);
    else if (p.tipo === 'FECHAMENTO') res = gravarFechamento_(p, id, agora);
    else {
      res = gravarVendas_(p, id, agora);
      // funil completo (com fases abertas/perdidas): grava a foto do pipeline
      const rp = resumoPipeline_(p.pipeline);
      if (rp && rp.completo) { gravarPipeline_(p.pipeline, id, agora); res.pipeline = rp; }
    }
    res.importacaoId = id;
    const origemTxt = origem + ' • ' + p.tipo + (p.tipo === 'ESTOQUE' && res.modo === 'PARCIAL' ? ' (parcial)' : '') +
      (res.pipeline ? ' + pipeline (' + res.pipeline.linhas + ' linhas, ' + res.pipeline.opps + ' oport., valor = aberto)' : '') + (p.tipo === 'FECHAMENTO' ? ' ' + res.mesRef : '') +
      (res.atualizadas ? ' • ' + res.atualizadas + ' atualizada(s)' : '');
    // funil completo: o histórico mostra o que entrou no pipeline (linhas, período de criação → fechamento e valor aberto),
    // já que as ganhas não vêm mais no relatório (as vendas são o CMP)
    let lidasH = res.lidas, deH = res.de || res.dataPosicao || res.mesRef || '', ateH = res.ate || res.dataPosicao || res.mesRef || '';
    let valorH = p.tipo === 'ESTOQUE' ? res.unidadesFinal : p.tipo === 'FECHAMENTO' ? res.valorTotal : (res.valorNovo || 0);
    if (res.pipeline) {
      lidasH = p.pipeline.length;
      const datas = p.pipeline.map(r => r[13]).filter(String).sort(), fechs = p.pipeline.map(r => r[14]).filter(String).sort();
      if (!res.de) deH = datas[0] || ''; if (!res.ate) ateH = fechs[fechs.length - 1] || '';
      if (!res.valorNovo) valorH = res.pipeline.valorAberto;
    }
    appendRows_(SH.IMP, [[id, agora, origemTxt, arquivo, lidasH, res.novas, res.duplicadas || 0, res.ignoradas || 0,
      deH, ateH, valorH, Session.getActiveUser().getEmail()]]);
    if ((p.tipo === 'NF' || p.tipo === 'FUNIL') && (res.novas || res.atualizadas)) res.equipe = sincronizarEquipe();
    // vendedores que só aparecem no funil / fechamento do mês também entram no cadastro (para receber o acordado)
    const extras = p.tipo === 'FECHAMENTO' ? p.registros.map(r => [r.vendedor, r.unidade]) : (res.pipeline ? p.pipeline.map(r => [r[9], r[5]]) : []);
    if (extras.length) res.vendedoresNovos = incluirVendedores_(extras);
    // cadastros automáticos só quando o lote pode trazer modelo ou filial nova
    if (p.tipo === 'ESTOQUE' || res.novas || res.atualizadas) res.produtosNovos = p.tipo === 'FECHAMENTO' ? 0 : sincronizarProdutos_();
    if (p.tipo === 'ESTOQUE') sincronizarUnidades_();
    return res;
  } finally { lock.releaseLock(); }
}

function gravarVendas_(p, id, agora) {
  const c = classificar_(p);
  const res = resumoVendas_(p, c);
  const sh = sheet_(SH.BASE);
  // 1) funil: atualiza no lugar as linhas que mudaram no Salesforce (data, valor, fase, vendedor…)
  if (c.atualizar.length) {
    const n = sh.getLastRow() - 1;
    const dados = sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues();
    c.atualizar.forEach(a => {
      const row = dados[a.idx], r = a.r;
      const [y, m, d] = r.data.split('-').map(Number);
      row[0] = r.chave; row[1] = new Date(y, m - 1, d); row[2] = y; row[3] = m; row[4] = r.vendedor;
      if (r.gestor) row[5] = r.gestor;
      row[6] = r.unidade || row[6]; row[7] = r.uf || row[7]; row[11] = r.qtd; row[12] = r.vu; row[13] = r.vt;
      row[19] = r.linha; row[23] = r.fase;
    });
    sh.getRange(2, 1, n, HDR.Base_Vendas.length).setValues(dados);
    inval_(SH.BASE);
  }
  // 2) NFs substituem linhas do funil da mesma oportunidade + modelo
  let substituidas = 0;
  if (p.tipo === 'NF' && Object.keys(c.oppNFArquivo).length) substituidas = removerLinhasBase_(r =>
    String(r[20]) === 'Funil' && String(r[19]) !== 'Industrial' && c.oppNFArquivo[chaveOppModelo_(r[16], r[22] || modelo_(r[8]))]);
  // 3) vendas novas
  const vendCad = {}; readTable_(SH.VEN).forEach(v => { vendCad[norm_(v.Nome)] = v; });
  const linhas = c.novas.map(r => {
    const cad = vendCad[norm_(r.vendedor)] || {};
    const [a, m, d] = r.data.split('-').map(Number);
    return [r.chave, new Date(a, m - 1, d), a, m, r.vendedor, r.gestor || cad.Gestor || '', r.unidade || cad.Unidade || '', r.uf,
      r.produto, r.codigo, r.nf, r.qtd, r.vu, r.vt, r.cliente, r.cnpj, r.opp, id, agora, r.linha, r.fonte, r.categoria, r.modelo, r.fase];
  });
  if (linhas.length) appendRows_(SH.BASE, linhas);
  if (linhas.length || c.atualizar.length) {
    sh.getRange(2, 2, sh.getLastRow() - 1, 1).setNumberFormat('dd/MM/yyyy');
    sh.getRange(2, 13, sh.getLastRow() - 1, 2).setNumberFormat('R$ #,##0.00');
  }
  res.substituidas = substituidas;
  return res;
}

/**
 * COMPLETA: o arquivo é o estoque inteiro na data (substitui a posição daquela data).
 * PARCIAL : o arquivo traz só alguns itens/filiais; parte da última posição e troca apenas os itens do arquivo
 *           (mesma filial + local + código). Saldo 0 no arquivo zera o item. Grava como posição da data escolhida.
 */
function gravarEstoque_(p, id, dataPosicao, modo) {
  const sh = sheet_(SH.EST);
  const res = resumoEstoque_(p, dataPosicao, modo);
  const [a, m, d] = dataPosicao.split('-').map(Number);
  const dt = new Date(a, m - 1, d);
  let linhas = p.registros.map(r => [dt, r.empresa, r.cidade, r.local, r.localizacao, r.codigo, r.descricao, r.modelo, r.saldo, id]);
  if (res.modo === 'PARCIAL') {
    const ult = ultimaPosicaoEstoque_();
    const doArquivo = {}; p.registros.forEach(r => { doArquivo[chaveItemEstoque_(r.empresa, r.local, r.codigo)] = 1; });
    const mantidas = ult.linhas.filter(r => !doArquivo[chaveItemEstoque_(r[1], r[3], r[5])]).map(r => [dt].concat(r.slice(1, 9)).concat([id])); // a posição nova inteira fica com o id deste lote: Desfazer volta à posição anterior
    linhas = mantidas.concat(linhas);
  }
  const n = sh.getLastRow() - 1;
  if (n > 0) {
    const iso = x => x instanceof Date ? fmtDate_(x) : String(x).slice(0, 10);
    const dados = sh.getRange(2, 1, n, HDR.Estoque.length).getValues();
    const manter = dados.filter(r => iso(r[0]) !== dataPosicao);
    if (manter.length !== dados.length) {
      inval_(SH.EST);
      sh.getRange(2, 1, n, HDR.Estoque.length).clearContent();
      if (manter.length) sh.getRange(2, 1, manter.length, HDR.Estoque.length).setValues(manter);
    }
  }
  appendRows_(SH.EST, linhas);
  sh.getRange(2, 1, sh.getLastRow() - 1, 1).setNumberFormat('dd/MM/yyyy');
  return res;
}

function removerLinhasBase_(filtro) {
  const sh = sheet_(SH.BASE);
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const dados = sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues();
  const manter = dados.filter(r => !filtro(r));
  const removidas = dados.length - manter.length;
  if (removidas) {
    inval_(SH.BASE);
    sh.getRange(2, 1, n, HDR.Base_Vendas.length).clearContent();
    if (manter.length) sh.getRange(2, 1, manter.length, HDR.Base_Vendas.length).setValues(manter);
  }
  return removidas;
}

/** Desfaz uma importação (remove as linhas daquele lote, de vendas ou de estoque). */
function removerImportacao(importacaoId) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { return removerImportacao_(importacaoId); } finally { lock.releaseLock(); }
}
/** desfaz vários lotes de uma vez */
function removerImportacoes(ids) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { let n = 0; (ids || []).forEach(id => { n += removerImportacao_(id); }); return n; } finally { lock.releaseLock(); }
}
function removerImportacao_(importacaoId) {
  {
    let removidas = removerLinhasBase_(r => r[17] === importacaoId);
    const sh = sheet_(SH.EST);
    const n = sh.getLastRow() - 1;
    if (n > 0) {
      const dados = sh.getRange(2, 1, n, HDR.Estoque.length).getValues();
      const manter = dados.filter(r => r[9] !== importacaoId);
      if (manter.length !== dados.length) {
        inval_(SH.EST);
        removidas += dados.length - manter.length;
        sh.getRange(2, 1, n, HDR.Estoque.length).clearContent();
        if (manter.length) sh.getRange(2, 1, manter.length, HDR.Estoque.length).setValues(manter);
      }
    }
    removidas += removerPorId_(SH.PIPE, importacaoId) + removerPorId_(SH.FECH, importacaoId);
    writeTable_(SH.IMP, readTable_(SH.IMP).map(r => {
      if (r.Importacao_ID === importacaoId && !/^\[DESFEITA\]/.test(r.Arquivo)) r.Arquivo = '[DESFEITA] ' + r.Arquivo;
      return r;
    }));
    return removidas;
  }
}

/** Exclui registros específicos da base (auditoria pelo rastreio do painel). Grava no log de importações. */
function removerVendas(chaves, motivo) {
  chaves = (chaves || []).map(String).filter(String);
  if (!chaves.length) return 0;
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const set = {}; chaves.forEach(c => set[c] = 1);
    const n = removerLinhasBase_(r => set[String(r[0])]);
    if (n) appendRows_(SH.IMP, [['DEL-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss'), fmtDT_(new Date()),
      'Exclusão manual (rastreio)', '[EXCLUSÃO] ' + String(motivo || '').slice(0, 200), n, 0, 0, 0, '', '', 0, Session.getActiveUser().getEmail()]]);
    return n;
  } finally { lock.releaseLock(); }
}
