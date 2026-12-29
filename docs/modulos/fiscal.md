# Fiscal

## Cliente de outra UF com IE e entrega em São Paulo — 28/12/2026

NF-e de venda a consumo final, com entrega em SP, para empresa com inscrição estadual de outra UF.
Para a SEFAZ-SP a entrega define a operação: é **interna**, CFOP 5.xxx, mesmo para contribuinte de fora
([RC 17268/2018](https://legislacao.fazenda.sp.gov.br/Paginas/RC17268_2018.aspx), itens 4, 5 e 8;
[RC 20809/2019](https://legislacao.fazenda.sp.gov.br/Paginas/RC20809_2019.aspx), item 6).

A SEFAZ recusou os dois formatos já tentados em produção:

| Destinatário na nota | Rejeição | Regra |
| --- | --- | --- |
| Endereço e IE de fora, indicador 1 | 521 | I08-70, MOC 7.0, Anexo I |
| Endereço da entrega em SP, sem IE, indicador 9 | 181 | 12E02-10, [NT 2026.007](https://dfe-portal.svrs.rs.gov.br/NFe/Documentos): busca o CNPJ junto com a UF |

A NT 2026.007 v1.12 (item 3.4) retira a UF dessa busca: até 11/01/2027 em teste e **18/01/2027 em
produção**. A partir daí a 181 deixa de impedir o endereço da entrega, que é o indicado no texto das RCs.

`entregaInternaSpContribuinteOutraUf` (`fiscal-saida/brasil-nfe-destinatario.ts`), usada por
`calcularPreviaPedido`, define hoje:

- nome, CNPJ e **endereço da cobrança**, sem IE e com indicador 9;
- **grupo G (local de entrega)** com o endereço de São Paulo e o **nome e CPF de quem recebeu**;
- observação de operação interna (art. 52, § 3º, do RICMS/SP), que acompanha o grupo G.

**Documento do grupo G.** O leiaute exige CNPJ (0 ou 14 dígitos, G02) ou CPF (G02a), MOC 7.0, Anexo I. Só o
CPF de quem recebeu serve hoje:

- CNPJ do cliente: a SEFAZ recusa com 185. A regra 12G02-10 faz a mesma busca por UF e CNPJ, até a v1.12.
- CNPJ vazio: o emissor omite a tag e recusa o próprio XML (observado em produção em 29/12/2026).

O nome vem de quem recebe no pedido, e o CPF é digitado na emissão (`cpfRecebedor`), só quando a regra se
aplica: sem ele, a prévia fica pendente com `PENDENCIA_CPF_RECEBEDOR` e a tela mostra o campo. O servidor confere
os dígitos. O CPF fica apenas no documento fiscal (fotografia e XML), de onde a conferência antes do envio o relê;
não vai para pedido, cadastro nem eventos. As recusas desse grupo (185, 514, 541 ou erro de XML no emissor) viram
`REJEITADO` e permitem nova emissão, que pede o CPF de novo.
Pedido, cobrança e cadastro não mudam. A regra prevalece sobre o indicador recebido, para que a
conferência antes do envio refaça o mesmo documento. Ficam de fora: retirada, revenda, entrega fora de
SP, NFC-e, IE vazia ou ISENTO e emitente de outra UF.

**Confirmação da contabilidade, 29/12/2026:** endereço cadastral de Goiás no destinatário, entrega em SP no
grupo G e não só nas informações complementares, CFOP 5.101 ou 5.102 conforme a origem da mercadoria. O
indicador 9 foi confirmado em 28/12/2026.

**Pendências.** Falta observar se a SEFAZ aceita o recebedor com CPF. Ela ainda pode recusar por IE não informada (232,
regra 5E17-50) se consultar o cadastro da outra UF: a NT 2019.001 diz que essa consulta é possível na
operação interestadual ou na SEFAZ Virtual, e aqui a operação é interna. Aceitação ainda não observada.

**Entrega fora de SP** segue sem preparo: não há regra tributária para outra UF, e o motor só aceita
CFOP 6.101, 6.102 e 6.405, sem 6.107 e 6.108 (venda a não contribuinte).

Teste: `testes/tributacao/entrega-sp-cliente-outra-uf.test.ts`.

## Tentativa sem resultado que comprovadamente não emitiu — 28/12/2026

NF-e podiam ficar em `PENDENTE_CONFERENCIA` para sempre, sem ação de tela. Consultar resultado, ou um
novo clique em Emitir, passa a gravar `REJEITADO` e liberar outra revisão com uma destas provas:

- **Envio não iniciado:** o emissor não localiza a nota e não existe o evento
  `emissao-manual-consumida:<documento>`, gravado antes do único POST. A leitura usa a trava
  `fiscal-saida` com a consulta em curso; um processo atrasado não consegue mais enviar. Caso
  visto em 28/12/2026 enquanto a VPS construía uma publicação; a causa exata não ficou registrada.
- **Número autorizado em outra nota:** o emissor encerrou a única tentativa (Status 3, código 0, não
  emitida, sem protocolo) porque não obteve resposta da SEFAZ, e outra nota do HUB foi autorizada com
  a mesma UF, CNPJ, modelo, série, número e tipo de emissão, em outra chave. A SEFAZ não autoriza as
  duas (rejeição 539). Regra em `tentativaSemRespostaSefazBrasilNfe` e
  `mesmaNumeracaoEmOutraChaveBrasilNfe` (`resposta-fiscal.ts`); busca em `confirmarNumeroDeOutraNota`
  (`operacional.ts`).
- **Rejeição 521** entrou em `rejeicoesComprovadas`: operação interna com destinatário contribuinte de
  ICMS de outra UF. Libera nova emissão, mas repetir sem corrigir destinatário ou CFOP repete a rejeição.

Sem a prova a nota continua em conferência. Falha de comunicação sozinha nunca libera: a SEFAZ pode ter
autorizado sem o emissor saber. Enquanto nenhuma outra nota usar o número, aguardar e consultar de novo.

## Rejeição 717: NFC-e em operação não presencial — 22/12/2026

Pedidos #23492 e #23715 (site, retirada) saíram em NFC-e com presença 2 (internet), valor
automático de `presencaAutomaticaPedido` para o canal site. A SEFAZ só aceita NFC-e com
presença 1 (presencial) ou 4 (entrega a domicílio) e devolveu 717. O código não estava em
`rejeicoesComprovadas` (`src/lib/fiscal-saida/brasilnfe/resposta-fiscal.ts`) e o documento ficou
em `PENDENTE_CONFERENCIA`, sem liberar nova emissão.

- 717 passou a ser rejeição comprovada, com mensagem em `mensagens-sefaz.ts`.
- `emitirNotaPedidoDiretaBrasilNfe` não transmite NFC-e com presença diferente de 1 ou 4:
  devolve pendência em `indicadorPresenca` e pede o campo Presença do comprador. A presença
  automática do canal continua igual; a escolha é de quem emite, ou emite-se NF-e (55).
- Decisão do responsável em 22/12/2026, retirada automática (`src/lib/tributacao/pedidos.ts`):
  NFC-e sai com presença 1 (presencial) em qualquer canal e sem grupo de transporte; NF-e
  mantém presença 2 no canal site (demais canais continuam pedindo o campo) e informa
  `Transporte.ModalidadeFrete` 4, transporte próprio do destinatário. Entrega não mudou.
- `validarSnapshotBrasilNfe` recusa NFC-e com frete diferente de 9 fora da entrega a domicílio
  (rejeição 753). O campo `Transporte` segue o contrato do piloto (`payload-local-tipos.ts`);
  a primeira NF-e de retirada autorizada em produção é a prova de aceite pelo emissor.

## Emissão bloqueada em pedido sem valor — 22/12/2026

Pedido com total R$ 0,00 (cortesia) não gera NF-e nem NFC-e: não há nota de venda sem valor. A regra e
o texto do motivo ficam em `src/lib/fiscal-saida/pedido-sem-valor.ts`, a mesma da tag Cortesia do Gestor.
O servidor recusa em `prepararEmissaoPedidoBrasilNfe`, em `prepararFiscalSaida` (antes de criar o
documento) e em `solicitarAcaoFiscalSaida` ao enviar. No pedido, o cartão Fiscal troca o botão Emitir pelo
motivo. Consulta, arquivos e cancelamento de nota já existente continuam disponíveis.

## CSOSN 900 em hortifrúti e ficha fiscal nos extras — 15/12/2026

Pedido 194 (NF-e para não contribuinte) parou em "CSOSN 900 incompatível" no extra Morango (100g).
As regras de hortifrúti de outubro usavam CSOSN 900 com segregação de revenda isenta; a SEFAZ só
aceita 102, 103, 300, 400 ou 500 nesse destinatário (rejeição 600, `csosn-nao-contribuinte.ts`).
Por decisão do responsável, `scripts/fiscal-csosn-hortifruti-102.ts` criou nova versão com CSOSN
102 nas cinco regras (Morango (100g), Tomate cereja, Tomate Cereja (80g), Uva (100g) e grupo GF05),
pelo serviço oficial de versões; CFOP, ICMS, PIS, COFINS e segregação ficaram idênticos.

`fiscal_produto_atualizar` (MCP) não resolve esse caso: grava só o cadastro comercial, que não é
a fonte da emissão. O extra é um `ProdutoVenda` como outro qualquer para o motor, mas seu editor
(`vendas/catalogo/editor-complemento.tsx`) não tinha a ficha fiscal. A aba Fiscal do extra agora
monta `FiscalProdutoUnificado` (a mesma ficha de Produtos → Fiscal), com as permissões
`vendas.fiscal` visualizar/editar conferidas na página e de novo nas ações do servidor.

## Recusa do emissor antes da SEFAZ vira falha — 22/12/2026

`brasilnfe/recusa-emissor.ts` reconhece a recusa feita pelo próprio Brasil NFe: `Error` preenchido,
`Ok=false`, ambiente 0, código SEFAZ 0 e nenhuma chave, número ou protocolo. A consulta feita logo
após o envio, ou em um clique posterior, grava `REJEITADO` com o motivo e libera nova emissão
somente quando, além disso:

- o emissor não localiza a nota nem histórico dela;
- a numeração atual do emissor não avançou desde o envio, ou cada número usado pertence a outra nota
  com chave no HUB (`confirmarRecusaEnvio` em `operacional.ts`);
- o texto da recusa não fala de tempo limite, conexão, indisponibilidade, contingência ou duplicidade.

Sem todas as provas a nota continua em conferência. A categoria (`ASSINATURA`, `CERTIFICADO`,
`ACESSO`, `OUTRA`, `TRANSMISSAO`) é gravada no evento; a tela mostra a orientação e, se restar texto
após o filtro, a resposta do emissor sem nomes, documentos, links ou credenciais. Eventos anteriores
sem categoria não são reclassificados. Origem: a assinatura do Brasil NFe foi pausada por fatura em
aberto e todos os envios do dia ficaram "Em conferência" sem explicação.

## Motivo da recusa do envio no evento de falha — 22/12/2026

Quando a resposta de `EnviarNotaFiscal` é recusada pela validação do cliente
(`brasilnfe/cliente.ts`), o evento `EMISSAO_MANUAL_FALHA_TECNICA` passa a levar `recusaEnvio`:
`Error` e a descrição do retorno projetados pela lista técnica de
`brasilnfe/detalhes-diagnostico.ts` (palavra fora da lista vira `[suprimido]`; texto com nome,
documento, número longo ou credencial é suprimido inteiro), ambiente, `Ok` e código observados e
os nomes dos campos do envelope. Nada disso vai para `Error` ou log; na tela, só o descrito na seção acima. Motivo: em 22/12/2026
todos os envios passaram a falhar com categoria `CONFIGURACAO` em `ENVIO_ENVELOPE` e o HUB não
guardava o que o emissor dizia. Termo técnico novo do emissor entra na lista de palavras.

## Consulta inconclusiva não desfaz rejeição — 22/12/2026

`aplicarRetornoFiscalSaida` (`src/lib/fiscal-saida/servico.ts`) ignora retorno
`PENDENTE_CONFERENCIA` quando o documento já está `REJEITADO` sem chave, protocolo nem
cancelamento pendente; o retorno fica no histórico como `RETORNO_IGNORADO`. Autorização
encontrada depois continua sendo aplicada. Motivo: em 22/12/2026 seis NFC-e sem registro no
emissor foram tratadas como não emitidas e um clique em Consultar resultado as devolveu a
"Em conferência", travando a emissão da NF-e. O HUB ainda não tem ação de tela para concluir
como não emitida uma nota que o emissor nunca localiza; naquele dia o ajuste foi feito no banco,
com evento `CONFERENCIA_MANUAL`.

## Prazo da transmissão e mensagem da consulta inconclusiva — 11/12/2026

`brasilnfe/cliente.ts` espera 30 s por envio e cancelamento (`TIMEOUT_TRANSMISSAO_MS`);
as demais chamadas continuam em 10 s. O envio normal responde em 1,5–5 s, mas em
11/12/2026 duas NF-e passaram de 10 s: o HUB desistiu, a consulta automática feita
logo depois ainda não achou resultado e os pedidos ficaram em conferência. O prazo
maior permanece abaixo do lease de 120 s de `servico.ts`.

Consulta sem resultado único (`interpretarRecuperacaoFiscalBrasilNfe`) continua
`PENDENTE_CONFERENCIA` e sem reenvio, mas o texto distingue: nota ainda não
localizada pelo emissor, nota recebida sem autorização/rejeição definitiva, ou mais
de uma tentativa registrada. Nos dois primeiros casos basta aguardar e usar
Consultar resultado. Ausência persistente segue sem liberar novo envio, salvo as provas de 28/12/2026.

## NFS-e pelo MCP — 10/12/2026

A conexão MCP aceita, recusa e altera o destino financeiro de NFS-e por `nfse_decidir`,
que chama `decidirNfse` (`src/lib/nfse/situacao.ts`), a mesma regra da tela Manifesto de
NFS-e. Mudança nessa regra precisa manter `src/lib/mcp/canais-fiscal.ts` e
`registro-canais-fiscal.ts` em dia. Desde 11/12/2026 `nfse_lancar_despesa` lança a despesa
por `lancarNfse` (`src/lib/nfse/servico.ts`); a correção de nota lançada continua só na tela. Detalhes
em [MCP — operação](../features/mcp/OPERACAO.md).

## Efeito por item no aceite e coluna Natureza — 10/12/2026

Nem toda nota recebida é compra. No aceite, cada item pendente recebe um efeito,
decidido por quem aceita:

| Efeito | Entrada | Estoque | Despesa |
| --- | --- | --- | --- |
| Compra | `CONCILIAR` em Estoque ou Uso e consumo | conforme o destino | sim |
| Sem cobrança | `CONCILIAR` em Estoque com `semCobranca: true` | entra a custo zero, pelo custo médio | não |
| Sem efeito | `IGNORAR` (item fica `IGNORADO`) | não | não |

- `src/lib/notas-fiscais/efeito-item.ts` concentra a regra: `sugerirEfeitoItem(cfop)`
  só sugere (finais 910/911 → sem cobrança; devoluções 201–209 e 410–413, remessas e
  retornos 901–909, 912–921, 923–925 e 949 → sem efeito; demais → compra). Entrega
  futura (116/117/922) continua compra. A tela e `notas_detalhar` (`efeitoSugerido`)
  mostram a sugestão; o servidor nunca a aplica sozinho.
- Item sem cobrança grava `NotaFiscalItem.semCobranca`, `valorTotalConciliado` zero e
  movimentação a custo zero com `considerarCustoZero` (dilui o custo médio, não registra
  último preço). Não cria `NotaFiscalItemLancamento`. Exige `modoCusto: "MEDIA"`.
- Parcelas só são exigidas quando algum item gera despesa; o rateio usa
  `valorCobradoItem`. Sem despesa, as parcelas devem vir vazias e as lidas do XML são
  descartadas. Nota só com itens sem efeito é aceita na SEFAZ sem estoque nem financeiro.
- A correção de nota aceita preserva `semCobranca`; o cancelamento da compra estorna
  também a entrada bonificada, que não tem título.
- `NotaFiscalRecebida.naturezaOperacao` guarda o `natOp` do XML (até 60 caracteres),
  preenchido na sincronização, na importação de XML e por backfill na migration
  `20261210120000_nota_natureza_item_sem_cobranca`. A lista mostra a coluna Natureza
  entre Documento e Manifestação (em telas estreitas, abaixo do fornecedor) e a busca
  também a considera. Resumo sem XML completo fica sem natureza.
- Testes: `testes/notas-fiscais/efeito-item.test.ts`, casos de nota mista em
  `custos-integracao.test.ts` (`CUSTOS_NOTA_BANCO_TESTE=1`) e contrato
  `testes/visual/manifestacao-nf.spec.ts` (`?mista=1`).

## Produto criado pelo conector sem classificação fiscal — 04/12/2026

`fiscal_produto_atualizar` (MCP) grava só o cadastro fiscal comercial (`ProdutoVenda.fiscal`), que
**não** é a fonte da emissão: o motor usa a classificação e as regras da estrutura fiscal
(`VersaoEstruturaFiscal`), criadas pela aba Fiscal do produto (`salvarFiscalSimples`). Produto
criado só pelo conector fica com aparência de configurado e a nota acusa "classificação
individual ausente". O conector agora devolve `emissaoFiscal` e um `aviso` em
`fiscal_produto_consultar`/`fiscal_produto_atualizar` (`mcp/cadastros.ts`). Pendente: ferramenta
do conector que aplique a configuração na estrutura fiscal (exige definir natureza e kit).

Caso real: pedido 142 (canal Giuliana Flores). Cinco produtos simples receberam a classificação
com os valores do próprio cadastro por `scripts/fiscal-classificacao-produtos-giuliana.ts`.
Os outros doze produtos sem classificação receberam, por decisão do responsável no mesmo dia, o
fiscal de um produto de referência (`scripts/fiscal-espelhar-classificacao-produtos.ts`): Natal
igual à Grazing para 2 Vegetariana, kits do canal igual à Grazing para 2 em uma linha (não kit),
Cracker de Natal com NCM 19059020 e o vinho igual ao Carmen Insigne. O script também alinhou o
cadastro comercial. Não restou produto ativo sem classificação.

## Notas recebidas pelo MCP — 03/12/2026

A conexão MCP executa as ações desta tela (manifestar, aceitar, corrigir, tratar, conciliar
emitente, importar por chave) chamando as mesmas server actions, fora da prévia e, desde 03/12/2026,
sem revisão humana no HUB (decisão do responsável). Mudança de assinatura ou de regra nessas actions precisa manter
`src/lib/mcp/notas-efeitos.ts` e `registro-notas.ts` em dia. Detalhes em
[MCP — operação](../features/mcp/OPERACAO.md).

## Regra tributária não se restringe a NF-e ou NFC-e — 01/12/2026

Os parâmetros fiscais do produto (CFOP, CSOSN/CST, PIS, COFINS) são os mesmos nos modelos 55 e
65; o que muda entre eles é a identificação do destinatário, resolvida no documento. O modelo
escolhido na ficha fiscal (que abre em NFC-e) é só o cenário de consulta. Até esta data,
`salvarFiscalSimples` gravava a primeira regra própria do produto presa ao modelo da tela, e
`salvarGrupoFiscalSimples` prendia o grupo novo ao 55: a nota do outro modelo acusava
"regra tributária vigente ausente". `regraDoProdutoComCampos` (`tributacao/edicao-simples.ts`)
não grava mais `modelo`; uma regra antiga que já tenha `modelo` conserva o alcance ao ser editada.

Caso real: pedidos 104 e 116 (NF-e) com nove produtos configurados em 27/11. As regras ganharam
nova versão sem `modelo` por `scripts/fiscal-regras-produto-sem-modelo.ts` (serviço oficial de
versões, impostos idênticos). O sufixo `-65` das chaves dessas regras é só histórico.

## Cancelamento homologado fora de prazo (código 155) — 01/12/2026

A SEFAZ aceita o cancelamento com dois códigos: 135 (no prazo) e 155 ("Cancelamento homologado
fora de prazo"). O sistema só aceitava o 135 e deixava a nota AUTORIZADA com cancelamento
pendente e sem protocolo do evento, sem caminho de recuperação pela tela.
`cancelamentoHomologadoSefaz` (`brasilnfe/mensagens-sefaz.ts`) passa a valer no retorno de
`cancelar` (`adaptador.ts`) e no XML do evento (`validarXmlCancelamentoBrasilNfe`). O 501
continua sendo recusa de prazo, com a nota autorizada.

Caso real: NF-e 79 (pedido 100), cancelada 25 h após a autorização. O protocolo do evento veio de
`/services/fiscal/BuscarEventos` do emissor (por chave e tipo 110111; devolve protocolo, código
e XML), que o cliente HTTP do sistema ainda não usa. Registro acertado por
`scripts/fiscal-saida-nota79-cancelamento-155.ts`. Pendente: usar BuscarEventos na consulta
quando houver cancelamento pendente sem protocolo.

## Falha de comunicação do emissor com a SEFAZ — 26/11/2026

Quando o Brasil NFe responde ao envio com "Não foi possível obter comunicação com os serviços
da sefaz", a consulta devolve a tentativa com situação 3, não emitida, código 0 e sem protocolo.
Isso **não comprova rejeição**: a SEFAZ pode ter recebido a nota. O documento fica em
`PENDENTE_CONFERENCIA` e a emissão permanece bloqueada (`interpretarRecuperacaoFiscalBrasilNfe`).
A API do emissor não consulta a SEFAZ pela chave; a conferência é externa, no portal nacional.

Caso real: pedido 61, nº 36 da série 6. O responsável conferiu a chave no portal (não consta) e
a tentativa foi marcada como `REJEITADO` por `scripts/fiscal-saida-pedido61-tentativa-rejeitada.ts`
(backup, ensaio, reconsulta do emissor e evento `RETORNO` com origem
`CONFERENCIA_EXTERNA_RESPONSAVEL`). Rejeição sem protocolo libera outra revisão
(`rejeicaoFiscalCorrigivel`). O número da tentativa vira salto e precisa de inutilização na
SEFAZ, que o sistema ainda não faz. Não há ação na tela para esse caso: cada ocorrência exige
operação assistida.

Segundo caso, 01/12/2026: pedido 108, nº 83 da série 6. Portal nacional respondeu "NF-e inexistente
na base nacional"; mesmo tratamento por `scripts/fiscal-saida-pedido108-tentativa-rejeitada.ts`.
O nº 83 também exige inutilização.

## Destaque da nota cancelada no pedido — 24/11/2026

No bloco Fiscal do pedido (`emitir-nota-pedido.tsx`), nota `CANCELADO` mostra selo vermelho
e um quadro de destaque (`pedido-detalhe-fiscal-alerta`, mesmo padrão das pendências) com
o protocolo de cancelamento e o momento do pedido de cancelamento (evento `CANCELAR` da
auditoria). O protocolo da nota passa a ser rotulado "Protocolo de autorização". Sem
protocolo ou evento registrado, o quadro mostra somente a confirmação. Prévia isolada:
`testes/visual/pedido-detalhe.html?fiscal=cancelada`.

## Regra do produto vale para qualquer destinatário — 24/11/2026

A configuração fiscal do produto (NCM, CFOP, CSOSN/CST, PIS/COFINS) não depende do
cliente. `regrasDaOperacao` (`src/lib/tributacao/ficha.ts`), usada pelo motor e pela ficha,
procura primeiro regras do destinatário da operação (`CONSUMIDOR_FINAL` ou `CONTRIBUINTE`);
não havendo nenhuma, aplica as regras cadastradas para o outro destinatário. Havendo regra
própria, somente ela concorre, mesmo que menos específica. UF de destino, regime, modelo e
demais critérios continuam exatos: venda para outra UF segue exigindo regra própria.

O que muda por cliente é dado do documento, resolvido em `brasil-nfe-destinatario.ts` a
partir da fotografia do comprador: CPF/CNPJ, razão social, endereço, IE e indicador de IE.
Antes, pedido de empresa com IE (contribuinte) ficava com "regra tributária vigente
ausente", porque todas as regras estavam em consumidor final. Na ficha, a operação
"NF-e · contribuinte ICMS" passa a mostrar e editar a mesma regra enquanto não existir
uma específica. Teste: `testes/tributacao/motor.test.ts`.

## Revisão de NCM por alteração de composição — 23/11/2026

O NCM do produto final só muda por decisão do administrador. Alteração de composição
(ingrediente incluído, retirado ou trocado; quantidade; receita de preparação) **não bloqueia**
a emissão: a nota sai com o NCM vigente e o produto fica com revisão de NCM pendente, avisada
no Painel do Fiscal, no bloco Fiscal do pedido e por e-mail aos administradores. No painel,
**Manter NCM** registra nova versão da classificação com a composição atual e **Alterar NCM**
abre a ficha fiscal. Prova ausente (fotografia inexistente no pedido ou no cadastro) e
combinação de opções sem cenário continuam bloqueando. Variações (25/11/2026): sabor não muda
o NCM salvo exceção cadastrada; sabor novo usa o NCM do produto com revisão pendente; adicional
cobrado (inclusive Extras) sai em linha própria e, sem tratamento de mercadoria, bloqueia a nota
(08/12/2026); e produto com NCM por sabor rateia o valor pela quantidade escolhida quando
os sabores não têm preço próprio. Contrato, caminhos e limites:
[Revisão de NCM](../features/revisao-ncm/SPEC.md).
Desde 25/11/2026 o mesmo vale para a contagem de escolhas de um grupo com equivalência NCM:
escolher mais ou menos sabores do que a análise previu mantém o NCM e gera revisão pendente,
em vez de "Quantidade escolhida fora dos limites documentados".

## Permissões das operações de nota de venda — 23/11/2026

Emitir, cancelar e numerar deixaram de depender de `vendas.fiscal`, de
`configuracoes.brasilnfe/editar` e de `vendas.pedidos.revisar`. Constantes em
`src/lib/permissoes/fiscal.ts`:

Correção de 23/11/2026: o acesso ao emissor nas operações (`obterClienteHomologacaoBrasilNfe(..., "operacao")`
em `operacional.ts` e `cancelamento.ts`) aceita a permissão da própria operação. Antes, quem só
emitia recebia "Emissão manual não habilitada para este modelo e ambiente" sem que a
habilitação estivesse de fato desligada. Homologação e habilitação seguem administrativas.

- `financeiro.fiscal.emissao`: Visualizar lista e consulta as notas do pedido e do painel;
  Editar prepara, emite, consulta no emissor e recupera arquivos. Vincular documento
  externo ao pedido exige também `vendas.pedidos.revisar/editar`.
- `financeiro.fiscal.cancelamento/editar`: cancelamento individual e a ação CANCELAR legada.
- `financeiro.fiscal.numeracao`: Editar consulta e altera séries/contadores.
- `vendas.fiscal` fica restrito a cadastros (grupos, vínculos, tributação, regime,
  regras e homologação). `configuracoes.brasilnfe` fica restrito a credenciais, CSC,
  diagnóstico e habilitação.

Na transação, `conferirAcesso` (`src/lib/vendas/pedidos.ts`) mapeia as capacidades
`fiscal` → emissão/editar e `cancelarNota` → cancelamento/editar.
`conferirAcessoOperacaoBrasilNfe` (`brasilnfe/configuracao.ts`) deixa o operador usar o
emissor configurado sem administrá-lo; sempre acompanha a capacidade específica.
`conferirAcessoNumeracaoBrasilNfe` protege a numeração. Habilitação de emissão, bloqueio
de produção, aprovação da revisão consolidada (administrador) e demais gates operacionais
não mudaram. A migration `20261123120000_fiscal_permissoes_operacionais` materializou em
perfis e personalizações quem já reunia as três permissões antigas, sem ampliar acesso;
menções a `vendas.fiscal/editar` para emissão nas seções abaixo são históricas.

## Correção de notas aceitas — 16/11/2026

O detalhe de NF-e aceita oferece **Editar informações**, com motivo e salvamento
explícito. `notas-fiscais/editar-nota.ts` chama `lib/notas-fiscais/correcao-nota.ts`
em transação, com permissões atuais, versão otimista e auditoria. Não transmite
outro evento fiscal nem modifica o XML. Pagamento, recebimento, insumo, local,
quantidade e categoria são corrigidos nos registros integrados existentes.
Mudanças incompatíveis com baixa, extrato, fatura ou liquidação ativa exigem
tratar o vínculo na origem; alterações independentes continuam disponíveis.

Correções físicas compensam a entrada vigente e criam sua substituta no instante
atual, preservando as entradas anteriores, consumos, reservas e custo residual.
O item aponta a entrada vigente, também usada no cancelamento da compra. A data
de recebimento é mantida no campo próprio. Custos/composição legados permanecem
intactos quando seus valores não mudam. Reenvio idêntico da última correção não
duplica os efeitos.

NFS-e lançada reutiliza o detalhe com **Editar informações**. GET/PATCH em
`api/nfse/lancar` usam `lib/nfse/correcao.ts`, preservando IDs dos títulos,
cancelando logicamente parcelas removidas e autorizando parcelas novas à parte.
Categoria e descrição podem ser corrigidas sem reabrir pagamentos inalterados;
dados históricos ausentes, como data da compra de cartão, não são presumidos.
Sem migrations. Contrato e evidências: [correção de notas aceitas](../features/correcao-notas-aceitas/SPEC.md).

Arquivos e indicadores de saída: o painel lê data e vNF do XML autorizado.
Autorizações sem XML têm aviso e recuperação separados das métricas. A emissão
e a consulta manuais completam os arquivos pelo serviço existente; falha de
impressão não descarta o XML válido nem desfaz a autorização. Novas NF-e55
fotografam emissão e saída no mesmo instante. NFC-e65 não envia dhSaiEnt.
[Contrato, preservação e rotas](../features/fiscal-dashboard-financeiro/README.md#arquivos-períodos-e-datas--13112026).

No manifesto de notas recebidas, uma nota com desconto e sem decisão persistida
abre sem distribuição selecionada. O operador deve escolher Conforme a nota,
Proporcional ou Personalizado antes do aceite. Escolhas não aplicadas são
descartadas ao reabrir. Composição já conciliada permanece preservada e bloqueada.
`validarCustosConciliacao` recusa a distribuição ausente antes da manifestação
externa e da gravação local. Notas sem desconto conservam seu fluxo.

## NFS-e — destino financeiro (06/11/2026)

No aceite, **Gerar despesa** oferece o formulário financeiro com vencimento
opcional. **Somente registro fiscal** mantém a nota em Aceitas sem gerar título
no fluxo de caixa ou na DRE. O destino pode ser alterado antes de criar um
lançamento vinculado. Notas anteriores conservam o fluxo de lançamento.
[Contrato e limites](../features/manifestacao-nf/SPEC.md#destino-financeiro-da-nfs-e--06112026).

## Manifestação — datas e outras operações (04/11/2026)

NFS-e permite informar vencimento no aceite e o sugere no lançamento financeiro.
O aceite não cria despesas. NF-e exige data de recebimento também para uso e consumo;
somente o destino Estoque gera movimento físico. Datas anteriores permanecem preservadas.

O painel oferece Compra ou Outras operações. Devolução/retorno exige data já realizada,
XML e confirmação fiscal pelo serviço existente, sem criar compra. Ignorar encerra apenas
a pendência interna; não envia evento nem recusa/cancela a nota. Ambos preservam histórico
e possuem filtros próprios. Revisão, autorização, auditoria e coordenação impedem efeitos
concorrentes; o registro interno pode ser retomado após sucesso fiscal sem reenvio.

[Contrato e limites](../features/manifestacao-nf/SPEC.md) ·
[Validação e publicação](../features/manifestacao-nf/TASKS.md).

Uma resposta de emissão inconclusiva dispara uma consulta da mesma identidade no
próprio clique. A consulta pode recuperar a autorização sem outro envio. Guardas,
permissões e histórico permanecem no serviço existente. Ver
[recuperação imediata](../features/estrutura-fiscal/BRASIL_NFE.md#recuperação-imediata-do-resultado--22102026).

Representação fiscal: `FiscalProdutoUnificado` oferece produto preparado, mercadoria e kit explícito.
`salvarFiscalSimples` grava a escolha e os componentes comerciais na estrutura versionada.
A auditoria não classifica um produto como kit pelo nome nem importa sua receita como linhas.
Correções prospectivas preservam documentos e fotografias anteriores. Ver [representação](../features/fiscal-unificado/REPRESENTACAO.md).

## Manutenção unificada — 21/10/2026

A entrada administrativa é `/financeiro/fiscal/configuracoes`. Ela reúne os serviços
existentes de empresa, emissor, certificado, CSC, habilitação e numeração. Cada bloco
preserva sua permissão. Credenciais permanecem mascaradas. A leitura não consulta
o emissor externo nem altera o estado operacional.

Produtos → Fiscal e `/financeiro/fiscal/vinculos` usam a mesma ficha versionada.
Rascunho, revisão de impacto, aplicação e histórico ficam nessa ficha. O botão Salvar
comercial não grava parâmetros fiscais. `VersaoEstruturaFiscal` continua sendo a
fonte do motor; não há tabela nova ou sincronização de JSON comercial.

`tributacao/ficha.ts` seleciona a regra tanto na interface quanto na montagem fiscal.
Grupo cadastrado e modelo são alcances opcionais. A exceção individual prevalece.
Empates continuam bloqueados. Valores e grupos antigos permanecem disponíveis para
comparação; a conciliação exige decisão explícita, sem conversão tributária automática.
Grupos referenciados por versões não podem ser excluídos.

As rotas antigas de empresa, cobertura, numeração e regras redirecionam para as
entradas visíveis. Regras, tabelas, complementos e referências internas podem ser
mantidos e aplicados nas telas novas. Diagnóstico e histórico dos pilotos anteriores
ficam em detalhes de consulta. O restante deste guia registra também marcos anteriores.

Contrato, simulação privada, reversão e evidências:
[Fiscal unificado](../features/fiscal-unificado/README.md).

## Declaração SEM GTIN e preparações nacionais — 21/10/2026

O responsável confirmou ausência de GTIN nos produtos vendidos e ingredientes
exclusivamente nacionais nas preparações próprias. A correção usa novas versões
auditadas pelo serviço existente. A classificação nacional da Grazing para 1
substitui prospectivamente a decisão FCI anterior, que permanece no histórico.
O motor mantém as validações 55/65 por operação e os dados explícitos de cada
componente. Fluxo, provas e pendências:
[contrato fiscal](../features/estrutura-fiscal/BRASIL_NFE.md#sem-gtin-e-preparações-nacionais--21102026)
e [operação](../features/estrutura-fiscal/OPERACAO-SEM-GTIN-20261021.md).

## Emissão no pedido e cancelamento individual — 20/10/2026

Incremento na branch `codex/dashboard-emissao-pedidos-20261020`, ainda sem
publicação ou operação fiscal externa. O pedido usa NFC-e65 como opção inicial e
permite NF-e55. A preparação de novos documentos declara consumo final no
servidor. A finalidade técnica continua normal (`Finalidade: 1`). Fotografias
anteriores conservam sua finalidade e seu indicador.

Sem IE, o fluxo de consumo final mantém o indicador9 (não contribuinte).
Ausência de IE não comprova isenção de inscrição (indicador2). IE preenchida
mantém as validações de contribuinte; a NFC-e pode exigir troca para NF-e.
O detalhe e as fontes estão no [contrato fiscal](../features/estrutura-fiscal/BRASIL_NFE.md#pedido-e-cancelamento-manual--20102026).

`brasilnfe/cancelamento.ts` adiciona a ação individual com confirmação,
justificativa, permissões revalidadas e auditoria. O contexto autoriza somente
CANCELAR para a chave, protocolo, modelo e ambiente confirmados. A fila automática
continua sem emissor. Não há migration nem alteração de certificado/CSC.

A recusa de prazo preserva AUTORIZADO e informa o código501. Resultado incerto
preserva AUTORIZADO com `cancelamentoPendente=true`. Os arquivos e os valores
autorizados permanecem disponíveis até o XML do evento comprovar CANCELADO.
`cancelamentoSolicitado` deriva da auditoria e bloqueia repetição após recarregar.
Sem protocolo recuperável, é necessária conferência externa. O cancelamento não
altera pedido, recebimento, estoque ou notas recebidas.

Testes: `brasilnfe-cancelamento-dominio`, `brasilnfe-transmissao-contextual`,
`brasilnfe-operacoes`, `brasilnfe-revisao-emissao-integracao` e
`testes/vendas/fiscal-saida-integracao`. Integrações usam banco local e HTTP
sintéticos; não comprovam aceite real da SEFAZ.

## Contexto anterior

Mapa atualizado em 16/10/2026 na branch fiscal de trabalho. Base publicada e suas
quantidades continuam registradas nos documentos de implantação. NF-e de produtos
e NFS-e de serviços têm fronteiras externas explícitas.

Incremento reconciliado: `brasilnfe/operacional.ts` resolve envio manual por sessão,
documento e ambiente habilitado. `provedor.ts` sem contexto continua null. A fila,
identidade, locks, revisões e eventos são únicos. PERFIL central em
`/financeiro/fiscal/empresa` define CRT explícito com vigência e ativação auditada;
a Visão Geral somente projeta esse cadastro. A central de classificações/regras é
`/financeiro/fiscal/cobertura`; propostas M1 antigas servem ao histórico dos pilotos.
O botão Emitir nota fiscal pertence ao pedido confirmado. Produção exige prova de
homologação por modelo e aprovação específica; flags antigas não liberam esse fluxo.
[Contrato atual](../features/estrutura-fiscal/BRASIL_NFE.md) e
[validação desta entrega](../features/fiscal-brasilnfe-m1/OPERACAO-20261014.md).

Os trechos de marcos anteriores abaixo descrevem seus limites na respectiva data.

Em 16/10, `brasilnfe/bloqueio-transmissao.ts` passa a usar escopo manual por
documento e hashes. `operacional.ts` registra a autorização e relê suspensão,
permissões, configuração e revisão sob trava antes do único POST. Sem contexto,
o adaptador automático permanece ausente; callback e cancelamento seguem fechados.
A declaração específica de origem/FCI da Grazing para 1 é distinta da apuração e
da aprovação dos demais parâmetros. Contrato vigente no início de
[CONTRATOS](../features/fiscal-brasilnfe-m1/CONTRATOS.md).
A prévia prepara uma fotografia fiscal local por contexto, sem transmissão ou
efeito comercial. Retirada não comprova presença: o canal exige escolha explícita,
exceto indicador 4 da entrega NFC-e. Pendência CSC não altera esse campo.

## Rotas e componentes

Base: `src/app/(protegido)`. Nomes relativos abaixo pertencem a essa base.

- /notas-fiscais → notas-fiscais/page.tsx, nota-fiscal-dialog.tsx, actions.ts, aceitar-nota.ts
- /financeiro/manifesto-nfs → financeiro/manifesto-nfs
- /financeiro/fiscal → financeiro/fiscal/page.tsx e painel-fiscal.tsx; agregação
  autorizada em `src/lib/fiscal-dashboard`, sem consulta externa ou escrita fiscal.
- /financeiro/fiscal/grupos e /financeiro/fiscal/vinculos → cadastros existentes,
  guardas históricas `vendas.fiscal`. Rotas antigas de Vendas redirecionam.
- Endpoints estáveis: src/app/api/notas-fiscais e src/app/api/nfse

## Serviços

- src/lib/sefaz: sincronizar.ts, distribuicao.ts, evento.ts, manifestar.ts, soap.ts, custosNFe.ts, certificado.ts
- src/lib/nfse: parse.ts, dps.ts, municipal-sp.ts, agenda.ts, busca-agendada.ts
- scripts/buscar-notas.ts e infra/grazing-buscar-notas.timer: agenda de ambas

## Banco de dados

NotaFiscalRecebida → itens/duplicatas/vínculos; ManifestacaoNFe; InsumoCodigoFornecedor; SefazDistribuicaoEstado/LoteRecebido/DocumentoRecebido/Lacuna. NotaFiscalServico → EventoNfse e vínculos; NfseDistribuicaoEstado.

## Regras importantes

- Certificado no banco tem prioridade; env/mount são fallback, nunca reaplicação cega.
- TLS do servidor da SEFAZ: `src/lib/sefaz/cadeia-confianca.ts` soma às CAs do Node os
  intermediários que o webservice não envia (10/12/2026: Root YR da Let's Encrypt assinada
  pela ISRG Root X1, usada por `www.nfe.fazenda.gov.br` — manifestação). Erro
  "unable to get local issuer certificate" indica nova troca de cadeia: conferir com
  `openssl s_client -showcerts`, baixar o emissor pelo AIA e incluir só intermediário
  assinado por raiz já confiável (`testes/sefaz/cadeia-confianca.test.ts`). Nunca usar
  `rejectUnauthorized: false`.
- NF-e: validação integral antes do aceite. Sucesso fiscal e gravação local são etapas distintas; não reenviar cegamente resposta incerta.
- SOAP de eventos document/literal bare; 573 não vira protocolo inventado. Mock/HTTP 200 não é aceite real.
- Ciência automática (`src/lib/sefaz/ciencia-automatica.ts`): só notas sem XML, uma por
  rodada, a mais antiga, com nova tentativa após 1 h. Rejeição definitiva (650 cancelada/
  denegada, 596 prazo vencido) tira a nota da fila automática para não bloquear as seguintes;
  a Ciência manual continua disponível.
- Preservar cooldown/quota por CNPJ, diário e trava. nsuConsulta é retomada externa, ultNSU é cobertura local: não igualar manualmente em 656.
- Timer a cada cinco minutos; descoberta diária às 03h15 Brasília/retomadas segundo agenda. NFS-e tem agenda própria.
- 404 NFS-e só é ausência com contrato JSON de ausência, lote vazio e sem erros; HTML/403/timeout não viram sucesso.
- DPS nacional não é RPS municipal; fallback SP só nas condições validadas. Não fabricar XML nacional nem ignorar identidade/tomador.
- Aceite/recusa NFS-e é interno, diferente do evento externo NF-e.
- Custo NF-e fecha com vNF. Tributos embutidos não são somados de novo; vICMSDeson só deduz com indDeduzDeson=1. Rateio em centavos.
- Destino ESTOQUE gera movimento, USO_E_CONSUMO só despesa; entrada tem data explícita e vínculos idempotentes.
- Recorte NFS-e desde 10/09/2026 admite exceção manual; não reabrir todo histórico em lote.

## Integrações e cuidados

Corretores são operações assistidas, não deploy/teste. Não repetir aceite, consulta real, importação ou correção de produção para demonstrar funcionamento. Evidências históricas não comprovam situação externa atual.

## Testes relevantes

testes/sefaz, testes/notas-fiscais e testes/nfse por fluxo. Custo/conciliação requer Financeiro/Estoque. Opt-ins no arquivo; --verificar da agenda não consulta serviços fiscais.
Validar proporcionalmente pelos [níveis A/B/C](../contexto/testes.md).

## Saída fiscal de produtos e pedidos

### Classificação fundamentada e carga pelo serviço

O registro de provedores em `provedor.ts` retorna null no Marco 1 Brasil NFe. Portanto,
produção mostra **Emissor não configurado** e não enfileira envios. Simulador existe
apenas em `testes/vendas/fiscal-saida-integracao.test.ts`. Não ativar flags fictícias.

Brasil NFe contratado: configuração administrativa em
`/configuracoes/integracoes/brasilnfe`, com permissão central
`configuracoes.brasilnfe`. `src/lib/fiscal-saida/brasilnfe` guarda Token/UserToken
cifrados pelo mecanismo existente com contextos separados, reutiliza o emitente de
`ConfiguracaoLoja` e retorna somente presença das credenciais. Validar conexão usa
apenas BuscarEmpresa/ConsultarServicos; sem UserToken ambas ficam indisponíveis.
Configuração salva/acesso autenticado não comprovam homologação. Produção,
transmissão, callback e registro operacional seguem bloqueados no servidor.
Consulta técnica considera Nota+Historico, delimita identidade/emitente/ambiente/modelo
e nunca libera reenvio: IdentificadorInterno não comprova idempotência externa.
Planos55/65 mantêm snapshot/Decimal e pendências tributárias; nenhum tributo é inferido.
Contratos, migration aditiva, testes e pendências: [Marco1](../features/fiscal-brasilnfe-m1/SPEC.md).

GTIN da unidade final é decisão explícita, não código herdado do insumo/grupo.
`brasilnfe/gtin.ts` valida texto, comprimento, dígito de controle e rejeita todos
zeros sem converter ausência em SEM GTIN. Novas aprovações de item/grupo exigem
essa decisão; parser/hashes das versões históricas permanecem preservados e a
montagem55/65 bloqueia dado ausente/inválido por item. Checkdigit não comprova
atribuição à unidade; constatação faz parte da fundamentaçãoUNIDADE e aprovação
humana. Pesquisa do acabado e limites: [Piloto55](../features/fiscal-brasilnfe-m1/PILOTO-55-CLASSIFICACAO.md).

Preparação local55/65: `brasilnfe/payload-local.ts` monta venda normal com parâmetros
fiscais explícitos, preserva desconto fotografado e rateia frete/outros custos uma vez.
`brasilnfe/preparacao-local.ts` exige sessão central e `vendas.fiscal/editar`; somente
leitura, sem emissor/fila operacional. Resultado completo continua com transmissão
bloqueada. Precisão, recorte, lacunas e roteiro: [Marco2 local](../features/fiscal-brasilnfe-m1/MARCO-2-PREPARACAO.md).

Desconto na emissão operacional (`tributacao/pedidos.ts`, `descontosDasLinhasFiscais`):
o desconto lançado no fechamento do pedido (`ItemPedidoVenda.desconto`, rateio do
desconto global) vai em `ValorDesconto` da linha fiscal, com `ValorTotal`/unitário pelo
preço cheio; o DANFE soma no campo DESCONTO. O XML só admite desconto por item. Preço
manual do produto (`precoAplicado`) já é o preço do item e não gera desconto fiscal.
Tributos continuam calculados sobre o líquido; linhas derivadas (complemento, kit)
dividem o desconto do item em centavos e desconto sem linha fiscal vira pendência.

Continuação técnica: decisões por empresa/operação/produto/grupo em
`/vendas/fiscal/regras-brasilnfe`, com proposta/revisão/aprovação interna/bloqueio
explícitos, vigência civil, autor e versões imutáveis. A fundamentação registra
fontes identificadas, contexto e confiança por campo; XML histórico, IA e exemplo
de API não bastam para aprovar. A aprovação exige `vendas.fiscal/editar`, confirmação
humana, hashes do conteúdo/fundamento/emitente/cadastro e responsável identificado.
Mudança no cadastro ou alcance invalida a aplicação da prova. Referências Confirp
e aprovações antigas são conservadas como legado, sem conversão ou liberação
silenciosa; novas versões não dependem de parecer obrigatório da Confirp.
Pendências bloqueiam a decisão do produto/operação selecionado. Contrato vigente:
[Autonomia fiscal](../features/fiscal-brasilnfe-m1/AUTONOMIA-FISCAL.md).
`PlanoFiscalBrasilNfe`
congela complemento fiscal e versões por documento; não reescreve o snapshot nem
cria fila/financeiro/estoque. A leitura revalida emitente, revisão, vigência e forma
de pagamento ativa. `porta-tecnica.ts` liga esse plano às provas da fila, mas nega
transmissão. `adaptador.ts` implementa os ciclos por contrato de endpoint, com
ordem local durável de observação e protocolos separados; resultado incerto exige
consulta/conferência, sem reenvio. Registro operacional e callback seguem ausentes.
XML, PDF, HTML65 sanitizado e XML de cancelamento têm formatos/rotas protegidos
distintos. HTML do fornecedor exige conferência real do subconjunto aceito.

Na administração, **Conferir certificado e CSC** lê somente BuscarEmpresa e
VerificarCertificado interno, com credenciais existentes no servidor e intervalo
de30s. Guarda somente presença de campos, identidade correspondente, datas/HTTP e
metadados locais de falha. Evidência do painel tem origem/data separadas; status1
de ConsultarServicos não é sucesso. Expiração tem acompanhamento local em Brasília,
sem consulta automática. Código, pendências e roteiro vigente:
[Marco2 técnico](../features/fiscal-brasilnfe-m1/MARCO-2-IMPLEMENTACAO.md).

Para conectar um fornecedor em outra entrega:
`ClassificacaoFiscal` admite aplicabilidade APLICAVEL/NAO_APLICAVEL e `analiseNcm`
com fundamento documental/pesquisa, confiança, descrição, data, justificativa, fontes
e `pendenciasNcm`. Conclusão do NCM é separada da aptidão da operação: origem,
GTIN, regime e regras pendentes continuam impedindo emissão. BAIXA admite NCM nulo;
N/A em configuração exige vínculos exclusivamente integrados e ausência de venda principal.

Ativar a versão vigente sincroniza somente grupo, NCM concluído e rastreabilidade no
cadastro pela mesma transação, com histórico FISCAL/atividade. Versão futura não altera
o cadastro atual. NCM antigo de configuração N/A permanece como identidade documentada.
Atualizações usam patch JSONB e fotografias SQL em texto para preservar chaves desconhecidas
e números exatos; edição comercial não substitui a metadata gerada pelo servidor.

`configuracaoNcm` define seletores exatos de opções e, opcionalmente, quantidades exatas.
Equivalências documentadas abrangem opções explícitas por grupo e limites de contagem,
sem enumerar todas as combinações nem calcular classificação por peso. O servidor sela
composição/unidade/quantidades; a prévia compara receita analisada, pedido fechado e cadastro
atual. Mudança de ingrediente gera revisão de NCM pendente no ramo afetado, sem bloquear. Nome, preço e foto não alteram
a identidade física. `modoFiscal=UNIDADES_SEPARADAS` exige prova de mercadoria individual
por opção e discrimina quantidade/valor fotografados; base não discriminada exige revisão.
Exceção (23/11/2026): com uma única opção escolhida, ela é a mercadoria inteira da linha e
recebe todo o valor, inclusive o preço cobrado no principal; duas ou mais seguem bloqueadas.
APRESENTACAO integra valor, versão e justificativa ao principal, mas não é ingrediente alimentar
no seletor NCM. Embalagem vendida como mercadoria independente mantém classificação própria.

`receita-material.ts` sela também a composição transitiva das preparações, com ingredientes,
quantidades exatas, unidades, rendimento, modo de preparo e identidade material (marca/GTIN).
Normal e referência interna têm fotografia técnica própria gerada ao salvar; cenários mantêm
o selo por ramo. Pedidos novos guardam hashes materiais no snapshot fechado. Receita histórica
sem essa prova não é atualizada automaticamente para parecer confirmada. Ciclo, profundidade
excessiva ou identidade divergente impedem somente a prévia fiscal afetada. Preço, nome, foto,
custos e auditoria do insumo não entram no selo. Desde 23/11/2026 a resolução do NCM usa
`materiaisCorrespondem` (`ncm-configuracao.ts`): insumo simples, sem composição própria, é
conferido só pela identidade — trocar marca, marcas homologadas, EAN ou especificação não
bloqueia a emissão nem exige nova classificação. Incluir/retirar/trocar material e alterar a
receita de uma preparação geram revisão de NCM pendente, sem bloquear (ver o topo deste guia).
Limite conhecido: o selo da preparação embute o cadastro dos seus ingredientes, então marca
trocada **dentro** de uma preparação também gera revisão pendente. O selo gravado, a ativação da classificação e FCI não mudaram. O hash do lote inclui ComposicaoInsumo;
manutenção/propagação do grupo fiscal preserva também JSONB exato do grupo e seus cadastros.

A sincronização da classificação mantém as observações anteriores integralmente. Quando a
última nota automática já contém exatamente a mesma fundamentação, uma revisão de pendências
não repete esse texto: atualiza a referência da versão e registra novo histórico/eventos.
Fundamentação diferente continua gerando nota nova sujeita ao limite de 2000 caracteres;
excesso reverte a ativação inteira, sem truncar notas. Regressão no banco fictício local:
`testes/tributacao/ncm-aplicabilidade-integracao.test.ts`.

`baseSemIngredientesComprovada` somente declara ausência de ingredientes fixos fundamentada
na classificação configurada. Pedidos novos registram quais escolhas possuem composição física
comprovada; essa prova fiscal é separada de `estadoComposicao` do estoque, que permanece intacto.
Principal com composição fixa não admite a declaração. Uma base omitida não é presumida vazia,
e snapshots antigos sem prova própria não recebem confirmação retroativa. A prévia fotografa
somente os ramos escolhidos; salvar/ativar continua verificando todos os ramos abrangidos.

Regra de 18/12/2026 (`src/lib/tributacao/ncm-configuracao.ts`): produto sem ingredientes
próprios, com classificação simples e NCM único, mantém esse NCM quando o pedido comprova
base vazia e ficha de **todos** os sabores escolhidos (ex.: refrigerante cujo estoque baixa
pelo sabor). Não exige cenários nem a declaração acima; o aviso de revisão de NCM por sabor
continua aparecendo. Seguem bloqueando: sabor sem ficha, item sem escolha, produto sem NCM e
classificação por cenários sem a declaração. A conferência da aba Fiscal usa venda fictícia e
não alcança esta regra; só a prévia de um pedido real a exercita.

`receitaFiscalDocumentada` admite ficha de preparação própria externa ao cadastro de estoque:
ingredientes finais fixos e por uma escolha, identificados por insumo/unidade/quantidade, com
fontes e justificativa. Quantidade física admite nove casas exatas; quantidade comercial, kit e
limites do provedor mantêm suas precisões próprias. Não altera receitas, consumo ou preços/status.
Unidade/porção final podem diferir do estoque quando documentadas; o motor não inventa conversão.
O servidor sela a receita documentada, a identidade física do cadastro de origem e os materiais
transitivos. Pedido novo guarda fotografia fiscal própria da ficha vigente, por unidade fiscal;
contagem escolhida e quantidade do pedido são aplicadas uma vez. Pedido antigo sem essa prova ou
ramo cuja fórmula/cadastro mudou exige conferência localizada, sem reconstrução pela ficha atual.

KIT_COMPOSTO admite mercadorias comerciais configuradas e referência interna `INSUMO:<id>`
de insumo/preparação existente, com classificação própria, descrição, unidade, quantidade,
conversão documentada e peso de rateio. Não cria SKU nem estoque. Descrição versionada do
componente entra no documento, e o rateio conserva o total comercial. Referência interna
inativa, unidade alterada ou fórmula não comprovada bloqueia somente a operação afetada.

`fotografia-kit.ts` mantém política de componentes, quantidades, escolhas e pesos de rateio no
snapshot do pedido novo. A prévia exige política compatível e usa receitas fotografadas originais,
preservando o desempate de centavos do pedido. Alteração prospectiva do conteúdo/rateio bloqueia
o pedido afetado; ausência de prova histórica não é preenchida pela classificação atual. A versão
original é proveniência, não regra vigente aplicada ao cálculo. Kits aninhados sem contrato próprio
permanecem pendentes. Fotografias privadas de KIT/ficha fiscal são removidas do DTO comercial de
`obterPedido`, inclusive em históricos; a manutenção fiscal autorizada continua na sua camada.
Rollback dessas configurações usa nova versão fundamentada e prospectiva; não editar snapshots.
NCM base conclusivo invariável em todos os ramos/equivalências preenche `fiscal.ncm` do cadastro
real na ativação atual; seletores e fotografias permanecem obrigatórios. Cenários com NCMs
diferentes, prova baixa ou ausência de conclusão não recebem um código único artificial.
Regressão: `fotografia-kit.test.ts`, `ncm-configuracao.test.ts` e
`ncm-aplicabilidade-integracao.test.ts` (PostgreSQL local fictício, opt-in).

`src/lib/tributacao/lote-classificacao.ts` usa as variantes `salvarVersaoFiscalNaTransacao`,
`analisarImpactoFiscalNaTransacao` e `ativarVersaoFiscalNaTransacao`; os wrappers da interface
continuam funcionando. O lote autentica administrador/sessão reais dentro da transação,
adquire travas de acesso/estrutura/cadastro e confere hash exato do catálogo/versões/tabela.
Prévia executa todas as validações e reverte a transação integral; aplicação grava versões,
sincronização, auditoria e recibo conjuntamente. Reexecução exige mesma autoria/conteúdo
e estado posterior exato; divergência exige nova revisão prospectiva, sem apagar histórico.

`scripts/estrutura-fiscal-classificacao-catalogo.ts` aceita entrada privada
`{loteId,vigenciaInicio,registros:[{tipo,chave,versaoBase,dados,justificativa,fontes}]}`.
Admite CLASSIFICACAO/COMPLEMENTO/TABELA NCM, sem alterar perfil/regras, e confere todos
os códigos no arquivo integral oficial vigente. Preserva NCM anteriormente confirmado;
mudança individual desse código exige revisão própria. Flags: `--entrada=`, `--tabela-ncm=`,
`--usuario-id=`, `--saida=`; `--dry-run` é padrão. `--apply` exige `--hash-plano=`,
`--backup-comprovante=` e `CLASSIFICACAO_FISCAL_APLICACAO_AUTORIZADA=SIM`.
Planos/recibos usam comparação JSON canônica: ordem de chaves retornada pelo JSONB não provoca
falso conflito de replay; conteúdo e ordem de componentes permanecem conferidos. Teste SQL
positivo executa o CLI completo com CLASSIF/CMV/COMPLEMENTO/INSUMO/KIT/TABELA, dry-run revertido,
aplicação atômica e repetição sem novas versões/efeitos, exclusivamente no banco local fictício.
Executar com Node e condições `react-server`/carregador `tsx`, conexão explícita e sem
imprimir credenciais. Arquivos permanecem em `.tmp/fiscal`, protegidos e fora do Git.

O comprovante de backup exige verificação/autorização, SHA-256 e criação há até24h;
o operador confere o dump real e a identidade cluster/database/schema do alvo antes da CLI.
Plano é gravado antes da aplicação; falha posterior do arquivo de recibo informa aplicação
confirmada na auditoria, sem sugerir reenvio. Rollback usa nova versão prospectiva/alteração
auditada; não restaura dump sobre vendas novas, exclui versões ou reescreve documentos.
Nenhuma dessas operações transmite documento ou habilita autoemissão.

Testes de domínio: `testes/tributacao/ncm-aplicabilidade*`, `ncm-configuracao`,
`referencia-interna*` e `classificacao-catalogo-cli`; integrações SQL usam somente
`teste_estrutura_fiscal` local e schemas efêmeros. O caso comercial de alias inativo
permite somente COMPOSICAO com composição própria explícita; mercadoria avulsa e herança
de produto inativo continuam bloqueadas (`testes/vendas/pedidos-integracao.test.ts`).

`src/lib/tributacao/{tipos,validacao,motor,gtin,servico,pedidos,catalogo,heranca}.ts`
resolve classificações, grupos GF01–GF12, contexto/vigência, códigos, GTIN, Decimal,
complementos e kits no servidor. `VersaoEstruturaFiscal` e eventos guardam conteúdo/hash,
fontes, autoria, impacto e ativação prospectiva; revisão contábil posterior usa versões novas.
A central é `/financeiro/fiscal/cobertura`; `/vendas/fiscal/cobertura` tem redirect específico.
Produtos mantêm aba Fiscal; o pedido apresenta prévia, justificativas e histórico.
129 ativos sem código usam ID original: 17 classificações (11 NORMAL/6 configurações), nove com
regra, quatro com GTIN e cinco sem prova GTIN/SEM GTIN. Aptidão não significa homologação.

`src/lib/fiscal-saida/{servico,contrato,provedor}.ts` mantém DocumentoFiscalSaida e eventos
separados das notas recebidas. Snapshot `grazing.fiscal-saida` v2 contém pedido, destinatário,
parcelas, prévia/documento calculado e versões; v1 histórico não é reescrito nem enviado como v2.
Revisão fiscal é independente da comercial; rejeição/cancelamento certos permitem nova preparação.
Autorizado ou resultado incerto/pendente impede duplicidade de outra revisão.
Antes de solicitar e transmitir, conferir estado/revisão, documento externo Takeat e cálculo
vigente por hash canônico; payload/hash originais continuam preservados. Não gera faturamento.

O adaptador real `brasil-nfe.ts` é registrado condicionalmente com configuração privada;
`brasil-nfe-contrato.ts`, `brasil-nfe-destinatario.ts` e `brasil-nfe-impostos.ts` traduzem
55/65 sem delegar cálculo ao provedor. GTIN ausente bloqueia a linha; SEM GTIN é declaração
explícita, nunca fallback automático. Não herdar GTIN da embalagem de compra para fracionado.
Perfil 2026 preparado mantém Takeat; envio/cancelamento reais e troca de emissor exigem
autorização explícita e guardas do servidor. Autoemissão permanece fora da autorização atual.

Brasil NFe não garante idempotência de envio por identificador: NAO_ENCONTRADO após tentativa
incerta vai para PENDENTE_CONFERENCIA. Lease vencido retoma consulta; não reenviar cegamente.
AUTORIZADO/CANCELADO resistem a consulta, timeout e retorno regressivo/divergente, auditado.
Identidade confirmada não é substituída; campos vazios podem ser enriquecidos. `protocolo` é
autorização; `protocoloCancelamento` é evento aceito. Cancelamento comercial/estorno não cancela nota.
[Consulta](https://www.brasilnfe.com.br/api/consultas), [eventos](https://www.brasilnfe.com.br/api/eventos-nf-e-nfc-e).

Homologação parcial: identidade/CRT 1, certificado e prévias; fixture 55 rejeitada com 209 por IE
inválida, sem autorização. Correção externa da IE aguarda autorização; CSC 65 e NFS-e pendentes.
LP 2027 é rascunho; IRPJ/CSLL somente segregam receitas, sem apurar débito. Distribuição/aceite
NFS-e não comprovam emissão. [Operação](../features/estrutura-fiscal/OPERACAO.md),
[Brasil NFe](../features/estrutura-fiscal/BRASIL_NFE.md), [SPEC](../features/estrutura-fiscal/SPEC.md).

`scripts/processar-fiscal-saida.ts`: até 20 unidades/chamada, sem agenda/autoemissão habilitadas.
XML/PDF protegidos no banco; download exige sessão/permissão. Smoke não transmite notas reais.
Testes: `testes/tributacao`, `testes/vendas/brasil-nfe-*`, `fiscal-saida-integracao.test.ts`.
Opt-in usa banco local fictício/schema isolado; publicação/carga/homologação exigem [evidência](../features/estrutura-fiscal/TASKS.md).

## Referências

[Dashboard Fiscal](../features/fiscal-dashboard-financeiro/README.md): fontes oficiais,
competência, ambientes separados, pendências e limites de reconciliação. O painel
exige `financeiro.fiscal.painel`; Despesas usa somente leitura do diário SEFAZ
e das NFS-e existentes do tomador, separadas por ambiente e data de emissão.
O período reutiliza `FiltroPeriodo` do DRE. As abas de Últimos documentos incluem
NF entrada, NFC entrada, NF saída e NFS entrada. `/financeiro/fiscal/configuracoes`
reúne numeração e certificado; `/numeracao` redireciona. Empresa/classificação/regras/
homologação saem do menu, com rotas e controles da emissão preservados. Certificado
mantém permissões `configuracoes.loja` e exigência de administrador para edição/exclusão.
Total/data ausentes não viram estimativas do pedido ou timestamp interno.
A configuração da emissão é uma fonte opcional, detectada por
`src/lib/fiscal-dashboard/configuracao-opcional.ts`, sem dependência de model
Prisma ou migration Brasil NFe na publicação isolada do dashboard.

[Deploy e certificado](../contexto/deploy.md), [Financeiro](financeiro.md), [Estoque](estoque.md), [histórico](../historico/README.md).

## Categoria de cada item de estoque

O aceite e `confirmarConciliacaoNotaAction` resolvem a categoria financeira no insumo
por `resolverCategoriaCompraInsumo`, com padrão CMV para cadastros sem classificação.
Cada parcela conserva o rateio existente e recebe a mesma categoria resolvida; o item
da nota guarda essa categoria como referência da conciliação. Categorias inativas,
excluídas ou de receita não são aceitas. Uso e consumo permite também despesas em CMV;
sua categoria é escolhida diretamente no item, sem entrada em estoque. Não executar
manifestação real para validar classificação. Regressão: `testes/insumos/categoria-financeira.test.ts`,
`testes/notas-fiscais/aceite.test.ts` e `custos-integracao.test.ts` (schema temporário).

## Aceite, recusa e reversão local

Somente Aceitar nota permite a integração; `confirmarConciliacaoNotaAction` exige confirmação registrada e bloqueia compras já canceladas. A recusa de nota ainda pendente não gera estoque nem financeiro. Se existirem efeitos locais, `manifestarAction` exige a prévia do cancelamento integral; a coordenação fiscal não retém travas de linhas durante o envio. O resultado externo persiste independentemente da reversão: uma falha local pode ser retomada com o evento registrado, sem reenvio. Cancelar a compra pelo Financeiro não cancela a NF-e do fornecedor. Detalhes em [Cancelamento de compra](../features/cancelamento-compra/SPEC.md).

## Destinatário pela cobrança do pedido — 17/10/2026

Pedidos novos fotografam a identidade do titular na cobrança selecionada, inclusive quando difere do cliente comprador. `cliente-cobranca.ts`, `tributacao/pedidos.ts` e `brasil-nfe-destinatario.ts` usam CPF/CNPJ, nome/razão social e IE desse snapshot, sem completar lacunas com documentos do comprador. Inscrição Municipal permanece disponível na cobrança e no payload, sem inventar um campo externo do provedor. Snapshots antigos sem identidade própria mantêm a leitura compatível. Editar um pedido incrementa a revisão e não reescreve documentos fiscais já preparados ou autorizados. Não houve transmissão fiscal real para validar esta mudança.


## Manutenção simples — 22/10/2026

O fluxo operacional mantém as telas anteriores e um botão Salvar. `tributacao/edicao-simples.ts` aplica versões e audita na transação; `campos-simples.ts` projeta os valores efetivos. Grupos não possuem NCM. Origem herdada exige escolha explícita, e a ausência do campo novo preserva a origem individual. Renomear/inativar grupo sem alterar impostos não aplica regra nova. Produtos/complementos integrados e kits conservam a representação existente. Os quatro blocos de Configurações compõem os serviços anteriores, com suas permissões. Ver [contrato atual](../features/fiscal-unificado/README.md); descrições anteriores do editor técnico não representam o fluxo normal.

## Parcelamento de uma compra no cartão

`parcelaCartao` é o ordinal da duplicata na compra, não a quantidade de vezes. A ação
explícita Dividir em parcelas em `notas-fiscais/parcelas-nota.tsx` usa
`src/lib/notas-fiscais/parcelamento-cartao.ts` para dividir o valor em centavos e
calcular vencimentos mensais pela data da compra e configuração do cartão. A primeira
duplicata conserva sua identidade; as seguintes são novas. O rascunho só é persistido
no aceite ou ao salvar a correção da nota aceita. Não reinterpretar ordinais históricos
em lote como quantidade de parcelas.

Aceite e revisão usam `ratearItensPorDuplicatas` em `custos.ts`: o total de cada item
e a soma de cada duplicata fecham em centavos para a conciliação da fatura. Aceites
parciais e inclusão de itens novos preservam os títulos anteriores e distribuem o
saldo. Corrigir apenas pagamento, recebimento ou insumo conserva rateios históricos.
Alterações explícitas de valores ou estrutura de parcelas recalculam o rateio;
títulos pagos ou vinculados continuam protegidos. Permissões, trava, versão, auditoria
e replay permanecem no fluxo de `correcao-nota.ts`. Itens repetidos no aceite são
rejeitados antes da transação para impedir efeitos duplicados.

Regressões em `testes/notas-fiscais/parcelamento-cartao.test.ts`,
`parcelas-interface.test.tsx`, `rateio-parcelas.test.ts`, `acoes.test.ts` e
`custos-integracao.test.ts`. A prévia `testes/visual/parcelamento-cartao.html` usa
dados sintéticos; as capturas permanecem Em revisão.

## Versão da configuração, habilitação e código 999 — 14/12/2026

- `ConfiguracaoBrasilNfe.versao` sobe tanto ao substituir credenciais quanto a cada diagnóstico (`validarConexaoBrasilNfe`). Só a troca de credenciais muda a conta do emissor. Por isso a habilitação manual e a autorização de uma nota valem enquanto a versão registrada estiver entre a última `CREDENCIAIS_SUBSTITUIDAS` (`versaoCredenciaisBrasilNfe`, em `configuracao.ts`) e a versão atual, com o mesmo `emitenteHash` (`versaoConfiguracaoVigenteBrasilNfe`, em `operacional-dominio.ts`). Antes, um diagnóstico pelo botão da integração suspendia toda a emissão e bloqueava a consulta das notas em conferência.
- Trocar token/UserToken ou alterar os dados do emitente continua invalidando a habilitação e exige nova aprovação. Sem evento de credenciais legível, a regra exige a versão exata.
- Código 999 na **consulta**, com tentativa única, sem protocolo, não emitida e emitente comprovado, vira `REJEITADO` e libera nova emissão (`resposta-fiscal.ts`). No retorno direto do envio, 999 segue em conferência.
- Testes: `brasilnfe-operacional-dominio`, `brasilnfe-configuracao-integracao` (opt-in `BRASILNFE_BANCO_TESTE=1`, banco local `teste_*`), `brasilnfe-recuperacao-rejeicao`.

## XML do evento de cancelamento — 15/12/2026

- O retorno do cancelamento traz só o protocolo. `completarArquivosAposCancelamento` (`arquivos-autorizados.ts`) busca e arquiva o XML do evento logo após a confirmação e também ao consultar uma nota cancelada. Falha de download preserva o cancelamento e mostra aviso; nunca repete a solicitação.
- Cancelada sem esse arquivo mostra **Obter XML do cancelamento** no bloco Fiscal do pedido (exige `financeiro.fiscal.emissao/editar`). Com ele, o pedido oferece **XML do cancelamento** e o ZIP do painel inclui o evento.

## Sabor sem tratamento próprio e avisos na ficha fiscal — 17/12/2026

O Refrigerante 200ml ficou com a aba Fiscal completa e ainda assim a nota seria bloqueada: os
sabores não tinham versão `COMPLEMENTO`, que nenhuma tela publicada grava, e o CEST não estava na
tabela versionada, que é um recorte do catálogo consultado pelo seletor.

- `tributacao/motor.ts`: opção de Composição ou Opção **sem acréscimo** integra o produto mesmo
  sem versão `COMPLEMENTO`. Versão cadastrada continua prevalecendo. Opção cobrada, Adicional
  (inclusive Extras) e escolha sem `grupoTipo` fotografado no pedido continuam bloqueando.
  `sincronizacao-cadastro.ts` aceita o mesmo caso ao conferir NCM por sabor.
- `tributacao/impedimentos-ficha.ts` + `consultarImpedimentosFicha`: ao abrir, salvar ou trocar a
  operação, a ficha usa o motor da emissão com uma venda fictícia em memória e lista o que ainda
  impede a nota. É leitura: não grava nem transmite. Receita, NCM por escolha, kit, pagamento e
  presença dependem do pedido; lista vazia não substitui a prévia do pedido.
- Incluir CEST na tabela versionada ainda exige operação administrativa, sem tela.
