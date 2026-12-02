# Painel de Gestão de Vendas — Epson | Vinisul

Apps Script do painel de vendas (dashboard, linhas transacional e industrial, estoque e compras, metas, projeção, Gemini e disparos automáticos).
O mesmo código é publicado em duas planilhas, cada uma com seus próprios dados e acessos:

| Alvo | Secrets |
|---|---|
| Planilha do Bruce | `SCRIPT_ID`, `DEPLOYMENT_ID` |
| Planilha da Taís | `SCRIPT_ID_TAIS` (só envia o código; ela usa a URL `/dev` em Implantar › Testar implantações) |

`CLASPRC_JSON` é a credencial do clasp (conteúdo de `~/.clasprc.json`). A conta dessa credencial precisa ser editora dos dois projetos de Apps Script.

## Deploy

Todo push na `main` que mexe em `src/` dispara `.github/workflows/deploy.yml`, que faz `clasp push` e atualiza a implantação do Web App nas duas planilhas. Também dá para rodar manualmente em **Actions › Deploy Apps Script › Run workflow**.

Se `DEPLOYMENT_ID` estiver vazio, o workflow só envia o código (o menu da planilha já usa a versão nova; só o link do Web App fica sem atualizar).

## Estrutura

```
src/
  Code.gs          estrutura das abas, menu, web app, cadastros e metas
  Importacao.gs    leitura do relatório Salesforce, limpeza e deduplicação
  Gemini.gs        integração com a API do Gemini
  Automacoes.gs    agendador e regras de disparo por e-mail
  Index.html       painel
  appsscript.json  manifesto
docs/INSTALACAO.md guia de uso e instalação manual
```

## Primeira vez em cada planilha

Depois do primeiro deploy, abra o Apps Script da planilha e execute `setup` uma vez (cria as abas, as automações padrão e o gatilho horário, e pede as autorizações). Gatilhos e a chave do Gemini são por planilha.
