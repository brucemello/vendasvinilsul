/**
 * Importação de relatórios de vendas (formato Salesforce "Vendeu/Ganhou" e planilhas limpas).
 * - Aceita grade (array de arrays) vinda de CSV/XLSX lido no navegador ou de uma Google Sheet.
 * - Remove subtotais, totais e rodapés; propaga o vendedor agrupado; converte R$ e datas.
 * - Deduplica por NF + código + vendedor + data + valor: importar o mesmo arquivo de novo não duplica.
 */

const COLMAP_ = [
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

function mapearColunas_(headerRow) {
  const h = headerRow.map(norm_);
  const map = {}, usadas = {};
  COLMAP_.forEach(([campo, regs]) => {
    for (const re of regs) {
      const i = h.findIndex((t, idx) => !usadas[idx] && re.test(t));
      if (i >= 0) { map[campo] = i; usadas[i] = 1; break; }
    }
  });
  return map;
}

/** Converte a grade bruta em registros limpos. */
function parseSalesforceGrid_(values) {
  let hIdx = -1;
  for (let i = 0; i < Math.min(values.length, 40); i++) {
    const t = values[i].map(norm_);
    if (t.some(c => /data emiss|^data$|^data nf/.test(c)) && t.some(c => /valor total|^valor$/.test(c))) { hIdx = i; break; }
  }
  if (hIdx < 0) throw new Error('Não encontrei o cabeçalho (precisa ter as colunas "Data emissão NF" e "Valor Total").');
  const map = mapearColunas_(values[hIdx]);
  ['vendedor', 'data', 'vt'].forEach(c => {
    if (map[c] === undefined) throw new Error('Coluna obrigatória não encontrada: ' + c);
  });

  const get = (row, c) => map[c] === undefined ? '' : row[map[c]];
  const regs = [];
  let atual = '', ignoradas = 0;
  for (let i = hIdx + 1; i < values.length; i++) {
    const row = values[i];
    if (!row || !row.some(c => String(c === null || c === undefined ? '' : c).trim())) continue;
    const v0 = String(get(row, 'vendedor') || '').trim();
    const nv = norm_(v0);
    if (/^(subtotal|total|soma|contagem)$/.test(nv) || /^informac|^copyright|^confidencial/.test(nv)) continue;
    if (v0) atual = v0;
    const data = parseDataISO_(get(row, 'data'));
    const vt = parseNum_(get(row, 'vt'));
    const nf = String(get(row, 'nf') || '').trim().replace(/\.0+$/, '');
    if (!data || isNaN(vt) || (map.nf !== undefined && !nf)) {
      // linhas de grupo/contagem não são "ignoradas" de verdade: só conta se parece uma venda
      if (get(row, 'produto') || get(row, 'cliente')) ignoradas++;
      continue;
    }
    const qtd = parseNum_(get(row, 'qtd'));
    const vu = parseNum_(get(row, 'vu'));
    regs.push({
      data: data, vendedor: atual, gestor: String(get(row, 'gestor') || '').trim(),
      unidade: String(get(row, 'unidade') || '').trim(), uf: String(get(row, 'uf') || '').trim().toUpperCase(),
      produto: String(get(row, 'produto') || '').trim(), codigo: String(get(row, 'codigo') || '').trim(),
      nf: nf, qtd: isNaN(qtd) ? 1 : qtd, vu: isNaN(vu) ? vt : vu, vt: vt,
      cliente: String(get(row, 'cliente') || '').replace(/\s+/g, ' ').trim(),
      cnpj: String(get(row, 'cnpj') || '').trim(), opp: String(get(row, 'opp') || '').trim()
    });
  }
  return { registros: regs, ignoradas: ignoradas, colunas: Object.keys(map) };
}

function chaveVenda_(r) {
  return [r.nf, r.codigo, norm_(r.vendedor), r.data, Number(r.vt).toFixed(2)].join('|');
}

/** Pré-visualiza sem gravar. */
function previsualizarGrade(values) {
  const p = parseSalesforceGrid_(values);
  const existentes = chavesExistentes_();
  const novas = p.registros.filter(r => !existentes[chaveVenda_(r)]);
  return resumoRegistros_(p, novas);
}

/** Importa a grade vinda do navegador (CSV/XLSX). */
function importarGrade(values, origem, arquivo) {
  const p = parseSalesforceGrid_(values);
  return gravarImportacao_(p, origem || 'Arquivo', arquivo || '');
}

/** Importa direto de uma Google Sheet pelo link (usa a aba do gid do link, senão a primeira). */
function importarDeUrl(url) {
  const planilha = SpreadsheetApp.openByUrl(url);
  const gid = (String(url).match(/[#&?]gid=(\d+)/) || [])[1];
  let aba = planilha.getSheets()[0];
  if (gid) aba = planilha.getSheets().find(s => String(s.getSheetId()) === gid) || aba;
  const values = aba.getDataRange().getValues().map(r => r.map(c => c instanceof Date ? parseDataISO_(c) : c));
  const p = parseSalesforceGrid_(values);
  return gravarImportacao_(p, 'Google Sheets', planilha.getName() + ' › ' + aba.getName());
}

function chavesExistentes_() {
  const sh = sheet_(SH.BASE);
  const n = sh.getLastRow() - 1;
  const o = {};
  if (n > 0) sh.getRange(2, 1, n, 1).getValues().forEach(r => { o[r[0]] = 1; });
  return o;
}

function resumoRegistros_(p, novas) {
  const datas = novas.map(r => r.data).sort();
  return {
    lidas: p.registros.length, novas: novas.length, duplicadas: p.registros.length - novas.length,
    ignoradas: p.ignoradas, de: datas[0] || '', ate: datas[datas.length - 1] || '',
    valorNovo: novas.reduce((s, r) => s + r.vt, 0),
    vendedores: Object.keys(novas.reduce((o, r) => { o[r.vendedor] = 1; return o; }, {})).length
  };
}

function gravarImportacao_(p, origem, arquivo) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const existentes = chavesExistentes_();
    const vendCad = {}; readTable_(SH.VEN).forEach(v => { vendCad[norm_(v.Nome)] = v; });
    const vistos = {};
    const novas = p.registros.filter(r => {
      const k = chaveVenda_(r);
      if (existentes[k] || vistos[k]) return false;
      vistos[k] = 1; return true;
    });
    const id = 'IMP-' + Utilities.formatDate(new Date(), tz_(), 'yyyyMMdd-HHmmss');
    const agora = new Date();
    const linhas = novas.map(r => {
      const cad = vendCad[norm_(r.vendedor)] || {};
      const [a, m, d] = r.data.split('-').map(Number);
      return [chaveVenda_(r), new Date(a, m - 1, d), a, m, r.vendedor, r.gestor || cad.Gestor || '',
        r.unidade || cad.Unidade || '', r.uf, r.produto, r.codigo, r.nf, r.qtd, r.vu, r.vt, r.cliente, r.cnpj, r.opp, id, agora, r.linha || 'Transacional'];
    });
    if (linhas.length) {
      appendRows_(SH.BASE, linhas);
      const sh = sheet_(SH.BASE);
      sh.getRange(2, 2, sh.getLastRow() - 1, 1).setNumberFormat('dd/MM/yyyy');
      sh.getRange(2, 13, sh.getLastRow() - 1, 2).setNumberFormat('R$ #,##0.00');
    }
    const res = resumoRegistros_(p, novas);
    res.importacaoId = id;
    appendRows_(SH.IMP, [[id, agora, origem, arquivo, res.lidas, res.novas, res.duplicadas, res.ignoradas,
      res.de, res.ate, res.valorNovo, Session.getActiveUser().getEmail()]]);
    if (novas.length) res.equipe = sincronizarEquipe();
    return res;
  } finally { lock.releaseLock(); }
}

/** Desfaz uma importação (remove as linhas daquele lote). */
function removerImportacao(importacaoId) {
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const sh = sheet_(SH.BASE);
    const n = sh.getLastRow() - 1;
    if (n < 1) return 0;
    const dados = sh.getRange(2, 1, n, HDR.Base_Vendas.length).getValues();
    const manter = dados.filter(r => r[17] !== importacaoId);
    const removidas = dados.length - manter.length;
    sh.getRange(2, 1, n, HDR.Base_Vendas.length).clearContent();
    if (manter.length) sh.getRange(2, 1, manter.length, HDR.Base_Vendas.length).setValues(manter);
    const imps = readTable_(SH.IMP).map(r => {
      if (r.Importacao_ID === importacaoId) r.Arquivo = '[DESFEITA] ' + r.Arquivo;
      return r;
    });
    writeTable_(SH.IMP, imps);
    return removidas;
  } finally { lock.releaseLock(); }
}
