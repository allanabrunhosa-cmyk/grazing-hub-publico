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

- Plantão de freelancers: o quadro do dia foi implementado; falta decidir se o check-in por QR
  Code (selfie e localização) e o lançamento do pagamento no Financeiro são necessários.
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

## Comportamento implementado (etapa 2)

- **Escalas** (`/rh/escalas?mes=AAAA-MM`): grade do mês por setor; regra por pessoa com data de
  vigência (6x1 com folga fixa e rodízio de domingo por âncora, 5x2, 12x36 com acordo informado);
  "Gerar mês" mostra a prévia (dias a gravar, ajustes preservados, férias, pessoas sem regra,
  avisos) e só grava o que foi conferido; dias de operação cheia remanejam a folga; ajuste manual
  de um dia pede motivo e pode voltar à regra. Avisos (7+ dias seguidos, interjornada menor que
  11 h, dia a conferir) não bloqueiam.
- **Folgas** (`/rh/folgas`): pedidos de folga do banco de horas (débito na aprovação, saldo
  nunca negativo por aprovação) ou de feriado trabalhado (reserva o crédito); ninguém decide a
  própria folga (colaborador vinculado ao usuário); recusa pede motivo; cancelar devolve débito e
  crédito. Férias (até 30 dias por período) e afastamentos; lançamentos manuais no banco de
  horas com motivo; conferência de créditos de feriado; calendário de feriados (empresa fecha ou
  abre).
- Decisões desta etapa: o pedido de folga é registrado pelo RH (não há portal do colaborador);
  a situação do colaborador (Férias/Afastado) continua manual no cadastro; feriados são
  cadastrados à mão, sem carga automática de calendário oficial.

## Comportamento implementado (etapa 3)

- **Desligamentos** (`/rh/desligamentos`, `/rh/desligamentos/[id]`): quadro por etapa com o prazo
  de pagamento; abrir marca o colaborador como "em desligamento" e corta o acesso ao HUB na hora
  (ou na data de uma exceção de até 60 dias, com motivo); condições (tipo, aviso, datas) travam
  quando o contador emite documentos; pedido ao contador registrado à parte; anexos por etapa;
  valores lançados como vieram do contador; encerrar vínculo, concluir, cancelar (antes do
  vínculo) e reabrir (permissão própria, com motivo).
- **Recibo de entrega** (`/receber-rescisao`): o RH escolhe os documentos (o TRCT sempre vai) e
  gera um link de 14 dias; o colaborador confirma CPF e código de 6 dígitos enviado por e-mail,
  abre os documentos, lê a declaração até o fim, registra selfie e localização (ou o motivo da
  ausência) e confirma. O recibo tem hash SHA-256 e sai em PDF.
- Decisões desta etapa: o código vai só por e-mail (sem SMS/WhatsApp); conta de administrador
  não é desativada automaticamente; cancelar o processo não reativa o acesso; o HUB não calcula
  verbas nem gera TRCT.

## Comportamento implementado (etapa 4)

- **Configurações** (`/rh/configuracoes`): título de eleitor obrigatório, admissão retroativa,
  clínica do ASO, e-mail do contador, anonimização, regra do prazo de rescisão (dias, corridos
  ou úteis, dia sem expediente), recibo sem selfie/localização e teto da diária de freelancer.
- **Plantão** (`/rh/plantao`): cadastro de freelancers e quadro do dia (função, entrada, saída,
  diária, incluir ou não). Confirmar exige os quatro campos de cada pessoa incluída; o quadro
  pode ser alterado até 72 h depois do fim do dia; reabrir é do administrador, com motivo, por
  24 h; pagamento parcial ou total trava o quadro. Não foi feito: check-in por QR Code com
  selfie e localização (o RH adiciona quem trabalhou) nem lançamento automático no Financeiro.

Regras de negócio e seus testes ficam em `src/lib/rh/*-dominio.ts` e `testes/rh`; os exemplos
dos blueprints (Maria, Ana/Bruno/Carla, João) são reproduzidos com dados fictícios.

## Banco

Migration aditiva `20261202120000_rh_modulo`: 21 tabelas `Rh*`, três índices únicos parciais
(CPF vigente, link ativo, desligamento aberto) e gatilho que torna eventos e banco de horas
somente inclusão. Não altera tabelas existentes. As tabelas de desligamento já existem para a etapa 3 e ainda
não têm tela que as grave. As etapas 2 e 3 não precisaram de migration nova.

Migration aditiva `20261202130000_rh_plantao`: tabelas `RhFreelancer`, `RhQuadroDia`,
`RhQuadroItem`, coluna `RhConfiguracao.tetoDiariaCentavos` e gatilhos que protegem quadro pago.

## Permissões

Recursos `rh`, `rh.colaboradores`, `rh.colaboradores.dados`, `rh.admissoes`,
`rh.admissoes.saude`, `rh.escalas`, `rh.folgas`, `rh.plantao`, `rh.desligamentos`,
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
