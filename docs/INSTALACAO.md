# Painel de Gestão de Vendas — Epson | Vinisul

App Google Apps Script vinculado a uma planilha Google. Tudo fica na conta Google de quem instala: dados, cadastros, metas, chave do Gemini e envio de e-mails.

## Arquivos

| Arquivo no Apps Script | Tipo | O que faz |
|---|---|---|
| `Code.gs` | Script | Estrutura das abas, menu, web app, cadastros e metas |
| `Importacao.gs` | Script | Leitura do relatório Salesforce (CSV/XLSX/Google Sheet), limpeza e deduplicação |
| `Gemini.gs` | Script | Integração com a API do Gemini |
| `Automacoes.gs` | Script | Agendador e regras de disparo por e-mail |
| `Index.html` | HTML | O painel completo |
| `appsscript.json` | Manifesto | Fuso horário e permissões |

## Instalação (10 minutos)

1. **Crie a planilha do painel.** Recomendo uma planilha nova, por exemplo "Painel de Vendas Epson". De preferência ela deve ser criada **na conta da gestora**, porque os e-mails automáticos saem da conta dona do script.
2. Na planilha, abra **Extensões › Apps Script**.
3. Apague o conteúdo de `Código.gs` e crie os arquivos da tabela acima com os mesmos nomes (**+ › Script** para os `.gs`, **+ › HTML** para o `Index`). Cole o conteúdo de cada um.
4. Para editar o manifesto, vá em **Configurações do projeto (⚙)**, marque **"Mostrar arquivo de manifesto appsscript.json"** e cole o conteúdo do `appsscript.json`.
5. Salve. No editor, selecione a função **`setup`** e clique em **Executar**. Autorize as permissões: planilha, envio de e-mail, chamadas externas para o Gemini e gatilhos.
   - Esse passo cria as abas `Base_Vendas`, `Importacoes`, `Gestores`, `Vendedores`, `Metas`, `Automacoes`, `Log_Disparos`, `Historico_IA` e `Config`, além do gatilho horário.
6. Volte à planilha e recarregue a página. Vai aparecer o menu **📊 Painel de Vendas › Abrir painel**.

### Web app (painel em tela cheia, também no celular)

No Apps Script, vá em **Implantar › Nova implantação › Tipo: App da Web**.
- Executar como: **Usuário que acessa o app da Web**
- Quem pode acessar: **Qualquer pessoa com uma Conta do Google**

Assim o painel roda com a conta de quem abre e só mostra dados para quem tem acesso à planilha. Quem não tem acesso à planilha recebe erro ao abrir o link. Os e-mails automáticos continuam saindo da conta que executou o `setup` (dona do gatilho).

Copie a URL gerada e cole em **Configurações › Link do painel** no próprio painel. Assim os e-mails passam a ter o botão "Abrir o painel".

## Fontes de dados (versão 2)

O painel reconhece sozinho três tipos de arquivo pelo cabeçalho:

| Arquivo | O que vira |
|---|---|
| Relatório Salesforce **Vendeu/Ganhou** (NFs) | Vendas transacionais faturadas (fonte principal da linha transacional) |
| Relatório Salesforce **Funil de Vendas de Máquinas** | "Máquina Representação" vira linha **Industrial**; "Máquina Revenda" vira Transacional só quando a oportunidade + modelo ainda não veio pelas NFs (e é trocada pelas NFs quando elas chegarem) |
| **Planilha de saldos** de estoque | Uma posição de estoque por data (Empresa, Unidade, Local, Código, Descrição, Saldo). Reimportar a mesma data substitui |

Vendas e estoque são ligados pelo **modelo** (F6470, S60600L, G6070…), extraído da descrição, porque os códigos variam entre os sistemas. Os cadastros de **Produtos** (linha, custo, prazo de reposição, estoque mínimo) e **Unidades × estoque** (código da filial → unidade de venda) são preenchidos automaticamente e podem ser ajustados em *Cadastros*.

**Estoque & compras:** giro médio dos últimos N meses fechados, cobertura, status (ruptura, risco, OK, excesso, sem giro, esporádico, sob encomenda), demanda do horizonte ajustada à meta, sugestão de compra e transferências entre filiais. Industrial (representação) não entra na sugestão de compra.

## Ajuda dentro do painel

Botão **❓ Ajuda** no topo: tour geral (abre sozinho no primeiro acesso) e tutoriais com exemplo na tela — como importar, como criar metas e como saber o que comprar. Cada número e gráfico tem **ⓘ** com a explicação, e o **📖 Glossário** reúne os termos.

## Atualizações pontuais

- **Vendas:** reimporte o funil (completo ou só o mês). Linhas iguais são ignoradas; linhas cuja data, valor, fase ou vendedor mudaram no Salesforce são **atualizadas** (a oportunidade + produto identificam a linha).
- **Estoque:** modo **Estoque completo** substitui a posição; **Atualização pontual** parte da última posição e troca só os itens do arquivo (mesma filial + local + código). Saldo 0 zera o item. O painel sugere o modo quando o arquivo é bem menor que a última posição.

## Primeiro uso

1. **Importar:** em *Importar dados*, arraste o CSV/Excel exportado do Salesforce, ou cole o link da Google Sheet do relatório. O painel mostra uma pré-visualização (vendas novas, vendas já existentes e período) antes de gravar.
   - Todo mês, basta importar o relatório de novo. O painel **ignora as NFs que já existem** (a chave é NF + código do produto + vendedor + data + valor), então pode reimportar o relatório completo sem medo.
   - Se importou algo errado, use **Desfazer** no histórico para remover só aquele lote.
2. **Gestores & equipe:** os vendedores e gestores do relatório são cadastrados automaticamente. Complete os **e-mails** e marque quem está **inativo**.
3. **Configurações:** preencha o nome e o e-mail da gestora. Para o Gemini, crie uma chave em <https://aistudio.google.com> › *Get API key*, cole no painel e clique em **Testar conexão**. Se o modelo padrão não estiver disponível, use **Listar modelos disponíveis**.
4. **Metas & projeção:** gere a proposta de 2027 (base de 2026 completada com a projeção de dezembro + % de crescimento + sazonalidade histórica). Escolha o nível (Geral, Gestor, Vendedor ou Unidade), ajuste as células e salve. Dá para salvar mais de um nível; o painel usa o mais específico em cada filtro.
5. **Automações:** já vêm 6 regras prontas. Teste cada uma com **✉ Testar** (envia só para você, com um aviso de quem receberia de verdade) e depois ative.

## Automações disponíveis

| Tipo | O que faz | Parâmetro |
|---|---|---|
| Resumo do mês | Faturamento × meta, projeção, top 5, gestores e quem está sem vender (+ análise do Gemini, opcional) | — |
| Cobrança: sem venda | E-mail individual para cada vendedor sem venda há N dias (gestor em cópia) + consolidado para a gestora | N dias |
| Meta em risco | Cobra quem está abaixo de X% do ritmo esperado da meta no dia do disparo | X % |
| Fechamento mensal | Relatório do mês anterior por gestor, vendedor e produto (+ Gemini). Se o mês ainda não foi importado, avisa em vez de mandar números incompletos | — |
| Ranking para a equipe | Top N do mês para os vendedores (em cópia oculta) | N |
| Lembrete de importação | Avisa a gestora quando a última importação passou de N dias | N dias |

Destinatários possíveis: **Gestora**, **Gestores**, **Vendedores** e/ou e-mails avulsos. O gatilho roda de hora em hora e cada regra dispara no máximo uma vez por dia, na primeira execução depois do horário configurado.

## Privacidade

- O CPF do vendedor e o do superior **não são importados**.
- O Gemini recebe **apenas números agregados** (totais por mês, vendedor, gestor, produto, UF e top 10 clientes por razão social), nunca CNPJ. Dá para ver exatamente o que é enviado em *Análise com Gemini › Ver os dados enviados*.
- A chave do Gemini fica nas Propriedades do Script e nunca é gravada na planilha.

## Limites a conhecer

- Cotas do Gmail no Apps Script: cerca de 100 destinatários/dia em contas gratuitas e 1.500/dia no Google Workspace.
- O painel carrega toda a base no navegador. Funciona bem até algumas dezenas de milhares de NFs.
