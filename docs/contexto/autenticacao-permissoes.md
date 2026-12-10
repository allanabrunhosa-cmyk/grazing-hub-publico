# Autenticação e permissões

O atendimento é desenvolvido em repositório próprio. O HUB continua dono das contas,
perfis e permissões. A integração existente e os arquivos que permanecem aqui estão
registrados em [Atendimento](atendimento.md). Não duplicar cadastros ou autenticação central.

## Mapa

| Caminho na raiz | Responsabilidade |
| --- | --- |
| `src/lib/session-token.ts` | Token de sessão e atributos do cookie |
| `src/lib/session.ts` | getSession relê identidade, atividade, versão, perfil e exceções |
| `src/lib/password.ts`, `src/lib/auth.ts` | Senha / entrada de conveniência no servidor completo |
| `src/lib/permissoes/catalogo.ts` | Recursos, ações e permissão efetiva |
| `src/lib/permissoes/organizacao.ts` | Matriz da tela: módulo → seção → tema, descrições e busca (só apresentação) |
| `src/lib/permissoes/servidor.ts` | exigirPermissao/podeAcessar |
| `src/app/(protegido)/configuracoes/usuarios` | Gestão de usuários/perfis |
| `src/app/login`, `src/lib/recuperacao-senha` | Login e recuperação |
| `src/lib/login-externo`, `src/app/login/externo/[provedor]` | Entrada com conta Google ou Apple |
| `src/lib/hosts.ts`, `src/middleware.ts` | Hosts explícitos, origem e entrada protegida |
| `testes/permissoes/contrato-acoes.json` | Contrato de fronteiras das ações |

## Invariantes

- O seletor de módulos usa `/configuracoes` para entrar em Configurações. A página
  escolhe o destino autorizado no servidor, priorizando Usuários & Permissões.
  Perfis limitados às integrações entram em `/configuracoes/integracoes`; não usar
  a primeira seção do catálogo como destino, pois o atalho legado Brasil NFe leva
  a Financeiro > Fiscal. Regressão: `testes/layout/entrada-configuracoes.test.tsx`.

- Middleware verifica token; não substitui a releitura do usuário no servidor.
  Não importar auth/bcrypt no middleware: usar session-token.
- Cookie host-only, HttpOnly, SameSite=Lax, Secure em produção. Mesma conta nos
  hosts, mas login inicial separado. Não ampliar Domain nem conceder SSO implicitamente.
  Passagens entre endereços, sempre explícitas, por passe de uso único e sem compartilhar
  cookie: a [entrada no Atendimento](#entrada-no-atendimento-sem-novo-login) e a
  [entrada no Validades e em Pedidos](#entrada-no-validades-sem-novo-login).
  Validades usa `validades.grazinghub.com.br`; o alias anterior permanece explícito
  para compatibilidade, conforme [contrato de entrada](../etiquetas-subdominio.md).
- Única página de dados sem sessão: `/admissao` e sua rota `/api/rh/admissao-publica`, só no host do HUB.
  A credencial é o link pessoal do candidato, conferido a cada chamada; ver [RH](../modulos/rh.md).
- Escritas/páginas/endpoints devem exigir permissão no servidor. Ocultar botão não basta.
  Recursos novos são negados por padrão; não usar o flag legado admin como fonte de acesso.
- Sessão é revogada por versão, inativação/exclusão e redefinição de senha.
  Operações críticas releem autorização dentro da transação; conservar guardas compostas.
- Gestão de acessos protege último administrador, impede elevação indireta e audita
  antes/depois sem senhas. Não executar seed administrativo no deploy.
- Recurso novo do catálogo deve ganhar módulo, seção e tema em `organizacao.ts`, com
  descrição que diga o que a ação libera e de quais outros temas ela depende; sem isso ele
  cai em “Outras permissões” e `testes/permissoes/organizacao.test.tsx` falha. A organização
  não muda chaves nem concede acesso: bloqueio com 403 deve nomear o caminho do tema na matriz.
- Atualizar contrato de ações e testes ao adicionar fronteiras; script
  `scripts/aplicar-guardas-acesso.mjs` é auxiliar, não licença para reescrever tudo.
- Recuperação: token de uso único, hash no banco, segredo no fragmento da URL, limitação
  persistente e resposta não enumerável. SMTP privado, sem credenciais em log.
  Envio via after não é fila durável; não prometer entrega sem comprovação.

- Operação e administração são recursos distintos: ação relevante do dia a dia (emitir
  ou cancelar nota, numeração) ganha recurso próprio em vez de reutilizar o cadastro ou a
  integração. Ao separar, materializar por migration quem já podia executar, sem ampliar
  acesso. Referência: [Fiscal](../modulos/fiscal.md), seção de permissões das notas de venda.

- Trava fixa de administrador não é fonte de acesso para operação do negócio: usar recurso
  próprio do catálogo e `acessoPermite` (`catalogo.ts`: administrador ou permissão efetiva),
  relendo o usuário na transação quando a operação é crítica. Desde 01/12/2026 têm recurso
  próprio: `financeiro.fluxo.fechamento`, `inventario.contagem.cancelar`,
  `inventario.producao.corrigir`, `inventario.perdas.exclusoes`, `producao.pontos`,
  `producao.responsaveis`, `financeiro.fiscal.tributacao` (inclui NCM e a aprovação da revisão
  na emissão, via `conferirAutorFiscal`), `vendas.pedidos.estoque` e `configuracoes.certificado`.
  Nascem negados; sem migration, porque antes só o administrador passava. Continuam exclusivos
  do perfil Administrador: gestão do próprio perfil Administrador, Central de Design, importação
  do histórico de vendas e funções MCP marcadas `somenteAdministrador`.
  Regressão: `testes/permissoes/regras.test.ts`.

Atividades por autor: [contrato de auditoria](auditoria-atividades.md). A capacidade
`configuracoes.usuarios.atividades` é somente consulta e negada por padrão.
Autor e usuário afetado são distintos; login sem identidade confirmada não recebe
autor por e-mail informado. Logout explícito não inclui fechar navegador.

Testes: `testes/permissoes`, `testes/login`, `testes/etiquetas/hostname.test.ts`
quando aplicável. Integrações exigem ambiente
local explícito (ACESSOS_BANCO_TESTE / LOGIN_BANCO_TESTE).

## Entrada no Atendimento sem novo login

Pedido do responsável em 09/12/2026: quem já está no HUB abre o Atendimento sem digitar a senha de novo.

- Os atalhos do HUB (menu lateral, `/vendas` e `/vendas/atendimento`) apontam para
  `CAMINHO_ENTRADA_ATENDIMENTO` (`/vendas/atendimento/entrar`), relativo: vale no endereço em
  que a sessão está. A rota só existe no HUB; Pedidos e Validades respondem 404.
- A rota (`src/app/(protegido)/vendas/atendimento/entrar/route.ts`) exige a permissão `crm`
  no servidor e chama `criarPasseAtendimento` (`src/lib/atendimento/entrada-hub.ts`): passe
  aleatório de 32 bytes, só o hash em `AtendimentoEntradaHub`, com a versão da sessão e 60
  segundos de validade. Responde 303 para `/operacao/entrada-hub?passe=…` no Atendimento,
  sem cache e sem Referer.
- O Atendimento lê o hash pela view `atendimento_integracao.entrada_hub` (migration
  `20261209120000_atendimento_entrada_hub`, mesma regra de criação e grant da view do acesso
  delegado), relê identidade, atividade, permissão de consultar e versão da sessão, e abre a
  própria sessão de 8 horas. O passe vale uma vez. Qualquer recusa cai no login de sempre.
- Os cookies continuam separados por endereço e nenhum hash ou segredo é copiado. Sessão do
  HUB revogada entre o clique e a chegada não abre o Atendimento.
- Usar `prefetch={false}` nos links dessa rota: pré-carregar emitiria passes sem clique.
- Não reutilizar o passe para outro destino nem a tabela do acesso delegado do MCP: são
  finalidades diferentes. Abrir o Atendimento direto pelo endereço dele continua pedindo login.
- Testes: `testes/login/entrada-atendimento.test.ts` e os atalhos em `testes/layout`. Do lado
  do Atendimento: `docs/ENTRADA-PELO-HUB.md` e `testes/atendimento/entrada-hub.test.ts`.

## Entrada no Validades sem novo login

Pedido do responsável em 09/12/2026: quem já está no HUB abre o Validades sem digitar a senha de novo.

- O atalho "Controle de validades" e a página `/producao/etiquetas` aberta no HUB apontam para
  `CAMINHO_ENTRADA_VALIDADES` (`/producao/etiquetas/entrar`), relativo. A rota só responde no
  HUB, exige a permissão `producao` e chama `criarPasseHost` (`src/lib/entrada-host.ts`):
  passe aleatório, só o hash em `EntradaHostPasse`, preso ao destino e à versão da sessão,
  60 segundos de validade. Responde 303 para `/entrada-hub?passe=…` no Validades.
- A chegada (`src/app/entrada-hub/route.ts`, `CAMINHO_CHEGADA_HUB`) só responde no Validades.
  O middleware a deixa passar sem sessão apenas em GET/HEAD. `consumirPasseHost` apaga o passe
  vigente (uso único), relê a conta com as condições do login, exige a mesma versão de sessão,
  registra `LOGIN` na auditoria e devolve o token; a rota grava o cookie host-only daquele
  endereço. Qualquer recusa segue para a tela, que mantém a sessão existente ou leva ao login.
- Migration `20261209130000_entrada_validades_hub`. A tabela é separada da entrada do
  Atendimento de propósito: a view da integração não enxerga estes passes.
- Abrir o Validades direto pelo endereço dele continua pedindo login quando não há sessão lá.
- Se a mesma conta já tem sessão válida no destino, a chegada gasta o passe e mantém o cookie
  existente, sem novo registro de `LOGIN`.
- Testes: `testes/etiquetas/entrada-hub.test.ts`, `atalho-hub.test.tsx` e `pagina-compartilhada.test.tsx`.

### Gestor de pedidos

Mesmo passe, com destino `pedidos` (pedido do responsável em 09/12/2026).

- Os atalhos do HUB apontam para `CAMINHO_ENTRADA_PEDIDOS` (`/vendas/entrar-pedidos`), fora de
  `/vendas/pedidos` de propósito. O middleware manda para essa rota, no próprio host, todo
  GET/HEAD de `/vendas/pedidos…` no HUB, com o caminho e os filtros em `destino`.
- A rota exige só a sessão: o passe abre, no outro endereço, a sessão da mesma conta, e cada
  página de Pedidos continua conferindo a própria permissão.
- `destinoPedidosSeguro` (`src/lib/hosts.ts`) valida `destino` na saída e na chegada: só
  página que o endereço de Pedidos já serve; o resto vira `/vendas/pedidos`. Nunca aceitar
  host, protocolo ou caminho livre vindos do cliente.
- Link novo do HUB para um pedido usa caminho relativo `/vendas/pedidos/<id>` ou a rota de
  entrada com `destino`; endereço absoluto do host de Pedidos pede login a quem não tem sessão lá.
- Testes: `testes/etiquetas/entrada-hub.test.ts` e `testes/vendas/pedidos-hostname.test.ts`.

## Entrada com conta Google ou Apple

Alternativa ao formulário de senha, por OpenID Connect. Não há migration: a conta é
encontrada pelo e-mail que o provedor declara **verificado**, igual ao `Usuario.email`.

- Só entra quem já tem conta ativa, não excluída e com `senhaDefinida=true`, as mesmas
  condições do login com senha (`entrada.ts`). Nunca cria usuário nem conclui convite.
  Permissões, versão de sessão, cookie e auditoria (`LOGIN`/`LOGIN_RECUSADO`) são os mesmos.
- Provedor sem todas as variáveis fica desligado: botão oculto e rota 404. Variáveis no
  ambiente privado: `LOGIN_GOOGLE_CLIENT_ID`, `LOGIN_GOOGLE_CLIENT_SECRET`;
  `LOGIN_APPLE_CLIENT_ID` (Services ID), `LOGIN_APPLE_TEAM_ID`, `LOGIN_APPLE_KEY_ID`,
  `LOGIN_APPLE_CHAVE_PRIVADA` (conteúdo do .p8; aceita `\n` literal).
- Cada host tem login próprio, então cada um precisa do seu retorno cadastrado no provedor:
  `https://<host>/login/externo/<google|apple>/retorno` para HUB, Pedidos e Validades.
  A origem vem de `contextoDoHost`, nunca de cabeçalho ou parâmetro do cliente.
- Ida: `state`, `nonce` e (Google) PKCE em cookie assinado de 10 minutos, restrito a
  `/login/externo` e preso a provedor e host. Volta: confere estado, troca o código no
  servidor e valida assinatura, emissor, público e nonce do ID token (`fluxo.ts`).
- A Apple devolve por POST do domínio dela (`form_post`). Por isso seu cookie de estado é
  `SameSite=None; Secure`, o middleware dispensa a conferência de origem **somente** em
  `/login/externo/apple/retorno`, e a rota responde com página intermediária para o cookie
  de sessão `Lax` acompanhar a navegação final. Não estender essa exceção a outras rotas.
- "Ocultar meu e-mail" da Apple entrega um endereço de retransmissão que não corresponde
  a nenhuma conta: a pessoa deve compartilhar o e-mail cadastrado.
- A tela mostra uma mensagem única por provedor, sem dizer se o e-mail tem conta. O log
  registra só o código do motivo (`login_externo_recusado`), sem e-mail nem token.
- A senha continua valendo. Entrada externa é um caminho a mais; não é segundo fator.

Testes: `testes/login/externo-fluxo.test.ts`, `externo-rotas.test.ts` e
`externo-interface.test.tsx`. Prévia isolada: `testes/visual/login.vite.config.mts`
(`?erroExterno=google`, `?semExterno`). Homologação com Google/Apple reais depende das
credenciais e dos retornos cadastrados; os testes usam chaves e respostas fictícias.

## Convite e conta compartilhada

Gestão de usuários cria a conta sem senha informada pelo administrador. O cadastro
grava um hash aleatório desconhecido e `senhaDefinida=false`. Login e sessão recusam
esse estado. O convite usa o serviço de recuperação e nasce na mesma transação do
cadastro. O envio ocorre após o commit e aguarda a aceitação do SMTP. Falha de envio
mantém o usuário pendente, invalida aquele link e informa a falha ao gestor.
`enviarLinkSenhaUsuarioAcesso` permite reenvio com autorização transacional, alcance,
versão, atividade e auditoria. Conta criada inativa exige ativação e envio do link.

`validarNovaSenha` exige 8 caracteres, uma letra maiúscula, um caractere especial e
no máximo 72 bytes. Recuperação e alteração no perfil usam a mesma regra. Concluir
o link define a senha, confirma `emailVerificadoEm`, incrementa a versão da sessão e
consome o token na mesma transação. Contas anteriores conservam senha e acesso;
o valor padrão aditivo de `senhaDefinida` é true. Administradores pendentes não
substituem o último administrador com senha definida.

HUB, Pedidos e Validades usam o mesmo cadastro. Atendimento lê a view privada
`atendimento_integracao.identidade`, limitada às contas com permissão central de
visualizar Atendimento. A migration atualiza a view somente quando ela já existe,
preservando seus grants. A aplicação dedicada provisiona o vínculo técnico no
primeiro login autorizado e preserva vínculos explicitamente revogados. Não copiar
hashes para seu banco nem ampliar cookies entre hosts. Permissões do perfil e
exceções continuam valendo em cada sistema.

A consulta dedicada aceita a chave histórica `crm.visualizar` usada pelo catálogo
do HUB. Se o perfil declara `crm.atendimento` ou existe uma exceção específica de
visualizar, essa decisão prevalece, inclusive quando nega acesso. A view e o
provedor dedicado aplicam a mesma regra. `crm.visualizar` isolado não concede escrita.
O catálogo oferece `crm.editar` para gerir estado e responsável das conversas quando
também há visualização e não existe decisão específica no perfil ou nas exceções.
`src/lib/permissoes/atendimento.ts` define os recursos e as capacidades próprias de
mensagens, notas, etiquetas, contatos, agenda, pipeline, dúvidas, conhecimento, IA,
habilidades, tom, acompanhamento, configurações, modelos, notificações, canais e equipe.
Criar e editar agenda/pipeline são decisões distintas, conferidas com o registro travado.
Habilidades comparam o conjunto dentro da transação; cada inclusão, alteração ou remoção
exige sua ação. Excluir conhecimento revoga a versão ativa e conserva seu histórico.
Leituras negadas são filtradas também no histórico e nas prévias das conversas.

A migration `20261013170000_atendimento_permissoes_granulares` materializa uma vez os
acessos anteriores em perfis e exceções, preserva decisões granulares existentes e
incrementa uma vez a versão das sessões afetadas. Audita somente permissões.
A view privada expõe `permissoesGranulares=true` no mesmo commit dessa transformação.
Antes do sinal, o dedicado mantém compatibilidade para chaves ausentes e respeita vetos
explícitos. Depois do sinal, chaves novas ausentes negam acesso, inclusive em perfis novos.
O provisionamento da view consulta o marcador para não reabrir essa compatibilidade.
Os gates operacionais continuam independentes das concessões. Identidades técnicas
mantêm allowlists próprias. O servidor relê permissões em cada ação da sessão aberta.
A exclusão na lista usa o X e a confirmação existente;
o servidor revoga as sessões e preserva o histórico e o último administrador.

A migration `20261021120000_atendimento_permissoes_hierarquia` só conhece as capacidades
de 21/10. Capacidade criada depois entra em `CAPACIDADES_POSTERIORES_A_HIERARQUIA`
(`testes/login/prova-atendimento-hierarquia-banco.ts`), sem editar a migration aplicada.
Ação nova num recurso nasce desligada para todos, inclusive perfis com tudo marcado, e
só quem administra Usuários & Permissões consegue concedê-la. Por isso `automacoes.editar`
(editar as notificações de pedido) segue Configurações gerais → Editar, sem chave própria.

Pedidos segue o mesmo contrato de entrada dedicada de Etiquetas, com identidade e
allowlist de páginas próprias. Consultar [host de Pedidos](../pedidos-subdominio.md) e
`testes/vendas/pedidos-hostname.test.ts` ao alterar hosts, origem ou rotas do gestor.
