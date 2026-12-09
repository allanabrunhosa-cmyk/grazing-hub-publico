# Financeiro

## Recompor item de fatura paga, NFS-e recorrente e linhas de saldo — 08/12/2026

- `recomporItem` (`src/lib/financeiro/faturas/servico.ts`; ação `recomporItemFaturaAction`; MCP
  `faturas_recompor_item`) troca a composição de um item já vinculado, inclusive em fatura
  CONCILIADA: mantém parte das despesas atuais, solta as demais (voltam a pendentes, sem
  baixa) e inclui despesas pendentes. A soma tem de fechar com o valor do item; total,
  pagamento, movimentação bancária e linha do extrato não mudam, e as liquidações são
  refeitas por `liquidar`. Exige motivo, `financeiro.faturas/editar`,
  `financeiro.movimentacoes/editar`, `financeiro.baixas/editar` quando há pagamento e caixa
  aberto na data do pagamento. Grava `HistoricoCartao` `ITEM_RECOMPOSTO`.
- Só despesa sem origem (sem NF-e, NFS-e, estoque, entrada avulsa, recorrência ou custo de
  entrega) pode ter o valor alterado na recomposição; cada ajuste grava `AtividadeUsuario`.
- As despesas incluídas passam pela mesma validação do vínculo comum
  (`prepararDespesasParaVinculo`): parcela de NF-e inteira e correção de cartão/forma de
  pagamento na parcela da nota.
- `lancarNfse` (`src/lib/nfse/servico.ts`): nota de parcela única, fora do cartão, vincula a
  despesa recorrente pendente do mesmo mês de vencimento e mesmo valor quando há exatamente
  uma candidata sem nota (fornecedor igual ou vazio). Caso contrário cria a despesa, como antes.
- Linhas de saldo do extrato (`ehSaldoDoDia`, agora também "SALDO TOTAL DISPON…") não entram
  na importação; as antigas ficam no banco como evidência, ocultas na tela e em
  `extrato_consultar` enquanto não conciliadas. `HistoricoConciliacao` impede apagar a linha.

## Correção do pagamento ao vincular fatura — 16/11/2026

A seleção manual permite despesas de outro cartão. O vínculo com correção exige
edição de Movimentações e motivo, preserva valores/vencimentos e audita cartão,
conta e forma de pagamento anteriores. Para NF-e, a seleção continua sendo a
parcela inteira; o servidor trava a nota e todos os componentes ativos antes de
conferir versões, corrigir a duplicata e atualizar seus títulos na mesma transação.
Cartões divergentes entre componentes não ocultam o lançamento inteiro. Boleto
ou Pix cadastrados incorretamente também são corrigidos com confirmação explícita.
Liquidações revertidas e componentes cancelados não bloqueiam vínculos novos;
pagamentos/vínculos ativos e alterações concorrentes continuam protegidos.
Contrato: [correção de pagamentos e notas aceitas](../features/correcao-notas-aceitas/SPEC.md).

`correspondenciasFaturaAction` é consulta e não invalida o layout financeiro.
Invalidar a página nessa leitura entrega novos dados RSC, reinicia a consulta e
mantém a seleção desabilitada. Escritas confirmadas continuam revalidando o layout.
Regressão: `testes/financeiro/faturas/consulta-action.test.ts`.

Em Movimentações, `CampoBusca` filtra os grupos já calculados por texto ou valor em
centavos, com formatos brasileiros ou decimais. Um item encontrado mantém o grupo
e o valor líquido da parcela completos. A busca não recalcula cartões, saldos ou
totais do período. O helper é `src/lib/financeiro/busca-movimentacoes.ts`.
Salvar alterações no editor usa `Button entrada`; a criação conserva a intenção
de receita ou despesa. Campos visíveis do editor têm rótulos associados.

## Data da compra em Pedidos — 20/10/2026

Pedidos novos usam a Data da compra na competência dos títulos HUB. O dia vem da
loja e pode ser alterado no orçamento manual. Confirmação, captura, pagamento e
repasse conservam seus fatos e datas próprios. Prazo por venda parte da compra;
prazo por pagamento exige o fato inicial comprovado. Dias úteis seguem calendário
bancário nacional, com feriados, calculado localmente e versionado no snapshot.
Datas explícitas permanecem prioritárias. Pedidos anteriores sem Data da compra
conservam a regra anterior; não há backfill ou regravação de recebimentos.
O modo EXTERNO conserva seu controle financeiro externo.
[Contrato, limites e evidências](../features/pedidos/CADASTRO-COMPRA-20261020.md).

## Fechamento do mês do fluxo de caixa — 24/11/2026

`FechamentoCaixa` (migration aditiva `20261124120000_fechamento_caixa`) guarda um registro
por fechamento; o bloqueio vale até o último dia do maior mês vigente, ou seja, o mês
fechado e todos os anteriores. `src/lib/financeiro/fechamento-caixa.ts` concentra a regra:
`exigirCaixaAberto` recusa movimento **realizado** com data no período (baixa e estorno em
`baixarLancamento.ts`, pagamento e desconciliação de fatura em `faturas/servico.ts`,
correção de recebimento em `vendas/pedidos.ts`) e compartilha trava consultiva com o
fechamento. Pendências não são bloqueadas: no período fechado elas já são pagamento não
realizado e podem ser pagas com data atual. Somente administrador fecha (mês já encerrado e
posterior ao último fechamento) e reabre (apenas o último mês, com motivo de 5 a 500
caracteres); a checagem é refeita no servidor e ambos geram AtividadeUsuario crítica.
A tela mostra a situação e o histórico em `fluxo-de-caixa/fechamento-controle.tsx`; as
ações chegam por props a partir de `page.tsx` (`actions.ts`). O cabeçalho de datas da
tabela fica fixo: a rolagem vertical é interna ao contêiner, limitado pela altura da viewport.
Regressão: `fechamento-caixa-interface.test.tsx` e `fechamento-caixa-banco.test.ts`
(`FECHAMENTO_BANCO_TESTE`); prévia `testes/visual/fluxo-mensal.html?fechado`.

## Chave "Pedidos geram receita" — 08/12/2026

Enquanto a receita é lançada manualmente em Movimentações, o Administrador pode desligar
a geração de receita por pedidos em Configurações › Dados da empresa (cartão Receita dos
pedidos). A chave fica em `ConfiguracaoLoja.pedidosLiberacao` (`gerarReceita`,
`versaoGerarReceita`), sem migration; ausente significa ligada. Leitura e troca estão em
`src/lib/vendas/pedidos-receita.ts`; política pura em `pedidos-receita-dominio.ts`.

- Desligada, `confirmarPedido` (interface e MCP `pedidos_confirmar`) não cria título, não
  aplica crédito do cliente nem exige categoria de receita do canal; `projetarFinanceiro` e
  `gerarTitulosIfood` não projetam títulos do iFood. Como não existe `LancamentoFinanceiro`,
  DRE, Fluxo de Caixa, Movimentações, conciliação e consultas MCP não precisam de filtro.
- O pedido recebe `HistoricoFinanceiroPedido` do tipo `RECEITA_NAO_GERADA`. A marca é
  definitiva: religar vale só para confirmações seguintes, sem receita retroativa, para
  não duplicar o lançamento manual. Orçamento confirmado após religar gera receita.
- Recebimento, boleto, captura/repasse, crédito e devolução financeira dependem de título
  e ficam indisponíveis nesses pedidos; preparo, estoque, entrega, cancelamento e nota
  fiscal não mudam. Pedidos `EXTERNO` continuam com seu contrato próprio.
- Ao desligar, o Administrador pode escolher cancelar as receitas **pendentes** de pedidos
  já confirmados. Baixadas nunca mudam; pendentes com cartão capturado ou boleto emitido
  são preservadas e informadas. Cada pedido recebe `RECEITA_CANCELADA_CONFIGURACAO`.
- A troca exige perfil de sistema Administrador no servidor (além de `configuracoes.loja`
  editar na action), versão otimista, chave idempotente e auditoria em
  `HistoricoCadastroVenda` (entidade `PEDIDOS_RECEITA`, com os títulos cancelados).
- Testes: `testes/vendas/pedidos-receita-integracao.test.ts` (`PEDIDOS_BANCO_TESTE`),
  `pedidos-receita-interface.test.tsx` e `testes/ifood/receita-desligada.test.ts`.

## Títulos e taxas de Pedidos em Movimentações — 24/11/2026

Esta seção substitui as regras anteriores deste guia sobre baixa de títulos de Pedido.
Receita pendente de Pedido tem o botão Realizar em Movimentações: `baixarLancamentoAction`
chama `registrarRecebimentoPedido` pelo valor integral, com os mesmos efeitos e travas do
recebimento feito no Pedido (que continua disponível, inclusive para recebimento parcial).
Formas com confirmação externa (cartão, boleto) seguem recusadas pelo próprio domínio.
A taxa do Pix e a taxa de repasse de cartão **nascem pendentes**, com vencimento no dia
do recebimento/repasse, e são despesas comuns (`ehTaxaDePedido` em
`src/lib/financeiro/titulo-pedido.ts`): baixa, estorno e conciliação manuais. O caixa mostra
o bruto até a baixa da taxa. Quando a baixa parte de Movimentações, a categoria da taxa
repete a última usada em taxas de pedidos ou, na falta, a categoria ativa de Despesas
financeiras que cite "taxa"; sem categoria, o recebimento deve ser feito no Pedido.
`corrigirRecebimentoPedido` cancela a taxa pendente ou baixada do recebimento corrigido.
Cancelamentos de pedido (HUB e iFood) cancelam somente receitas pendentes, nunca taxas.
Estorno da receita baixada, edição e exclusão de títulos de Pedido continuam no Pedido.
Regressão: `baixa-action.test.ts`, `movimentacoes-view.test.tsx`,
`conciliacao/interface.test.tsx` e `testes/vendas/pedidos-financeiro-integracao.test.ts`.

## Fluxo de caixa: realizado, provisão e pagamento não realizado — 24/11/2026

O saldo do Fluxo de Caixa conta somente o realizado (baixado, na data do pagamento).
Pendente com vencimento hoje ou futuro é **provisão**: entra em células, totais e no
saldo a partir do vencimento e leva `*` na movimentação e em todo saldo que a inclui
(`temProvisao`, `saldoComProvisao`, `saldoFinalComProvisao`). Depois que a data passa
sem baixa, o pendente vira **pagamento não realizado**: continua visível (riscado na
célula e no detalhe, em `naoRealizado`), mas sai de totais, resultado e saldo, inclusive
da base anterior ao período. A regra vale para receitas e despesas e está em
`situacaoNoFluxoCaixa` (`src/lib/financeiro/fluxoCaixa.ts`); "hoje" é o dia de Brasília
e pode ser informado a `calcularPlanilhaFluxoCaixa`/`montarExportacaoFluxo`. Tela,
visão mensal, PDF/XLSX e a consulta MCP `financeiro_fluxo_caixa` usam o mesmo cálculo.
DRE, extrato e Movimentações não mudam. Testes com datas fixas declaram o dia com
`testes/financeiro/relogio-fluxo.ts`. Regressão: `testes/financeiro/fluxo-caixa-provisoes.test.ts`,
`fluxo-caixa-mensal-interface.test.tsx` e `exportacao-relatorios.test.ts`.

## Fluxo de caixa mensal

`/financeiro/fluxo-de-caixa` oferece as visualizações Diário e Mensal. A diária
conserva o período escolhido. A mensal ajusta os limites para meses completos e
mostra uma coluna por mês/ano, sem repetir a coluna Total. O modo diário conserva
o Total do período. A tabela usa largura conforme o conteúdo e fica centralizada,
com rolagem interna quando necessário. O mês atual e os futuros podem incluir projeções;
isso não representa fechamento contábil nem baixa dos títulos pendentes.

`src/lib/financeiro/fluxoCaixaMensal.ts` consolida a planilha diária existente.
Cada chave representa o último dia do mês. Receitas e despesas são somadas em
centavos. O saldo usa o valor acumulado no último dia, sem somar saldos diários.
Categorias, hierarquia, IDs, pendências, saldos iniciais e exclusões de crédito
do cliente conservam os contratos de `fluxoCaixa.ts`.

O detalhe da célula mostra os lançamentos do mês e mantém a operação na origem
para Pedidos e Faturas. PDF/XLSX seguem a visualização escolhida; os detalhes da
exportação preservam as datas reais de pagamento/vencimento.

Logo abaixo do saldo, o Resultado do Mês/Dia mostra receitas menos despesas do
próprio período, calculado em centavos por `calcularResultadoFluxoCaixa`.
Saldos iniciais não entram nesse resultado. A informação usa texto menor,
sinal positivo verde, negativo vermelho e zero neutro. A coluna Total diária
mostra o resultado geral. PDF/XLSX incluem a mesma linha numérica após o saldo.

Regressão: `testes/financeiro/fluxo-caixa-mensal.test.ts`,
`fluxo-caixa-mensal-interface.test.tsx`, `exportacao-relatorios.test.ts` e
`fluxo-hierarquia.test.tsx`. Prévia fictícia: `testes/visual/fluxo-mensal.html`.

Mapa conferido em 23/09/2026, base 2fac409. Despesas/receitas, extrato, DRE, fluxo, contas e faturas sem duplicação financeira.

## Rotas e componentes

Base: `src/app/(protegido)/financeiro`. Nomes relativos abaixo pertencem a essa base.

- /financeiro → page.tsx/dre-view.tsx
- /financeiro/movimentacoes → movimentacoes/page.tsx, movimentacoes-view.tsx, conciliacao-view.tsx, conciliacao-actions.ts
- /financeiro/fluxo-de-caixa → fluxo-de-caixa/page.tsx e fluxo-caixa-view.tsx
- /financeiro/bancario → contas-bancarias-view.tsx, cartoes-view.tsx e actions.ts na subpasta
- /financeiro/plano-de-contas → plano-contas-view.tsx/actions.ts na subpasta
- /financeiro/cartoes → importar.tsx, fatura-view.tsx/actions.ts; detalhe em cartoes/faturas/[id]
- /financeiro/cartoes/regras → regras; /financeiro/manifesto-nfs → ver Fiscal

## Serviços

- Pedidos novos (`versaoFinanceiro=1`): categoria de receita do canal de venda do pedido, sem escolha na confirmação (05/10/2026);
  competência na confirmação comercial. `competencia-pedidos.ts` projeta os próprios
  títulos e ajusta reduções na competência original; caixa mantém as datas reais.
  Versão zero/EXTERNO conserva história. Esta política foi aprovada pelo usuário na
  missão de fechamento; não estabelece categorias de despesas ou retenções.
- Movimentações, conciliação e caixa preservam `pedidoVendaId` e oferecem Abrir
  pedido para receber, revisar ou corrigir o registro na origem. Receita pendente
  de pedido não é candidata a baixa pela conciliação (taxas pendentes são); títulos já recebidos e taxas
  continuam conciliáveis pelo líquido, sem nova receita/baixa. Canal identifica somente a origem e os relatórios. Mudar o canal ou seu cadastro conserva categoria, competência, valores, pagamentos e vínculos dos títulos.
- `extrato.ts` exclui títulos quitados com crédito da carteira antes de calcular
  entradas/saldo e de agrupar candidatos à conciliação. O título permanece na
  competência e no histórico do pedido, sem representar dinheiro novo. A mesma
  exclusão existe na DRE por caixa e no Fluxo de Caixa.
- `vendas/entregas-custos.ts` vincula/rateia despesa existente à entrega. Não cria
  lançamento nem baixa. `financeiro/custos-entrega.ts` compartilha trava entre o
  vínculo e edição/cancelamento da despesa; primeiro desvincular no Pedido com motivo.
  Pagamento e conciliação continuam disponíveis; a competência/categoria são as da
  despesa original. Custos desconhecidos continuam nulos, sem despesa presumida.

- src/lib/financeiro/extrato.ts: montarLinhasExtrato/calcularExtrato
- src/lib/financeiro/periodos.ts, saldos-iniciais.ts, agrupar-movimentacoes.ts: datas, base por conta e grupos por vínculo
- src/lib/financeiro/calcularDre.ts, fluxoCaixa.ts: relatórios
- src/lib/financeiro/baixarLancamento.ts, exclusaoLancamento.ts: baixa e cancelamento
- src/lib/financeiro/conciliacao: arquivo, identidade, sugestões e serviço
- src/lib/financeiro/faturas: importadores, serviço, consultas, acesso, regras, projeções e relatórios

## Banco de dados

LancamentoFinanceiro → CategoriaFinanceira/conta/fornecedor; MovimentacaoBancaria; ImportacaoExtrato → TransacaoExtrato → VinculoExtrato; CartaoCredito → FaturaCartao → itens/pagamentos → LiquidacaoCartao.

## Regras importantes

- Importação de extrato não altera saldo nem cria despesa. Conciliação exige confirmação e fechamento exato do valor líquido.
- Pagamento de fatura não cria outra despesa. DRE caixa usa liquidações, sem somar novamente o total bancário; competência conserva valores dos itens.
- PDF Inter/Itaú usa final principal único e senha temporária; virtuais agrupados. Total impresso/informado/soma precisam concordar. Datas inferidas são explícitas; sem IA/OCR ou classificação silenciosa.
- Agrupar por ID de nota/duplicata, não nome; busca não transforma total em subtotal. Cancelados não entram no extrato.
- Saldo inicial é início do dia por conta, inclui histórico de inativas, não entra no DRE. Realizados usam pagamento; pendentes, vencimento.
- Conciliação comum não suporta pagamento parcial; faturas suportam liquidação parcial. Desfazer vínculo comum preserva baixa; fatura tem reversão própria.
- Rotas legadas contas/lancamentos redirecionam, mas formulário/mutações ainda são reutilizados de lancamentos/lancamento-dialog.tsx e actions.ts.

## Integrações e cuidados

Mudanças em baixa/custo/parcelas também afetam NF-e, NFS-e e entrada avulsa. Escritas críticas releem permissão/versão sob trava. Não importar/conciliar dados reais para teste.

## Exportação da DRE e do Fluxo de Caixa

O botão `Exportar` de ambas as telas oferece PDF e XLSX. O relatório captura o
resultado já exibido e os filtros aplicados no instante da escolha do formato,
incluindo limites abertos e o modo Caixa/Competência da DRE. Não consulta nem grava
dados adicionais: as páginas continuam exigindo `financeiro.dre`/`financeiro.fluxo`
no servidor antes de fornecer os dados ao cliente.

`src/lib/financeiro/exportacao-relatorios.ts` monta todas as categorias, inclusive
as recolhidas e sem atividade no Fluxo, usando `montarArvoreFluxoCaixa`. Os detalhes
do Fluxo são selecionados pelos IDs das células, conservando projeções e exclusões
da fonte. Histórico usado somente no saldo não vira lançamento do período.

As ações dos relatórios são compostas dentro de `FiltroPeriodo`: `acoes` posiciona
Competência/Caixa após Limpar datas; `acoesDireita` ancora Exportar à direita da
mesma linha de controles. O texto de ajuda/validação fica abaixo dessa linha.
Quando a largura exige quebra, manter Limpar datas e o regime no mesmo grupo;
em telas pequenas, Exportar ocupa a linha seguinte, ainda à direita.
Reutilizar `GrupoAcoes` e a altura compacta dos filtros; não alinhar botões pela
base de um bloco que contém mensagens de apoio.

`exportacao-xlsx.ts` mantém valores numéricos, agrupamentos reabríveis e uma aba
de lançamentos do Fluxo. `exportacao-pdf.ts` mostra todos os níveis, separa os dias
em blocos de até seis colunas e inclui os lançamentos em páginas próprias. Os
totais são os calculados na tela; não somar subtotais dos diferentes níveis. `*`
identifica células e saldos com provisão. As bibliotecas são carregadas somente ao exportar.

Regressão: `testes/financeiro/exportacao-relatorios.test.ts` (inclusive leitura dos
arquivos reais) e `exportacao-interface.test.tsx`; prévia sintética em
`testes/visual/exportacao-financeiro.html`. Composição visual **Em revisão**.

## Testes relevantes

Filtro de Movimentações: testes/financeiro/movimentacoes-view.test.tsx, extrato.test.ts e periodos.test.ts. Consulta/agrupamento: agrupar-movimentacoes.test.ts e faturas/relatorios.test.ts. Conciliação: testes/financeiro/conciliacao. Faturas: testes/financeiro/faturas. Baixa: baixa-action.test.ts, baixa-nota.test.ts e consumidores.
Validar proporcionalmente pelos [níveis A/B/C](../contexto/testes.md).

## Referências

[Guia de faturas](../financeiro/cartoes/README.md), [Fiscal](fiscal.md), [Estoque](estoque.md).

## Fronteira para Pedidos — conferência em 24/09/2026, base 465b1cd

- [Pedidos/Receita](../features/pedidos/EXECUCAO.md): o primeiro incremento de M2 adicionou origem `pedidoVendaId` e chave única de efeito em `LancamentoFinanceiro`, sem livro paralelo. O schema operacional ainda não recebeu a migration.
- `lancamentos/actions.ts::criarLancamentoAction` repete o valor e avança competência por recorrência; não divide o total de uma venda. Baixa é integral por título.
- `conciliacao/servico.ts::conciliarExtrato` aceita receita e despesa de taxa na mesma transação, exigindo soma líquida exata; testes em `testes/financeiro/conciliacao/integracao.test.ts`.
- `src/app/(protegido)/notas-fiscais/actions.ts` já pode lançar compra para estoque no grupo CMV. CMV de consumo futuro não deve gerar despesa adicional sobre a mesma compra sem política de reconhecimento explícita.
- `estornarBaixaLancamento` apaga movimento e reabre pendência: correção técnica não representa devolução real de dinheiro, que precisa preservar entrada e saída.
- `calcularDre.ts` inclui lançamentos não cancelados por `dataCompetencia` na visão de competência, mesmo pendentes; a visão de caixa considera os baixados pela `dataPagamento`. `fluxoCaixa.ts` usa pagamento dos realizados e vencimento dos pendentes. Por isso a criação do título já afeta a DRE de competência. O primeiro incremento exige competência e categoria de receita bruta explícitas; isso não aprova a política contábil para vendas reais.
- Títulos de Pedidos são gerados em `src/lib/vendas/pedidos.ts`; baixa direta/ parcial usa `baixarLancamento` na mesma transação. `lancamentos/actions.ts`, `baixarLancamento.ts` e `plano-de-contas/actions.ts` impedem mutação genérica dos títulos vinculados. `conciliacao/servico.ts` só vincula um recebimento de Pedido já baixado, sem nova baixa; um pendente deve ser recebido no Pedido primeiro. A baixa parcial desdobra o saldo, mantendo a raiz e o valor original para rastreamento.
- Incrementos seguintes de M2, registrados em [EXECUCAO](../features/pedidos/EXECUCAO.md), acrescentam controle de captura de cartão, repasses brutos/taxas/líquidos, emissão/pagamento de boleto, devolução evidenciada e crédito do comprador. Reutilizam `LancamentoFinanceiro`, baixa e `MovimentacaoBancaria`; não acionam cobrança ou devolução externa. Em Pedidos novos, somente Pix, boleto, crédito on-line em 1–4x e débito on-line em 1x são selecionáveis. Cadastros históricos do Financeiro permanecem.
- Título quitado com crédito do cliente fica na DRE por competência uma vez e é excluído da DRE de caixa e do fluxo de caixa; concessão e aplicação do crédito não geram movimento bancário. Repasse de cartão baixa o bruto e registra a taxa separada, de modo que a entrada líquida seja rastreável sem receita adicional. Devolução concluída preserva a entrada original e cria saída; solicitação pendente não é saída realizada. Datas e categorias usadas em teste são sintéticas: competência e classificação para uso real ainda exigem aprovação.
- Pix com taxa (17/11/2026): a forma ativa aparece no Pedido e é aceita na confirmação. `registrarRecebimentoPedido` baixa o título pelo valor bruto e, na mesma transação, cria e baixa uma despesa `taxa-recebimento:<título>:<operação>` na conta do recebimento, com competência na data recebida e categoria de Despesas financeiras escolhida no ato. O valor vem de `pedidos-taxa-recebimento.ts`, compartilhado com a tela: percentual da fotografia do título sobre o valor recebido, arredondado ao centavo, mais a taxa fixa uma vez por recebimento (inclusive parcial). Recebimento menor ou igual à taxa é recusado. `corrigirRecebimentoPedido` cancela a despesa e remove sua saída; taxa já conciliada bloqueia a correção. Pix sem taxa e demais formas não mudam. A restrição `LancamentoFinanceiro_pedido_campos_check` passou a aceitar esse efeito pela migration aditiva `20261117120000_pedidos_taxa_recebimento_pix`. A ferramenta MCP `pedidos_registrar_recebimento` aceita `categoriaTaxaId` opcional. Testes: `testes/vendas/pedidos-taxa-recebimento.test.ts`, `pedido-recebimento-pix-interface.test.tsx`, `pedidos-dados-editor.test.ts` e `pedidos-financeiro-integracao.test.ts` (`PEDIDOS_BANCO_TESTE`, schema isolado pelo helper `testes/login/migrations-hub-isoladas.ts`).


Pedidos em modo EXTERNO não geram efeitos financeiros. M2/HUB permanece preservado, com ativação real sujeita às pendências registradas em EXECUCAO. A candidata integra os contratos de Faturas vigentes na main.

## Linhas do plano no fluxo de caixa

O detalhe de uma célula em `fluxo-caixa-view.tsx` usa a largura de detalhes
`sm:max-w-xl`. Cabeçalho e rodapé ficam fora da lista rolável, limitada pela altura
da viewport. As linhas reorganizam valores/ações abaixo da descrição no celular;
`min-w-0` e `overflow-wrap:anywhere` permitem quebrar chaves de nota ou referências
sem espaços, preservando o texto completo. Não ampliar pela largura do texto nem
truncar a descrição para esconder overflow. Prévia sintética de casos extensos:
`testes/visual/fluxo-popup.html`; interações em `testes/financeiro/fluxo-hierarquia.test.tsx`.

`fluxo-de-caixa/page.tsx` fornece o plano não excluído (ativo ou inativo) separado
das opções ativas para editar lançamentos. `fluxoCaixa.ts` inicializa as linhas
sem atividade com zero, classifica receita pelo `GRUPOS_RECEITA` e soma somente
lançamentos reais/projeções existentes. Categorias históricas excluídas continuam
visíveis quando têm atividade no período; não se criam lançamentos para preencher
células. Grupos, categorias e subcategorias começam recolhidos e podem ser expandidos separadamente até a subdivisão. A árvore usa `paiId`, sem agrupar por nomes. `montarArvoreFluxoCaixa` agrega valores diretos e descendentes apenas para apresentação; totais do caixa continuam calculados sobre as linhas originais. O clique em uma célula de pai mostra os lançamentos de todo o ramo. Regressão:
`testes/financeiro/plano-fluxo-caixa.test.ts` e `testes/financeiro/fluxo-hierarquia.test.tsx`.

Todos os filtros de intervalo abrem do dia 1 do mês atual até hoje, no calendário de Brasília. `periodoMesAteHoje` e `aplicarPeriodoPadrao` em `src/lib/financeiro/periodos.ts` são a referência compartilhada por DRE, Fluxo, Movimentações/Conciliação, Faturas, Manifestos NF-e/NFS-e, Movimentações/Perdas de estoque, Gestão de validades e lista/gestão de Pedidos. Nas páginas com parâmetros de URL, o padrão se aplica somente quando ambas as datas estão ausentes; limites parciais ou vazios explícitos são preservados, inclusive na paginação. Limpar datas permite consultar o histórico completo. Calendário de entregas, posição de estoque e formulários de lançamento usam datas de referência, não intervalos, e conservam sua semântica. Regressão: `testes/financeiro/periodos.test.ts` e testes das interfaces consumidoras.


## Edição de datas e histórico extenso — 05/10/2026

`FiltroPeriodo` mantém a digitação em rascunho e aplica as datas ao sair do campo ou
pressionar Enter. Mês/dia/ano incompleto no input nativo não remove o limite aplicado;
limpeza intencional e Limpar datas continuam disponíveis. O contrato compartilhado
de interação está em `docs/design-system/padroes.md`.

`extrato.ts::calcularExtrato` conserva todos os dias até 366 dias de intervalo. Acima
disso, lista datas com movimentações, saldos iniciais e ambos os limites, mantendo
cada operação, centavos, saldo anterior e final. A interface explica o resumo;
não há truncamento da consulta ou dos totais. Isso evita enumerar centenas de milhares
de dias vazios quando há uma data histórica ou edição de ano muito antigo.
Regressões: `controles.test.tsx`, `movimentacoes-view.test.tsx`, `extrato.test.ts`
e consumidores de `FiltroPeriodo`; teclado e roda do mouse conferidos em prévia
isolada com dados fictícios. Não operar dados reais para reproduzir esse defeito.

## Compensação de itens de faturas

`faturas/compensacao.ts` valida cobrança/crédito na mesma data, com líquido zero.
`servico.ts` registra relação recíproca e auditoria sem criar lançamentos para o par;
finalização, pendências e resumo reconhecem somente relações íntegras. Ajustes e
vínculo permanecem bloqueados até desfazer a compensação. Não altera registros reais
por migração. [Contrato do módulo](../financeiro/cartoes/COMPENSACAO.md).

## Cancelamento integral de compras

O Financeiro identifica despesas originadas de NF-e, EntradaAvulsaCompra ou movimento legado e exige a prévia da compra inteira: todas as parcelas, itens, quantidades, locais e datas originais. `src/lib/financeiro/cancelamento-compra.ts` cancela títulos pendentes e estorna entradas numa transação, com autorização relida, hash da prévia e auditoria. Pagamentos, cartões, extrato e custos ativos de Pedidos bloqueiam o cancelamento até a correção dos vínculos. Contrato e limites em [Cancelamento de compra](../features/cancelamento-compra/SPEC.md).

## Datas de lançamentos manuais

`src/lib/financeiro/data-lancamento.ts` valida calendário e intervalo 2000–2200,
compartilhado com Cartões/Faturas, baixa de títulos/notas, saldo inicial e conciliação bancária.
Pagamentos de NF-e/NFS-e reutilizam dataCalendarioValida com o mesmo limite. Cadastro/edição em `lancamentos/actions.ts` validam
competência, vencimento, pagamento inicial e **todas** as parcelas antes de escrever;
parcelas inválidas não são descartadas. Competências geradas também respeitam o intervalo.
O diálogo aplica min/max aos campos nativos e não gera parcelas de uma data incompleta.
Essa regra não restringe os filtros de consulta nem reescreve documentos fiscais históricos.
Novas datas operacionais e de extratos importados anteriores a 2000 são recusadas.
Cancelamento avulso conserva o título CANCELADO e grava autor, datas, valor e escopo
em HistoricoAcesso dentro da mesma transação. Regressões: datas-lancamento-action.test.ts
e exclusao-lancamento.test.ts em `testes/financeiro`.

Validação inicial da correção de datas (06/10/2026, limite ampliado para 2000 posteriormente):
domínio financeiro 391 testes aprovados, 112 opt-ins ignorados; opt-in DATAS_LANCAMENTO_BANCO_TESTE executado separadamente
com 3 testes PostgreSQL local aprovados (schema exclusivo, rollback de auditoria).
Consumidor visual isolado em testes/visual/datas-lancamento.html; lint, lint:design,
typecheck e build aprovados. Sem migration ou alteração do saldo inicial.

Validação final do limite 2000: 527 testes financeiros/NFS-e aprovados (112 opt-ins
ignorados na bateria), mais 22 testes de cartão/integrações aprovados separadamente.
Executados DATAS_LANCAMENTO_BANCO_TESTE e NOTAS_PAGAMENTOS_BANCO_TESTE em bancos
locais isolados. Rejeição de 1999 comprovada no navegador da prévia, limite inclusivo
01/01/2000, lint/design/types/build aprovados.

### Sugestões bancárias e contadores — 07/10/2026
As sugestões de conciliacao/sugestoes.ts aceitam pendências a até sete dias civis do
extrato, com valor exato e contraparte compatível. Pagamentos realizados conservam
data exata; ambiguidades continuam manuais. A tela amplia a faixa das candidatas em
sete dias e mostra a sugerida mesmo fora do período bancário.
faturas/consultas.ts conta situações pela busca/cartão/competência/período antes
da paginação e sem a própria situação. Itens ignorados contam somente no geral e
em Ignorados. Movimentações contam linhas agrupadas, não os itens de uma mesma nota.
Contrato e cobertura: [Conciliação e contadores](../features/conciliacao-contadores/SPEC.md).

## Busca por valor dos lançamentos

`src/lib/busca-valor.ts` centraliza a interpretação de quantias para as buscas financeiras.
Aceita reais inteiros, vírgula ou ponto decimal, milhares no formato brasileiro e `R$`.
Compara centavos exatos: `308` encontra 308,00, sem corresponder a 1.308,00. Sem sinal,
encontra entrada ou saída; `+` e `-` explícitos restringem o sinal. A busca textual permanece.

Consumidores: Movimentações e Conciliação, itens e lançamentos candidatos da fatura,
lista de faturas (total informado), manifestos NF-e/NFS-e (valor exibido) e despesas de
entrega. Faturas convertem seu DTO em centavos para reais antes da comparação; filtros
Prisma usam strings Decimal e são aplicados antes das contagens, paginação ou limite.
Grupos de NF-e são pesquisados após agrupados, conservando o total e os IDs da parcela.

Regressão: `testes/busca-valor.test.ts`, `testes/financeiro/faturas/busca.test.ts`, testes
dos consumidores de Conciliação/Faturas/manifestos e `testes/vendas/despesas-entrega-busca.test.ts`.