# Tipos de complemento e regra fiscal por tipo

Definição do responsável em 25/11/2026, para encerrar a dúvida "NCM do produto ou NCM da opção".
Domínios: [Vendas](../../modulos/vendas.md) e [Fiscal](../../modulos/fiscal.md).
Andamento: [TASKS](TASKS.md). Histórico da regra de NCM: [revisão de NCM](../revisao-ncm/SPEC.md).

## Regra

| Elemento | Escolha do cliente | Nome na nota | NCM |
| --- | --- | --- | --- |
| Produto | — | produto | do produto (aba Fiscal completa) |
| Variável (tamanho) | uma, opcional | produto + variável | não tem; vale o do produto |
| Complemento **Composição** | mais de um item | produto | não tem; vale o do produto |
| Complemento **Opção**, um item escolhido | um | produto + opção | da opção |
| Complemento **Opção**, mais de um item | dois ou mais | produto | da primeira opção escolhida |
| Complemento **Adicional** | produto ou item a mais | adicional | do adicional, em linha própria |

Exemplo de nome: "Torta artesanal grande palmito" = produto + variável + opção.

## Decisões de 25/11/2026

- ~~Opção aceita uma única escolha.~~ Substituída em 21/12/2026 (seção abaixo).
- **Composição nunca muda o NCM.** Os Grazing Espetinhos 24un e 48un têm NCM único 2106.90.90
  (o mesmo da Grazing para 2 Vegetariana), escolhido pelo responsável. Aplicado em produção em
  25/11/2026 por `scripts/estrutura-fiscal-espetinhos-ncm-unico.ts`: nova versão da classificação
  pelo serviço oficial, com os três sabores como equivalentes; backup prévio e ensaio desfeito
  antes da gravação. As seis combinações anteriores ficam no histórico da versão 4.
- **Todo Adicional sai em linha própria com NCM próprio**, inclusive os Extras.
- **Variável fica para uma etapa seguinte.** Tamanhos continuam como produtos separados.

## Implementado nesta etapa

- `src/lib/vendas/tipos-complemento.ts`: tipos gravados em `GrupoComplementoVenda.tipo`
  (`COMPOSICAO`, `OPCAO`, `COMPLEMENTAR`, `EXTRAS`) e o agrupamento do responsável
  (`COMPLEMENTAR` e `EXTRAS` são **Adicional**). Sem migration: a coluna já é texto.
- `OPCAO`: `validarGrupo` e `limitesEfetivos` (`dominio.ts`) respeitam os limites cadastrados;
  sem máximo, vale uma escolha. Composição e Opção são escolhas
  internas (`ehEscolhaInterna`) para receita, estoque e fotografia fiscal.
- Cadastro de complemento (`vendas/catalogo/catalogo-client.tsx`): o **Tipo** é o primeiro campo.
  Nomes das abas dessa etapa (Itens/Complementos) foram substituídos em 08/12/2026 pela lista única.
- Cadastro de produto (`vendas/produtos/produtos-client.tsx`): aba **Receita** (antes Composição);
  seção **Complementos** com a seleção separada por tipo e categoria; sem **Classificação**
  (a tela de produto só cria produto; itens nascem em Complementos) e sem **Unidade comercial**
  (o servidor grava sempre `UN`); **Slots de entrega** depois do tempo de preparo, com a
  explicação de que cada slot corresponde a 1/4 de uma caixa M.
- Aba Fiscal do produto (`components/fiscal/campos-classificacao.tsx`): produto com NCM por
  escolha mostra a lista de NCMs em vez da frase "NCM definido pela composição do produto".

## Mais de uma opção no mesmo produto — 21/12/2026

- Pedido do responsável (ex.: sanduíches com dois sabores). Com mais de uma opção, a nota tem uma
  linha com **só o nome do produto** e o **NCM da primeira opção escolhida**; valor e quantidade
  não são divididos. Com uma opção (mesmo repetida), continua produto + opção e o NCM dela.
- A regra vale para escolha fotografada como `OPCAO`. Pedido fotografado como Composição ou sem
  tipo mantém o tratamento anterior (`tributacao/motor.ts`).
- Primeira escolhida é a ordem do cliente, não a do cadastro: `escolhas-grupo.ts` mantém a ordem
  na tela, `ItemPedidoEntrada.ordemEscolhas` a preserva no rascunho (o JSONB reordena chaves) e
  `escolhasSnapshot` a grava. Sem a lista, vale a ordem das chaves recebidas; a MCP aceita o campo.
- Mínimo, máximo e repetição seguem o cadastro; Opção sem máximo aceita uma escolha.
- Se a primeira opção não tiver NCM, a nota bloqueia; o sistema não passa para a segunda.

## NCM do item no cadastro de Opção — 26/11/2026

- Coluna `OpcaoComplementoVenda.ncm` (migration `20261126090000_ncm_opcao_complemento`, que também
  passa a aceitar `OPCAO` na restrição de tipo do banco: até ela, salvar um complemento como
  Opção falhava em produção). Só o tipo Opção guarda NCM; `validarGrupo` exige 8 dígitos.
- No cadastro do complemento, cada item de uma Opção mostra **NCM do item** (`SeletorFiscal`).
  Somente administrador altera, conferido no servidor (`salvarGrupoVendaAction`).
- `src/lib/tributacao/ncm-opcao.ts`: ao salvar, cada produto que usa o complemento recebe nova
  versão da classificação (salvar → impacto → ativar) com um cenário por item
  (`UNIDADES_SEPARADAS`). Só o item com NCM informado é criado ou trocado; cenários de itens sem
  NCM no cadastro são preservados. Repetir o salvamento não cria versão.
- Salvar o produto (`salvarProdutoVendaAction`) repete a sincronização só para ele, em cada
  complemento Opção ativo vinculado: é o que cobre o vínculo novo. Sem mudança, não cria versão.
- Falha em um produto não desfaz o cadastro: vira aviso na tela. Casos: produto sem classificação,
  rascunho fiscal aberto, NCM configurado por outra regra de escolhas, código fora da tabela
  oficial, item ativo sem NCM (a nota bloqueia quando esse item é escolhido).

## Aba Fiscal do complemento e cadastro próprio dos itens — 09/12/2026

- Pedido do responsável: complementos do mesmo tipo seguem as mesmas regras; a Opção tem aba
  Fiscal própria só com o NCM, e o restante fiscal vem do produto principal.
- `vendas/catalogo/editor-complemento.tsx`: aba **Fiscal** com um campo de NCM por categoria do
  tipo Opção em que o complemento está (e para o vínculo novo). Fora de Opção, a aba explica
  de onde vem o NCM. O campo **NCM do item** no cadastro da categoria continua valendo.
- Servidor: `ProdutoEntrada.ncmOpcoes` e `novoVinculoComplemento.ncm` (`dominio.ts`), gravados em
  `salvarProduto` com revisão e auditoria da categoria. `salvarProdutoVendaAction` exige a
  permissão fiscal de NCM quando o valor muda e chama `sincronizarNcmDoComplementoOpcao`.
- Item de Composição ou Opção sem cadastro próprio: botão **Criar cadastro** na lista (Adicional
  fica de fora, porque o cadastro do item define a linha fiscal dele); `novoVinculoComplemento.opcaoId`
  faz o cadastro novo assumir o item existente, sem trocar identidade, preço, composição ou ordem.
- `configuracaoAceitaOpcao` (`tributacao/ncm-opcao.ts`): classificação com configuração de NCM
  vazia aceita os cenários da Opção; equivalência analisada só para a mesma categoria (um NCM
  para qualquer escolha) dá lugar ao NCM por opção quando todos os itens ativos têm NCM. Faltando
  algum, a equivalência continua valendo e o cadastro avisa.
- Produção: `scripts/complementos-opcao-cadastro-ncm.ts` deu cadastro próprio e foto aos dois
  itens de Quantidade de pães de queijo e gravou o NCM das Opções que estavam sem.

## Como o motor fiscal atende a regra

Os três tratamentos já existiam e passaram a ter nome no cadastro. Em 08/12/2026 o motor passou
a **exigir** a linha própria do Adicional (ver a seção seguinte).

- Composição: NCM do produto (`gruposEquivalentes` ou produto sem configuração), com revisão
  pendente quando aparece sabor novo.
- Opção: `configuracaoNcm.modoFiscal = "UNIDADES_SEPARADAS"`, uma linha por opção com o NCM do
  cenário. Desde 21/12/2026 não há rateio: ver a seção seguinte.
- Adicional: `ComportamentoFiscal.comportamento = "MERCADORIA"`, linha própria com a
  classificação do item. Em produção (leitura de 25/11/2026) os 38 Extras e os 21 itens de
  Bebidas/Empório já estão assim; 20 dos 21 têm NCM.

## Lista única, grupos de categorias e Adicional obrigatório na nota — 08/12/2026

- Vocabulário e tela: [Vendas](../../modulos/vendas.md#complementos--cadastro-e-substituições-por-vínculo).
  Grupo (Montagem, Upsell, Opções) › Categoria (Antepastos, Bebidas, Extras…, dona do Tipo) ›
  Complemento. Uma lista só, com filtro Todos/Composição/Opção/Adicional e coluna Tipo.
- Extras é Adicional também para o fiscal: a matriz fiscal do catálogo (`tributacao/catalogo.ts`, sugestão de comportamento das escolhas) e
  `scripts/estrutura-fiscal-implantacao.ts` sugerem `MERCADORIA` para `COMPLEMENTAR` e `EXTRAS`
  cobrados; a sugestão "integrado a analisar" deixou de existir.
- O snapshot da escolha leva `grupoTipo` até o motor (`tributacao/pedidos.ts`, `tipos.ts`).
  Em `tributacao/motor.ts`, escolha **cobrada** de categoria Adicional cujo tratamento fiscal
  não é `MERCADORIA` gera pendência e bloqueia a emissão, em vez de somar o valor ao produto.
  Adicional grátis e escolhas de Composição/Opção seguem como antes. Pedido antigo sem
  `grupoTipo` no snapshot mantém o comportamento anterior.
- Aceite: `testes/tributacao/motor.test.ts` e `catalogo.test.ts`; contrato visual em
  `testes/visual/complementos.spec.ts`.

## Fora desta etapa e decisões abertas

- **Torta artesanal e Suco integral**: convertidos para Opção em produção em 26/11/2026 por
  `scripts/complementos-torta-suco-opcao.ts` (serviço oficial do cadastro, backup e ensaio
  prévios). O NCM de cada item veio da classificação vigente; classificação, limites (já 1 por
  item) e prévias de pedidos reais não mudaram.
- **Variável**: entidade nova, sem NCM, que altera preço e entra no nome da nota.
- Nome na nota da Opção: hoje "produto — opção". Trocar o separador é decisão de apresentação.

## Riscos

- A classificação fiscal correta de cada produto continua sendo responsabilidade do
  responsável e do contador; o sistema aplica a regra cadastrada.

## Aceite

- `testes/vendas/tipos-complemento.test.ts` e `testes/vendas/interface.test.tsx`.
- Prévia isolada: `testes/visual/vendas.tsx`.
