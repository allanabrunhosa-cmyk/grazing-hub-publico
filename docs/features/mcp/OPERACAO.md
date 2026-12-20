# Operação do MCP financeiro

Implementação desta versão; publicação e evidências reais em [TASKS](TASKS.md).
O contrato aprovado está em [SPEC](SPEC.md). Este documento não autoriza deploy.

## Endereços e ambiente

- Gestão: `/configuracoes/integracoes/mcp`, entrada em Configurações → Integrações.
  iFood e outras integrações existentes permanecem em suas áreas anteriores.
- Recurso técnico: `https://grazinghub.com.br/api/mcp`, Streamable HTTP stateless.
  POST retorna JSON; GET/DELETE autenticados respondem 405 (sem sessão/SSE persistente).
- Descoberta: `/.well-known/oauth-protected-resource/api/mcp` (também na raiz),
  `/.well-known/oauth-authorization-server`.
- OAuth: `/oauth/iniciar` recebe a solicitação; `/oauth/autorizar` exibe consentimento;
  `/oauth/token` troca código por token. A gestão exige sessão/permissão do HUB;
  chamadas MCP exigem Bearer próprio. Cookie do HUB não autentica ferramentas.
- Node 22, PostgreSQL, Prisma e proxy atuais. Não requer outro servidor/subdomínio.
  SDK oficial `@modelcontextprotocol/sdk@1.32.1`, `@node-oauth/oauth2-server@5.3.0`
  e `zod@4.6.5`, versões fixadas no lockfile.
- Variáveis: `DATABASE_URL` e `AUTH_SECRET` existentes; `MCP_ORIGEM` opcional,
  padrão `https://grazinghub.com.br`. A origem precisa corresponder à allowlist
  HUB de `src/lib/hosts.ts`. HTTP local só fora de produção. Não usar host de
  pedidos/validades. Nunca versionar valores de credenciais.
- Renovação: migration aditiva `20261125130000_mcp_refresh_token` cria `McpRefreshToken` e a
  coluna opcional `McpToken.familia`. Tokens emitidos antes dela seguem até vencer, sem renovação.
- Duas migrations aditivas: `20261007120000_mcp_financeiro` cria tabelas, perfis e
  configuração **inativa**; `20261007121000_mcp_versao_identidade` vincula tokens
  à revisão de permissões. Ritual de backup/deploy em
  [deploy](../../contexto/deploy.md). Não usar `migrate dev` ou `db push`.

## Modelo e autorização

`McpCliente` identifica aplicação pública pré-cadastrada; `Usuario` continua sendo
a pessoa responsável. `McpPerfil` limita funções; `McpAutorizacao` vincula cliente,
usuário, perfil, loja singleton, escopos e restrições. `McpSolicitacaoOAuth`,
`McpCodigoOAuth`, `McpToken` e `McpRefreshToken` representam etapas distintas, não uma chave global.
`McpEvento` e `McpLimite` guardam apenas metadados técnicos e limites.

Administração exige `configuracoes.mcp` (`visualizar`/`editar`). Isso não concede
nenhuma permissão financeira. A identidade e as permissões atuais são relidas em
cada chamada e na execução da ferramenta. A empresa é a `ConfiguracaoLoja`
singleton existente: não há implementação paralela de tenants ou unidade fictícia.

Efetivo = permissão HUB atual ∩ perfil ∩ política ∩ escopos consentidos/token.
Tokens também carregam snapshot de restrições, versão da autorização, versão da
sessão e hash da revisão da identidade/perfil HUB. Desativação, exclusão, mudança
de identidade/acesso ou revogação impedem uso nas próximas chamadas. Alterações
do perfil HUB podem exigir novo consentimento mesmo quando não financeiras;
essa invalidação conservadora evita restaurar permissões silenciosamente.

Reduções do perfil MCP reduzem permanentemente o teto das autorizações existentes.
Reampliar o perfil não restaura esses escopos. Salvar política/restrições invalida
tokens e volta a PREPARADA; somente consentimento do responsável torna-a ATIVA.
Uma revisão do conteúdo apresentado é conferida ao consentir, evitando aceitar
uma política que mudou enquanto a tela estava aberta. Suspender uma autorização
invalida tokens; repreparar exige novo OAuth. Revogar é definitivo, preserva
histórico; reconexão requer outra autorização. Suspensão global bloqueia só MCP.

### Perfil de acesso da conexão — desde 22/11/2026

Cada conexão escolhe um **perfil central** (`PerfilAcesso`, os mesmos de Usuários e
permissões) e pode personalizá-lo com permissões extras ou vetos, como no cadastro de
usuário (`McpAutorizacao.perfilAcessoId` e `permissoesPersonalizadas`). Não existe
catálogo de perfis próprio do MCP. Perfil nulo significa "mesmo acesso do responsável",
que é o estado das conexões anteriores à migration `20261122120000_mcp_perfil_da_conexao`.

- O acesso efetivo é a **interseção** entre o responsável e o perfil da conexão
  (`intersectarAcessos` em `permissoes/catalogo.ts`): a conexão nunca excede a pessoa,
  nem com perfil Administrador ou permissão extra.
- A interseção vale nos escopos (`identidadeDaAutorizacao` em `mcp/servidor.ts`) e na
  sessão usada pelos serviços durante a execução (`getSession` com `autorizacaoId` no
  contexto de execução). Perfil e personalizações são relidos a cada chamada: reduzir o
  perfil central vale no token já emitido; ampliar não devolve o que não foi consentido.
- Salvar o perfil da conexão volta a situação para PREPARADA e exige novo consentimento.
  Perfil Administrador não aceita personalização; voltar a "mesmo do responsável" limpa-as.
- Um perfil central usado por conexão não revogada não pode ser excluído. Conexões
  revogadas apenas perdem o vínculo histórico.
- A gestão envia aos administradores do MCP a lista de perfis centrais e suas permissões,
  necessárias para a personalização.
- Escopo curto `hub:perfil` (`ESCOPO_PERFIL` em `mcp/politica.ts`, desde 23/11/2026): o
  cliente pede tudo o que o acesso da conexão permitir no momento do consentimento, sem
  listar as funções. Existe porque o endereço de autorização com todos os escopos passa
  de 8 mil caracteres e alguns clientes instalados (OpenBot no Windows) não o abrem.
  `escoposSolicitados` expande o pedido para o catálogo atual; consentimento, código e
  token guardam os escopos reais, então função criada depois exige nova autorização. Não
  é publicado em `scopes_supported` nem aceito como escopo de token.
- Restrições por contas/lançamentos saíram do formulário. Valores já gravados continuam
  aplicados e aparecem no detalhe da conexão; conexões novas nascem sem restrição.

Restrições por contas/lançamentos: `null` permite o conjunto do HUB; `[]` não
permite nenhum registro; lista permite somente IDs indicados (até 200 por lista).
Aplicam-se a detalhes, contagens e totais. Saldos bancários ficam indisponíveis sob
restrição por lançamento; fluxo omite saldo projetado nesse caso. Não há cache
compartilhado de resultados. Campos sensíveis não têm escopo nesta versão:
descrições livres, contrapartes, fornecedores, observações e dados bancários são
omitidos por seleção explícita da saída. IDs internos não são links públicos.

Contas de serviço são evolução futura: cliente e identidade já são entidades
separadas. Esta entrega exige pessoa válida em `Usuario`, não habilita
`client_credentials`, não cria usuário técnico nem oferece controle fictício.

## OAuth e conexão ao ChatGPT

Authorization Code + PKCE S256 obrigatório; a biblioteca gera códigos/tokens e
valida PKCE. Armazenamento somente de hashes SHA-256 de credenciais aleatórias.
Códigos são de uso único, válidos por 2 minutos; pedido de consentimento dura
10 minutos; access token dura 1 hora. Password grant, chave global e token em URL são
recusados. Emissor, `resource`/destinatário, prazo, escopos e autorização são validados.

### Renovação sem novo consentimento — desde 25/11/2026

Motivo: clientes instalados (OpenBot) caíam a cada hora, quando o access token vencia.
A troca do código passa a devolver também um **refresh token** (`PRAZOS_OAUTH` em
`mcp/oauth.ts`); `/oauth/token` aceita `grant_type=refresh_token` (`renovarTokenOAuth`)
e os metadados anunciam o grant.

- Validade de 30 dias **contados do último uso**: cada renovação emite novo par e novo
  prazo. A conexão só pede autorização de novo após 30 dias sem uso, ou nos casos abaixo.
- Uso único com rotação. `familia` liga os tokens nascidos do mesmo consentimento. Um
  refresh já trocado que reaparece depois de 60 s encerra a cadeia inteira (refresh e
  access tokens da família), registra `TOKEN_REUTILIZADO` e exige novo OAuth. Dentro dos
  60 s a repetição é tratada como reenvio do cliente (resposta perdida) e atendida; é a
  concessão consciente desta entrega, para não derrubar a conexão por falha de rede.
- A renovação repete a regra da chamada MCP (`credencialVigente` em `mcp/servidor.ts`):
  conexão ATIVA, mesma versão da autorização, mesma `sessaoVersao`, cliente e responsável
  ativos, MCP ligado, emissor e destinatário deste servidor. Suspender, revogar, salvar o
  perfil/política da conexão, novo consentimento, troca de senha ou desativação do
  responsável invalidam os refresh existentes sem etapa adicional.
- Nunca amplia: o token renovado carrega exatamente os escopos e restrições consentidos.
  `scope` na renovação é aceito por compatibilidade (clientes repetem o pedido original,
  inclusive `hub:perfil`) e ignorado. Reduções de permissão continuam valendo a cada
  chamada; função nova continua exigindo nova autorização.
- `resource` é opcional na renovação (o destinatário já está preso ao refresh); se vier,
  precisa ser o deste servidor. Outros parâmetros são recusados.
- Diferente do código de autorização, a renovação **não** compara `permissoesHash`: ele
  muda com qualquer edição do cadastro do responsável e derrubaria a conexão sem ganho,
  pois o acesso efetivo já é relido em toda chamada.
- Somente o hash SHA-256 é guardado. Refresh vencidos saem na limpeza oportunista.
  Auditoria: `TOKEN_EMITIDO` (consentimento), `TOKEN_RENOVADO`, `TOKEN_REUTILIZADO`.
- Conexões autorizadas antes desta entrega não têm refresh: autorizar mais uma vez.

A solicitação também aceita `ui_locales` opcional, preferência de idioma enviada
pelo ChatGPT. Tags BCP 47 são validadas pelo `Intl.getCanonicalLocales` do Node,
com até dez tags separadas por espaço e 256 caracteres. A interface continua em
português; a preferência não altera identidade, consentimento, escopos, callback,
PKCE ou destinatário. Não implica oferecer OpenID Connect/ID tokens. Outros
parâmetros não implementados continuam recusados. Definição do parâmetro:
[OpenID Connect Core, solicitação de autorização](https://openid.net/specs/openid-connect-core-1_0.html#AuthRequest).

Clientes são públicos, previamente cadastrados, com `client_id` UUID e sem segredo.
Não há DCR aberto nem leitura remota de metadados de clientes. Redirect HTTPS é
comparado exatamente com o cadastro; não deduzir callback de exemplos antigos.

Aplicativo instalado no computador (cliente nativo, RFC 8252 seção 7.3): desde
18/11/2026 o cadastro também aceita `http://127.0.0.1:<porta>/<caminho>`, somente
pelo IP literal e com porta declarada (`validarRedirectCliente`). Continuam
recusados `localhost`, `[::1]`, outras grafias do IP, HTTP para qualquer outro host
e esquemas próprios. A comparação segue exata, inclusive a porta: aplicativo que
sorteia a porta a cada login não é atendido. PKCE S256, cadastro prévio por
administrador e consentimento individual não mudam. A proteção passa a depender
também da máquina de quem conecta: usar apenas em computadores de confiança.

1. Após publicação autorizada, abrir a criação de servidor MCP personalizado no
   ChatGPT conforme sua conta/workspace e selecionar OAuth. A disponibilidade
   depende do plano e da política do workspace.
2. Copiar o callback **exato informado pelo cliente**. Cadastrar aplicação no HUB,
   informar o ID gerado no cliente e preparar política para o responsável.
3. Ativar MCP, executar diagnóstico e iniciar OAuth pelo ChatGPT. Entrar com a
   identidade HUB, conferir cliente/destino/funções/restrições e consentir.
4. Pedir uma consulta real e confrontar filtros/resultado com o HUB e o histórico.
   Só essa etapa comprova conexão pelo ChatGPT. Nome “ChatGPT”, URL cadastrada,
   diagnóstico e cliente sintético não comprovam homologação externa.

Consultar as [fontes oficiais datadas na SPEC](SPEC.md#fontes-oficiais-consultadas-em-07102026)
se o cliente alterar telas ou exigências. Não inserir segredos em URLs, capturas,
logs ou prompts. Nenhum MCP externo é necessário para desenvolver/testar localmente.

## Ferramentas e semântica financeira

Catálogo único `src/lib/mcp/catalogo.ts`, usado por SDK, UI e política.

| Ferramenta | Escopo | Permissão HUB de visualizar |
| --- | --- | --- |
| `financeiro_dre` | `financeiro:dre:ler` | `financeiro.dre` |
| `financeiro_fluxo_caixa` | `financeiro:fluxo:ler` | `financeiro.fluxo` |
| `financeiro_saldos` | `financeiro:saldos:ler` | `financeiro.bancario` |
| `financeiro_lancamentos` | `financeiro:lancamentos:ler` | `financeiro.movimentacoes` |
| `financeiro_contas` | `financeiro:contas:ler` | `financeiro.baixas` e `financeiro.movimentacoes` |
| `financeiro_plano_contas` | `financeiro:plano:ler` | `financeiro.plano` |

Financeiro gerencial permite as três primeiras, consolidadas. Financeiro detalhado
permite as seis, sujeito à pessoa/política/consentimento. Perfis personalizados
selecionam somente esses escopos implementados. Ferramentas futuras exigem escopo
explícito e nova autorização; não existe “liberar sistema inteiro”.

`fontes-relatorios.ts` compartilha carregamento com telas DRE/fluxo; os cálculos
continuam em `calcularDre.ts`, `fluxoCaixa.ts`, `saldos-iniciais.ts`,
`competencia-pedidos.ts` e `faturas/relatorios.ts`. A projeção de faturas também
alimenta lançamentos e contas: pagamento parcial vira realizado + saldo pendente,
com referência ao título original. Não somar partes projetadas de novo ao original.
Cancelados não entram, como nas telas. DRE distingue caixa/competência; fluxo
separa realizado/previsto; contas usa vencimento; lançamentos permite competência,
vencimento ou pagamento. Saldos usa movimentações bancárias realizadas e bases
iniciais existentes. Não altera baixa, conciliação, importação ou valor persistido.

Saída estruturada contém estado OK/VAZIO/INDISPONIVEL, empresa, moeda BRL, fuso da
loja, instante de geração, regime, filtros e limitações. Valores monetários são
strings com duas casas, com agregação em centavos e recusa fora de precisão segura.
Erro não vira zero. Pagamentos de fatura sem classificação são sinalizados no fluxo;
DRE informa a exclusão sem inventar indicador de completude.

### Atendimento pelo MCP — desde 02/12/2026

O Atendimento é outro serviço, com banco próprio ([contexto](../../contexto/atendimento.md)).
As funções `atendimento_*` (`registro-atendimento.ts`, `mcp/atendimento.ts`) repassam a
chamada a ele em nome do responsável pela conexão. Consultas:

| Função | Rota do Atendimento | Permissão HUB de visualizar |
| --- | --- | --- |
| `atendimento_conversas` | `/conversas` | `crm` |
| `atendimento_mensagens` | `/historico` | `crm.atendimento.mensagens` |
| `atendimento_contatos` | `/contatos`, `/contato` | `crm.atendimento.contatos` |
| `atendimento_negocios` | `/pipeline` | `crm.atendimento.pipeline` |
| `atendimento_agenda` | `/agenda` | `crm.atendimento.agenda` |
| `atendimento_atividades` | `/atividades` | `crm.atendimento.atividades` |
| `atendimento_situacao` | `/status`, `/equipe` | `crm` |
| `atendimento_modelos` | `/modelos` | `crm.atendimento.modelos` |
| `atendimento_mensagem_estado` | `/mensagens/estado` | `crm.atendimento.mensagens` |

- `src/lib/atendimento/leitura-delegada.ts` grava em `AtendimentoAcessoDelegado` o hash de
  um token aleatório válido por 60 s, chama `https://atendimento.grazinghub.com.br` com
  `Authorization: Bearer` e apaga a linha ao terminar. A gravação usa `bancoPrincipal`, fora
  da transação somente leitura da chamada, para o outro serviço enxergar a linha.
- O Atendimento confere o hash na view `atendimento_integracao.acesso_delegado` (migration
  `20261202120000_atendimento_acesso_delegado`, que só cria view e grant onde o esquema e o
  papel da integração existem), relê a identidade do usuário no HUB e aplica as permissões
  dele. Com token de leitura aceita apenas `GET` numa lista fechada de rotas; qualquer outra
  chamada responde `403 ACESSO_DELEGADO_SOMENTE_LEITURA`. A lista existe nos dois
  repositórios e muda junto.
- O HUB confere a permissão central com o acesso da conexão (interseção de sempre); o
  Atendimento confere com as permissões do responsável. O responsável precisa já ter
  entrado no Atendimento (vínculo local); sem isso a função responde 403 com essa orientação.
- Conversas trazem dados pessoais de clientes (nome, telefone, mensagens). Texto de cliente
  é dado, nunca instrução para a conexão.
- A consulta dura até 8 s e ocorre dentro da transação da chamada MCP, que segura a trava
  `gestao-acessos`; resposta acima de 480 KB é recusada como volume excedido.
- Testes nunca chamam o serviço publicado: `multimodulo.test.ts` substitui `lerAtendimento`
  e `testes/mcp/atendimento.test.ts` substitui `fetch`.
- Conexão já autorizada não ganha as funções novas sozinha: é preciso autorizar de novo.

#### Escrita no Atendimento — desde 04/12/2026

Decisão do responsável: a conexão passa a atender. Onze funções, todas **sem revisão humana
no HUB** (revisar cada mensagem inviabilizaria o atendimento):

| Função | Pedido ao Atendimento | Permissão HUB |
| --- | --- | --- |
| `atendimento_conversa_acao` | `POST /conversa/{id}/acao` (assumir, transferir, pausar, encerrar, reabrir, devolver à agente) | `crm` editar |
| `atendimento_conversa_nota` | idem, ação `nota` | `crm.atendimento.notas` adicionar |
| `atendimento_conversa_etiquetas` | idem, ação `etiquetas` | `crm.atendimento.etiquetas` editar |
| `atendimento_mensagem_enviar` | `POST /mensagens/envio` (texto ou modelo aprovado) | `crm.atendimento.mensagens` adicionar |
| `atendimento_mensagem_tentar_novamente` | `POST /mensagens/tentar-novamente` | `crm.atendimento.mensagens` adicionar |
| `atendimento_contato_criar` / `_editar` | `POST /contatos/criar`, `PUT /contatos/editar` | `crm.atendimento.contatos` |
| `atendimento_contato_iniciar_conversa` | `POST /contatos/iniciar-conversa` | `crm.atendimento.conversas` adicionar |
| `atendimento_negocio_salvar` | `POST /pipeline` | `crm.atendimento.pipeline` editar |
| `atendimento_compromisso_salvar` | `PUT /agenda` | `crm.atendimento.agenda` editar |
| `atendimento_lembrete` | `POST /conversa/{id}/lembrete` | `crm.atendimento.lembretes` editar |

- **Identidade.** A conexão não tem usuário próprio: age como o responsável que a autorizou.
  Mensagem de texto chega ao cliente assinada com o **nome desse usuário**, e conversa
  assumida, notas e auditoria ficam no nome dele. Para separar a IA das pessoas, a conexão
  deve ser autorizada por um usuário dedicado do HUB (perfil só com o Atendimento), que
  precisa entrar no Atendimento uma vez (vínculo local).
- **Efeito enfileirado.** O adaptador só enfileira (`efeito-externo.ts`); o pedido sai depois
  do commit da operação, uma única vez (`mcp/atendimento-efeitos.ts`). A idempotência enviada
  ao Atendimento deriva do identificador da operação. Recusa do serviço vira `FALHOU` com
  motivo fixo; falha de rede, prazo ou erro interno vira `INCERTO`, sem reenvio: conferir com
  `atendimento_mensagens` ou `atendimento_mensagem_estado` antes de repetir.
- **Token de escrita.** `escreverAtendimento` grava em `AtendimentoAcessoDelegado.pedidoHash`
  o SHA-256 de método, rota e corpo. O Atendimento lê esse hash pela view
  `atendimento_integracao.acesso_delegado_escrita` (migration
  `20261204120000_atendimento_escrita_delegada`) e só executa o pedido idêntico, numa lista
  fechada de rotas igual nos dois repositórios. Token de leitura (`pedidoHash` nulo) nunca
  aparece nessa view.
- **Regras do Atendimento continuam.** Texto livre exige conversa assumida e cliente que
  escreveu nas últimas 24 h; fora disso, só modelo aprovado. Versão da conversa, modo do
  serviço, fase do chat e permissões do responsável são conferidos lá.
- **Fora:** anexos, rascunhos, modelos (criar/excluir/sincronizar), atalhos, configurações,
  controle e conhecimento da agente, dúvidas ao consultor.
- Sucesso em `atendimento_mensagem_enviar` significa mensagem **aceita na fila**; a entrega
  é confirmada depois pela Meta.

### Notas fiscais recebidas pelo MCP — desde 03/12/2026

A conexão executa as mesmas ações da tela de Notas fiscais, com as permissões do responsável
(`notas`, `notas.manifestar` e, na conciliação de emitente, `fornecedores`):

| Função | O que faz | Aprovação humana |
| --- | --- | --- |
| `notas_recebidas_consultar`, `notas_detalhar`, `notas_fornecedor_previa` | lista, detalhe (manifestações, itens, parcelas, revisões) e conferência do emitente | não (consulta) |
| `notas_preparar_itens` | lê itens e parcelas do XML já armazenado, como abrir a nota na tela | não (só banco local) |
| `notas_buscar_sefaz` | agenda a busca na fila do servidor; não consulta a SEFAZ na chamada | não |
| `notas_manifestar` | ciência, desconhecimento ou operação não realizada na SEFAZ; recusa de nota já aceita exige `reversao.motivo` | **não** (envio direto) |
| `notas_aceitar` | confirmação da operação na SEFAZ + conciliação de estoque e financeiro | **não** (execução direta) |
| `notas_corrigir_aceita`, `notas_tratar_outra_operacao`, `notas_conciliar_fornecedor` | correção local, devolução/ignorar/reabrir, vínculo do emitente | **não** (execução direta) |
| `notas_importar_chave` | importa pela chave de 44 dígitos consultando a SEFAZ | **não** (execução direta) |

**NFS-e pela conexão — 10/12/2026.** `nfse_decidir` (recurso `financeiro.nfse`, ação
`editar`) aceita ou recusa a nota de serviço pendente e altera o destino financeiro da
aceita ainda não lançada, chamando `decidirNfse` (`src/lib/nfse/situacao.ts`), a mesma
regra de `/api/nfse/situacao`. É decisão local, sem órgão externo, e executa direto
`{ chave, dados }`, sem revisão no HUB. Aceitar exige `destinoFinanceiro`; com
`FINANCEIRO` a despesa continua sendo lançada na tela. `nfse_consultar` passou a devolver
`numero`, `destinoFinanceiro`, `dataVencimento` e `lancada`, aceita o filtro `status` e,
para a conexão que consentiu `nfse_decidir`, o nome do prestador pessoa jurídica (CNPJ e
descrição do serviço seguem dependendo de "Detalhes do financeiro"). Função nova:
conexões existentes precisam ser reautorizadas.

Desde 11/12/2026, `nfse_lancar_despesa` (`financeiro.nfse` com edição e
`financeiro.movimentacoes` com inclusão, como a tela) chama `lancarNfse`
(`src/lib/nfse/servico.ts`): nota aceita com destino financeiro vira despesa em título
único ou em parcelas, com a mesma validação de soma, cartão e vínculo a despesa recorrente
pendente. Também executa direto, sem revisão no HUB, por pedido do responsável. A correção
de nota já lançada continua só na tela.

**Notas sem revisão humana.** Por decisão do responsável em 03/12/2026, nenhuma função
`notas_*` passa pela página de revisão: a chamada `{ chave, dados }` valida, enfileira e
executa logo após o commit. Continuam valendo permissões, travas e validações da tela, execução
única por chave e auditoria. Aceite, correção e recusa de nota já aceita (`reversao.motivo`)
alteram estoque e financeiro sem revisão. Voltar a exigir revisão em uma função é passar
`true` no último argumento de `posAprovacao` em `registro-notas.ts`; o caminho
`PREPARAR`/aprovação/`EXECUTAR` descrito abaixo continua implementado para esse caso.

**Efeito após aprovação** (`src/lib/mcp/efeito-externo.ts`, tabela `McpEfeitoExterno`). A prévia
do MCP roda o adaptador em savepoint revertido na proposta, na aprovação e de novo na execução;
uma ação que fala com a SEFAZ não pode rodar ali. Por isso o adaptador dessas funções
(`posAprovacao` em `registro-notas.ts`) apenas valida o que já é conhecido e **enfileira** uma
linha na mesma transação do recibo de idempotência. Depois do commit do `EXECUTAR`
(hoje, da chamada única):

1. a linha é reivindicada de forma atômica (`PENDENTE` → `EXECUTANDO`): chamadas simultâneas
   ou repetidas nunca enviam duas vezes;
2. conexão, sessão e consentimento são relidos por `permitirEfeitoPendenteMcp`; se mudaram,
   nada é enviado;
3. roda a própria server action da tela (`notas-efeitos.ts`) com a identidade da conexão e
   **sem** transação do MCP (`comContextoExecucao` sem `banco`), preservando travas,
   transações independentes e histórico fiscal da tela;
4. o desfecho real (`CONCLUIDO`, `FALHOU` ou `INCERTO`, com mensagem e protocolo) substitui o
   resultado guardado da operação; repetir a mesma chave devolve esse desfecho. A entrada é
   apagada ao concluir e há evento de auditoria `EFEITO_EXTERNO`.

Não há reenvio automático. `INCERTO` (erro inesperado ou execução presa há mais de cinco
minutos) pede conferência com `notas_detalhar` antes de nova proposta; `FALHOU` consome a
chave e exige proposta nova. Rejeição da SEFAZ aparece como `FALHOU` com o motivo devolvido.

Fora do MCP: importação de XML por arquivo e exportação de XML em lote (arquivos), e todo o
fiscal de saída (emissão, cancelamento e inutilização de notas de venda).

Testes nunca alcançam a SEFAZ: `testes/mcp/efeito-externo.test.ts`, `testes/mcp/notas.test.ts`
e o caso de manifestação em `testes/mcp/multimodulo.test.ts` simulam o envio.

### RH pelo MCP — desde 03/12/2026

A conexão executa as consultas e as ações das telas de `/rh` (`registro-rh.ts`, `rh.ts`,
`rh-efeitos.ts`), com as permissões `rh.*` do responsável:

| Área | Consulta | Ações |
| --- | --- | --- |
| Colaboradores e cargos | `rh_colaboradores`, `rh_colaborador_dados` | `rh_cargo_salvar`, `rh_colaborador_salvar` |
| Admissões | `rh_admissoes` (quadro ou detalhe) | abrir, reenviar link, salvar dados, remover arquivo, enviar cadastro, dispensar ASO, atualizar vaga, concluir, cancelar |
| Escalas | `rh_escala`, `rh_escala_previa` | gerar, salvar regra, ajustar dia |
| Folgas e banco de horas | `rh_folgas` | feriado (salvar/remover), ausência (registrar/remover), folga (pedir/decidir/cancelar), banco de horas, crédito de feriado |
| Desligamentos | `rh_desligamentos` (quadro ou detalhe) | abrir, condições, valores, pedido ao contador, avançar etapa, cancelar, reabrir, remover anexo, criar/revogar entrega |
| Plantão | `rh_plantao` | freelancer, salvar/confirmar quadro, reabrir, pagar |
| Configurações | `rh_configuracao` | `rh_configuracao_salvar` |

- Toda escrita é efeito enfileirado: roda a server action da tela depois do commit, uma vez,
  como nas notas. Conclusão de admissão e avanço de etapa usam o identificador da operação do
  MCP como `operacaoId` de idempotência do RH.
- Pedem revisão humana as ações sem volta ou que alcançam outra pessoa: abrir, concluir e
  cancelar admissão, reenviar link, dispensar ASO, remover arquivo/anexo/feriado/ausência,
  gerar escala, todo passo de desligamento que muda etapa, acesso ou entrega, reabrir e pagar
  plantão e salvar configurações. As demais executam direto (lista em `testes/mcp/rh.test.ts`).
- Link público de admissão e de rescisão é credencial: segue por e-mail ao destinatário e
  **nunca** volta para a conexão nem fica no resultado guardado. Sem e-mail, o RH entrega o
  link pela tela.
- Consultas rodam em transação somente leitura: `consultarAdmissoes` e
  `consultarDesligamentos` são chamadas com `{ manutencao: false }` (sem anonimizar vencidas
  nem cortar acessos vencidos, que continuam a cargo da tela).
- Dados pessoais do candidato só aparecem com `rh.colaboradores.dados`; ASO, com
  `rh.admissoes.saude`. Conexão com restrição financeira de registros não acessa o RH.
- Fora do MCP: upload e leitura de arquivos (documentos, ASO, assinaturas, anexos, recibo em
  PDF, pacote da contabilidade) e as páginas públicas do candidato e do recibo.

### Opções por conexão do financeiro — desde 08/12/2026

Duas colunas de `McpAutorizacao`, desligadas por padrão e alteradas só por perfil de
sistema Administrador (`alterarAdministracaoMcp`, operações `autoaprovacao` e
`detalhes`; a permissão de gestão do MCP não basta). Não incrementam `versao`: valem
na chamada seguinte, sem novo consentimento. Tela: Configurações → Integrações → MCP →
conexão → seções "Autoaprovação do financeiro" e "Detalhes do financeiro".
`conexao_contexto` devolve `autoaprovacaoFinanceiro`, `detalhesFinanceiros` e, por
capacidade, `confirmacaoHumanaDispensada`.

- **Autoaprovação do financeiro** (`autoaprovacaoFinanceiro`, `autoaprovacaoLimite`).
  Lista fixa em `src/lib/mcp/autoaprovacao-lista.ts` (14 ações de baixa, estorno,
  exclusão, extrato e faturas). Ligada, a etapa PREPARAR dessas ações executa na mesma
  transação Serializable da prévia (`operacoes.ts` → `decidirAutoaprovacao`), grava
  `McpOperacao` já EXECUTADA, uma linha em `McpAutoaprovacao` (conexão, ferramenta, ids,
  valor, limite, motivo, estado antes/depois sem textos livres) e o evento
  `NEGOCIO_AUTOAPROVADO`. `motivo` (5–500) é obrigatório: sem ele a chamada é recusada
  com 400. Valor acima do limite ou indeterminado (`valorDaOperacao` devolve `null`)
  volta à proposta com revisão humana. Fora da lista nada muda: saldo inicial, pagar,
  reverter pagamento e cancelar fatura e exclusão de categoria sempre pedem aprovação.
  Registro consultável na visão do servidor ("Execuções sem revisão humana"), com filtro
  por conexão e período. Ao acrescentar ação à lista, confirmar que existe ação inversa
  e que `valorDaOperacao` enxerga o montante.
- **Autoaprovação de pedidos do Site** (`autoaprovacaoPedidosSite`, desde 19/12/2026;
  operação `autoaprovacaoPedidos`, seção própria na conexão). Lista fixa
  `AUTOAPROVAVEIS_PEDIDOS_SITE`, só com `pedidos_confirmar`. Ligada, a etapa PREPARAR
  confirma na mesma transação da prévia o orçamento cujo canal é o Site
  (`apresentacaoCanalVenda`) e que traz o número do pedido no site
  (`pendenciaNumeroCanal`): `numeroDoOrcamentoDoSite` lê o orçamento antes e
  `conferirPedidoDoSiteConfirmado` confere o pedido gravado depois, desfazendo tudo se
  divergir. Sem motivo e sem limite de valor (`McpAutoaprovacao.limite` fica 0 e a tela
  mostra "sem limite"); o registro guarda o total e o estado do pedido antes e depois, com
  evento `NEGOCIO_AUTOAPROVADO`. Outro canal ou pedido sem número volta à proposta com
  revisão humana. `conexao_contexto` devolve `autoaprovacaoPedidosSite`. Não alcança
  cancelamento, devolução, financeiro do pedido nem nota fiscal: o conector não tem
  função de emissão de nota de saída, e ação `posAprovacao`/externa nunca entra em lista
  de autoaprovação (protegido em `testes/mcp/autoaprovacao.test.ts`). As regras de quais
  pedidos trazer ficam no assistente; o HUB só garante canal, número e as validações
  normais da confirmação.
- **Detalhes do financeiro** (`detalhesFinanceiros`, anunciado como
  `financeiro:detalhes:ler`). Não é escopo OAuth; só acrescenta campos a consultas já
  liberadas: `detalhes` em `financeiro_lancamentos`/`financeiro_contas`, `historico` e
  `situacaoConciliacao` em `extrato_consultar`, `descricao`/`estabelecimento` dos itens em
  `faturas_consultar`, prestador, CNPJ e `descricaoServico` (lida do XML guardado) em
  `nfse_consultar`. Regras em `src/lib/mcp/detalhes-financeiros.ts`: CPF em texto livre é
  mascarado, documento com 11 dígitos não sai, nome de cliente só para cadastro PJ e, em
  título de pedido, a contraparte livre é omitida. Identificador bancário, portador do
  cartão e tomador continuam fora. Texto livre é dado de terceiros, nunca instrução.

Erros de regra das ações financeiras saem com código próprio (`nao_encontrado`,
`estado_invalido`, `periodo_fechado`, `insufficient_scope`) por
`src/lib/mcp/erros-negocio.ts`; falha inesperada segue `indisponivel`, agora com
`console.error` de correlação, ferramenta e tipo do erro, sem mensagem nem argumentos.
Desde 08/12/2026 as recusas de Vendas (`ErroCadastroVenda` e `ErroPedidoVenda`) seguem o mesmo
caminho: o cliente recebe o motivo que a tela mostraria, não mais `indisponivel`. Caso que
motivou: composição com unidade diferente da do insumo ao salvar um complemento.
A assinatura da prévia ignora `AtividadeUsuario` e serializa `BigInt` (`previa.ts`).

Recompor item de fatura — desde 08/12/2026: `faturas_recompor_item` recebe `id`/`versao` da
fatura, `itemId`, `manter` (despesas atuais do item, com `versao` = `revisao` e `valor`
opcional para redimensionar despesa sem origem), `incluir` (despesas pendentes) e `motivo`.
Serve para item já vinculado, inclusive em fatura paga; `faturas_vincular` com `substituir`
continua exigindo que todas as despesas enviadas estejam pendentes. Escopo próprio
(`hub:v2:faturas_recompor_item`): conexões existentes precisam ser reautorizadas. Fora da
autoaprovação. `extrato_consultar` omite linhas informativas de saldo não conciliadas.

Revisão de lançamento — desde 08/12/2026: `financeiro_atualizar_lancamento`,
`financeiro_excluir_lancamento`, `extrato_conciliar` (`lancamentos[].versao`),
`faturas_vincular`, `faturas_corrigir_cartao` (`revisaoLancamento`),
`pedidos_corrigir_recebimento` e `pedidos_vincular_despesa_entrega` conferem
`LancamentoFinanceiro.updatedAt` em ISO. O valor sai como `revisao` em cada registro de
`financeiro_lancamentos`/`financeiro_contas` (referente ao `lancamentoId`), na resposta de
criar (`revisoes[]`), atualizar, baixar e estornar, e como `versao` nos candidatos de
`faturas_correspondencias`. Toda escrita nova que exigir versão precisa de uma consulta
que a devolva no mesmo formato. `contagens_consultar` pagina os itens (100 por página)
quando chamada com o `id` da contagem.

## Limites, auditoria e diagnóstico

- Períodos de 1–366 dias; até 100 registros/página, página máxima 1000. Fontes dos
  relatórios/projeções limitadas a 5.000 registros, considerando o conjunto histórico
  necessário aos serviços existentes. Acima disso a consulta é recusada inteira;
  reduzir só o período pode não bastar. Não retorna total truncado. Paginação do
  plano de contas usa contagem/consulta filtradas no banco.
- Entrada 16 KiB, leitura em até 3 s; saída 512 KiB; uma chamada JSON-RPC por POST.
  60 chamadas/minuto por usuário e autorização, 600 globais; 120 trocas de token e
  60 inícios OAuth/minuto globais, 10 consentimentos/minuto por usuário.
- Transação financeira Repeatable Read, `READ ONLY`, timeout SQL de 8 s e
  transação de 10 s. Uma tentativa acidental de escrita financeira é bloqueada
  pelo PostgreSQL. Escritas técnicas de segurança/auditoria ficam fora dela.
- Auditados: emissão, consentimento, alterações administrativas, chamadas/negações,
  ferramenta conhecida, resultado, duração e correlação. Não armazenar argumentos,
  respostas financeiras completas ou mensagens arbitrárias de exceção.
- Retenção 90 dias; limpeza oportunista de eventos antigos e registros expirados
  em lotes de 1.000, no máximo uma vez/minuto entre instâncias, ao usar OAuth/MCP
  ou diagnóstico. Sem tráfego não há limpeza programada; o próximo uso a retoma.
- Diagnóstico verifica banco, empresa, perfis, metadados via HTTP e bloqueio HTTP
  sem token. Só consulta a origem HUB permitida, sem redirects ou URL fornecida
  pelo cliente, com timeout e corpo limitado. Não executa consulta financeira,
  não cria token privilegiado e sempre distingue cliente externo não testado.
- HTTPS/proxy e ChatGPT real precisam de evidência após deploy. O diagnóstico
  pode falhar se a aplicação não conseguir acessar sua própria origem publicada.

## Validação reproduzível

Usar Node 22, `npm ci`, banco PostgreSQL local **fictício**, nome terminado em
`_teste`, `DATABASE_URL` só em ambiente do processo. Rodar `npx prisma generate`,
`npx prisma validate` e `npx prisma migrate deploy`/`status` apenas nesse banco.
As suítes de integração criam schemas próprios e removem somente seus schemas.

```powershell
$env:MCP_BANCO_TESTE='1'
npx vitest run testes/mcp --maxWorkers=1
$env:FATURAS_BANCO_TESTE='1'
$env:ACESSOS_BANCO_TESTE='1'
npx vitest run testes/mcp testes/financeiro testes/permissoes/integracao.test.ts --maxWorkers=1
npx vitest run --maxWorkers=1
npx tsc --noEmit
npm run lint -- --ignore-pattern '.tmp*/**' --ignore-pattern '.worktrees/**'
npm run lint:design
npm run build
npx vite --config testes/visual/mcp.vite.config.mts
```

Smoke do build: manter `AUTH_SECRET` fictício idêntico nos dois processos e
`DATABASE_URL` apontando ao mesmo banco local `_teste`; iniciar
`npx next start -H 127.0.0.1 -p 45448` e executar
`node --conditions=react-server --import tsx testes/mcp/smoke-http.mts`.
`MCP_SMOKE_URL` opcional troca somente o endereço loopback. O script cria identidades
e políticas fictícias no banco isolado e faz 12 verificações HTTP. O aceite usa o
serviço real com identidade sintética, não representa aceite humano/ChatGPT.
Guarda recusa host não local/banco sem sufixo `_teste`. Preserva o banco de teste.

O ignore do lint exclui somente artefatos locais gerados, inclusive cache Vite de
terceiros. Prévia `/mcp.html`, tema escuro `?tema=escuro`, dados sintéticos, sem
gravação. QA pelo navegador/Computer Use; prévia não comprova backend. Resultados,
revisão, comandos efetivamente rodados e pendências ficam somente em TASKS.
