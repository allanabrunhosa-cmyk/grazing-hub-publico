# RH — especificação

Origem: blueprints oficiais "Pessoas e DP" da Nina (biblioteca Kairu, versão 1.0.0, lidos em
02/12/2026): Admissão por link, Escala e plantão e Rescisão. A tela `/rede/rh` da Nina não foi
consultada (exige login). Mapa do módulo: [docs/modulos/rh.md](../../modulos/rh.md).
Retomada: [TASKS](TASKS.md).

## Objetivo

Habilitar o módulo RH do HUB: colaboradores e cargos, admissão por link, escalas com folgas e
feriados, e desligamentos com recibo assinado pelo celular.

## Fora de escopo (decidido)

- Comissão: depende de taxa de serviço do PDV e de ponto, que o HUB não tem.
- Rede de lojas: o HUB é empresa única; não há `tenantId`/`storeId`.
- Portal do colaborador, ponto, benefícios e chat: integrações da Nina sem equivalente no HUB.
  Concluir a admissão cria o colaborador e a regra de escala; conta de acesso continua em
  Usuários & Permissões.
- Cálculo de TRCT/verbas: o sistema guarda o que o contador mandou e prova a entrega.

## Decisões abertas (do usuário)

- Plantão de freelancers (check-in por QR Code, selfie e localização): confirmar se a empresa usa.
- Lista de documentos exigida pelo contador, clínica do ASO e jornada por cargo: hoje valem os
  padrões do blueprint; `RhConfiguracao` guarda o que é ajustável.
- Envio do link por WhatsApp (via Atendimento): hoje o link é copiado pelo RH e enviado por e-mail
  quando há SMTP configurado.
- Assinatura eletrônica dentro do HUB (Blueprint Assinatura): hoje o RH anexa o documento assinado
  e o SHA-256 do arquivo é a prova da revisão.

## Comportamento implementado (etapa 1)

- **Colaboradores e cargos** (`/rh/colaboradores`): lista sem dados pessoais; CPF, salário, banco
  e contato só com `rh.colaboradores.dados`. Cargo tem setor e marca se exige regulamento.
- **Admissões** (`/rh/admissoes`, `/rh/admissoes/[id]`): abrir com vaga e jornada confirmada;
  link pessoal de 7 dias (só o hash fica no banco); candidato preenche em `/admissao`; RH corrige
  dados, confere ASO, registra contrato e regulamento assinados; "Concluir admissão" só com a
  lista de pendências vazia; cancelar apaga os arquivos e agenda a anonimização.
- **Visão geral** (`/rh`): contagens e pendências das áreas que a pessoa pode ver.

Regras de negócio e seus testes ficam em `src/lib/rh/*-dominio.ts` e `testes/rh`; os exemplos
dos blueprints (Maria, Ana/Bruno/Carla, João) são reproduzidos com dados fictícios.

## Banco

Migration aditiva `20261202120000_rh_modulo`: 21 tabelas `Rh*`, três índices únicos parciais
(CPF vigente, link ativo, desligamento aberto) e gatilho que torna eventos e banco de horas
somente inclusão. Não altera tabelas existentes. As tabelas de escala e desligamento já existem
para as próximas etapas; ainda não há tela que as grave, exceto a regra de escala criada na
conclusão da admissão.

## Permissões

Recursos `rh`, `rh.colaboradores`, `rh.colaboradores.dados`, `rh.admissoes`,
`rh.admissoes.saude`, `rh.escalas`, `rh.folgas`, `rh.desligamentos`,
`rh.desligamentos.reabrir`, `rh.configuracoes`. Nascem negados. Dispensa do ASO é exclusiva do
perfil Administrador. Toda escrita relê a permissão dentro da transação
(`exigirNaTransacao`, `src/lib/rh/comum.ts`).

## Privacidade (LGPD)

Documentos ficam em `RhArquivoAdmissao.dados` (bytes no PostgreSQL), servidos só por rota com
sessão e permissão, sem URL permanente; o ASO exige `rh.admissoes.saude`. Remover ou cancelar
apaga os bytes. A página pública nunca revela outra pessoa: link recusado e CPF em uso têm
mensagem única. Prazo de anonimização: `RhConfiguracao.diasAnonimizar` (30 dias).
O que a lei obriga a guardar deve ser definido com o contador.

## Riscos

- Arquivos no banco aumentam o backup; reavaliar bucket privado se o volume crescer.
- A anonimização roda ao abrir o quadro de admissões, não em rotina agendada.
- Regras trabalhistas são avisos; não substituem contador nem convenção coletiva.

## Critérios de aceite

Etapa 1: a pessoa preenche tudo pelo celular; concluir nunca cria colaborador sem contrato
assinado, sem ASO válido (ou dispensa do administrador) e sem os originais; nenhuma resposta
pública revela outra pessoa; nenhum arquivo abre sem sessão e permissão; admissão cancelada fica
sem bytes de arquivo. Evidência em TASKS.
