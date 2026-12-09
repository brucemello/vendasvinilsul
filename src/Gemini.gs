/**
 * Integração com o Gemini (Google AI Studio / Gemini API).
 * A chave fica nas Propriedades do Script (nunca na planilha, nunca volta para o navegador).
 * Só dados agregados são enviados (sem CPF; CNPJ não é enviado).
 */

const GEMINI_SISTEMA_ =
  'Você é um analista comercial sênior que apoia a gestora de vendas da Vinisul, revenda de equipamentos Epson ' +
  '(impressoras SureColor de sublimação, DTF, UV, eco-solvente e plotters). ' +
  'Responda SEMPRE em português do Brasil, de forma objetiva e executiva. ' +
  'Use os números do contexto, formatados em R$ (ex.: R$ 1,2 mi; R$ 350 mil) e percentuais com 1 casa. ' +
  'Estruture com títulos curtos (##), listas e, quando útil, uma tabela markdown pequena. ' +
  'Aponte riscos, oportunidades e quem precisa ser cobrado, citando vendedores, gestores e unidades pelo nome. ' +
  'Termine com uma seção "## Ações recomendadas" com 3 a 6 ações, cada uma com responsável e prazo sugerido. ' +
  'Nunca invente números: se faltar dado, diga o que falta.';

function geminiGerar_(prompt, opcoes) {
  opcoes = opcoes || {};
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('A chave do Gemini não está configurada (Configurações › Integração Gemini).');
  const modelo = (cfg_('GEMINI_MODELO') || 'gemini-3.6-flash').replace(/^models\//, '');
  const body = {
    systemInstruction: { parts: [{ text: opcoes.sistema || GEMINI_SISTEMA_ }] },
    contents: opcoes.contents || [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: opcoes.temperatura === undefined ? 0.4 : opcoes.temperatura, maxOutputTokens: opcoes.maxTokens || 8192 }
  };
  // tenta o modelo configurado com novas tentativas; se seguir sobrecarregado (503/429/500), usa outro modelo disponível
  const chamar = mod => UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(mod) + ':generateContent', {
    method: 'post', contentType: 'application/json', headers: { 'x-goog-api-key': key },
    payload: JSON.stringify(body), muteHttpExceptions: true
  });
  const temporario = c => c === 503 || c === 429 || c === 500 || c === 504;
  let res = null, code = 0, txt = '', usado = modelo;
  const tentar = (mod, vezes) => {
    for (let i = 0; i < vezes; i++) {
      if (i) Utilities.sleep(1500 * i + Math.floor(Math.random() * 500));
      res = chamar(mod); code = res.getResponseCode(); txt = res.getContentText(); usado = mod;
      if (!temporario(code)) return;
    }
  };
  tentar(modelo, 3);
  if (temporario(code)) modelosReserva_(key, modelo).some(m => { tentar(m, 2); return !temporario(code); });
  if (code !== 200) {
    let msg = txt;
    try { msg = JSON.parse(txt).error.message; } catch (e) { }
    if (temporario(code)) throw new Error('O Gemini está sobrecarregado agora (erro ' + code + '), mesmo depois de tentar de novo e com outros modelos. Aguarde um minuto e pergunte de novo.');
    throw new Error('Gemini (' + code + '): ' + msg);
  }
  const json = JSON.parse(txt);
  const cand = (json.candidates || [])[0];
  if (!cand || !cand.content) throw new Error('O Gemini não retornou conteúdo (' + ((cand && cand.finishReason) || 'sem candidatos') + ').');
  return { texto: cand.content.parts.map(p => p.text || '').join(''), modelo: usado };
}

/** Chamado pelo painel: pergunta + contexto agregado (JSON montado no navegador com os filtros ativos). */
function perguntarGemini(pergunta, contextoJson) {
  const prompt = 'CONTEXTO (dados agregados do painel, com os filtros que a gestora aplicou):\n```json\n' +
    contextoJson + '\n```\n\nPEDIDO DA GESTORA:\n' + pergunta;
  const r = geminiGerar_(prompt);
  appendRows_(SH.IA, [[new Date(), Session.getActiveUser().getEmail(), String(pergunta).slice(0, 2000),
    r.texto.slice(0, 45000), r.modelo]]);
  return { resposta: r.texto, modelo: r.modelo };
}

/** Lista os modelos disponíveis para a chave (para escolher na tela de Configurações). */
function listarModelosGemini() {
  const key = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!key) throw new Error('Configure a chave primeiro.');
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200',
    { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Gemini (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  return (JSON.parse(res.getContentText()).models || [])
    .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => /^gemini/.test(n) && !/tts|image|embedding|live|robotics/.test(n));
}

function testarGemini() {
  return geminiGerar_('Responda apenas: "Conexão com o Gemini OK".', { sistema: 'Responda em português.', maxTokens: 50 }).texto;
}

const GEMINI_CHAT_ =
  'Você é o assistente de análise comercial do painel de vendas da Vinisul (revenda de equipamentos Epson e máquinas de representação). ' +
  'A gestora está numa página específica do painel e conversa com você sobre ela. Você recebe o conteúdo da tela (tabelas, indicadores, avisos) ' +
  'e, quando houver, os dados agregados com os filtros aplicados. ' +
  'Responda SEMPRE em português do Brasil, direto ao ponto, como numa conversa: comece pela resposta, depois os números que a sustentam. ' +
  'Use R$ abreviado (R$ 1,2 mi; R$ 350 mil) e percentuais com 1 casa. Use listas curtas e, se ajudar, uma tabela markdown pequena. ' +
  'Cite vendedores, unidades, modelos e clientes pelo nome. Sugira ações concretas quando fizer sentido, sem forçar. ' +
  'Se a pergunta for sobre como funciona um indicador da página, explique o cálculo com os números da tela. ' +
  'Nunca invente números: use só o que está no contexto; se faltar dado, diga qual e onde encontrá-lo no painel.';

/** Chat por página: histórico curto + contexto da tela. */
function chatPagina(pagina, pergunta, historicoJson, contextoJson) {
  const hist = JSON.parse(historicoJson || '[]');
  const contents = [{ role: 'user', parts: [{ text: 'CONTEXTO DA PÁGINA "' + pagina + '" (o que a gestora está vendo agora):\n```json\n' + contextoJson + '\n```' }] },
    { role: 'model', parts: [{ text: 'Entendi o contexto da página. Pode perguntar.' }] }];
  hist.forEach(m => contents.push({ role: m.r === 'u' ? 'user' : 'model', parts: [{ text: String(m.t || '') }] }));
  contents.push({ role: 'user', parts: [{ text: String(pergunta) }] });
  const r = geminiGerar_('', { sistema: GEMINI_CHAT_, contents: contents });
  appendRows_(SH.IA, [[new Date(), Session.getActiveUser().getEmail(), ('[' + pagina + '] ' + pergunta).slice(0, 2000), r.texto.slice(0, 45000), r.modelo]]);
  return { resposta: r.texto, modelo: r.modelo };
}

/** Outros modelos "flash" disponíveis para a chave, para quando o configurado estiver sobrecarregado (lista guardada por 6 h). */
function modelosReserva_(key, atual) {
  const cache = CacheService.getScriptCache();
  let lista = null;
  try { lista = JSON.parse(cache.get('gemini_modelos') || 'null'); } catch (e) { }
  if (!lista) {
    try {
      const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key }, muteHttpExceptions: true });
      lista = res.getResponseCode() === 200 ? (JSON.parse(res.getContentText()).models || [])
        .filter(m => (m.supportedGenerationMethods || []).indexOf('generateContent') >= 0)
        .map(m => m.name.replace(/^models\//, ''))
        .filter(n => /^gemini/.test(n) && /flash|pro/.test(n) && !/tts|image|embedding|live|robotics|preview|exp|thinking|audio/.test(n)) : [];
      cache.put('gemini_modelos', JSON.stringify(lista), 21600);
    } catch (e) { lista = []; }
  }
  // prefere flash (rápido), depois flash-lite, depois pro; versões mais novas primeiro
  const peso = n => (/flash-lite/.test(n) ? 1 : /flash/.test(n) ? 0 : 2);
  return lista.filter(n => n !== atual).sort((a, b) => peso(a) - peso(b) || (b > a ? 1 : -1)).slice(0, 3);
}
