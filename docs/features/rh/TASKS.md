# RH — tarefas

Branch `claude/rh-modulo-20261202`. Nada publicado em produção; migration não aplicada em
nenhum banco real.

## Etapa 1 — base, colaboradores e admissão por link (concluída em 02/12/2026)

- [x] Banco e domínio: `prisma/schema.prisma` (modelos `Rh*`), migration
  `20261202120000_rh_modulo`, núcleos `src/lib/rh/{datas,admissao-dominio,escala-motor,desligamento-dominio}.ts`.
- [x] Backend e autorização: `src/lib/rh/{comum,colaboradores,admissoes,email}.ts`,
  `src/app/(protegido)/rh/actions.ts`, rotas `src/app/api/rh/**`, catálogo e matriz de permissões,
  exceção pública de `/admissao` no `src/middleware.ts`.
- [x] Interface: `/rh`, `/rh/colaboradores`, `/rh/admissoes`, `/rh/admissoes/[id]`, `/admissao`.
  Consumidor de referência: Vendas > Clientes e o quadro de Pedidos. Sem variante nova de
  componente; cabeçalhos de coluna sem cor local (diferente das prévias em `previas/`).
- [ ] Integrações: e-mail do link reutiliza o SMTP do HUB, sem envio real testado. WhatsApp e
  assinatura eletrônica: decisões abertas na SPEC.
- [x] Testes focados: `npx vitest run testes/rh` — 37 testes dos núcleos, incluindo o hash de
  recibo do exemplo oficial; `RH_BANCO_TESTE=1` — 9 testes do fluxo de admissão em schema
  temporário no PostgreSQL local (cadeia completa de migrations aplicada).
- [x] Regressão proporcional: `testes/permissoes`, `testes/layout`, `testes/atividades`.
- [x] QA isolado: `npx playwright test --config testes/visual/rh.playwright.config.ts`
  (prévia `testes/visual/rh.*`, porta 4466): 6 cenários × 12 projetos; `auditarInterface` sem
  problemas. Capturas em `evidencias/2026-12-02`, **Em revisão** (sem referência aprovada).
  Não inspecionado: leitor de tela, contraste composto, câmera em aparelho real.
- [x] Documentação: `docs/modulos/rh.md`, SPEC e este arquivo.
- [ ] Deploy e smoke: não autorizado nesta etapa.

## Etapa 2 — escalas, folgas e feriados (concluída em 02/12/2026)

- [x] Banco e domínio: sem migration nova; usa as tabelas da etapa 1 e `escala-motor.ts`.
- [x] Backend e autorização: `src/lib/rh/escalas.ts`; 13 ações em `actions.ts` com guarda
  (`rh.escalas` e `rh.folgas`) registradas em `testes/permissoes/contrato-acoes.json`.
- [x] Interface: `/rh/escalas` e `/rh/folgas`, itens de menu, contagens na visão geral.
  Consumidor de referência: Colaboradores (abas, tabela, editor) e o diálogo de cancelamento da
  Admissão. Sem variante nova; tipo do dia por sigla, sem cor local.
- [x] Testes focados: `RH_BANCO_TESTE=1 npx vitest run testes/rh` — 6 testes novos em
  `testes/rh/escalas-banco.test.ts` (schema temporário local).
- [x] QA isolado: 4 cenários novos em `testes/visual/rh.spec.ts` × 12 projetos; capturas em
  `evidencias/2026-12-02`, **Em revisão**. Não inspecionado: leitor de tela, contraste composto.
- [ ] Pendências reais: pedido de folga feito pelo próprio colaborador (depende de portal);
  carga automática de feriados oficiais; situação Férias/Afastado segue manual no cadastro.
- [ ] Deploy e smoke: não autorizado nesta etapa.

## Etapa 3 — desligamentos e recibo (concluída em 02/12/2026)

- [x] Backend e autorização: `src/lib/rh/desligamentos.ts`, 10 ações com guarda no contrato,
  rotas `src/app/api/rh/desligamentos/**` e `src/app/api/rh/rescisao-publica`, exceção pública
  de `/receber-rescisao` no `src/middleware.ts`, e-mails do link e do código.
- [x] Interface: `/rh/desligamentos`, `/rh/desligamentos/[id]`, `/receber-rescisao`, item de
  menu e contagens na visão geral. Consumidor de referência: Admissões (quadro e detalhe).
- [x] Testes focados: `testes/rh/desligamentos-banco.test.ts` (6, schema temporário local).
- [x] QA isolado: 4 cenários × 12 projetos em `testes/visual/rh.spec.ts`. **Em revisão**.
- [ ] Não verificado: envio real dos e-mails (link e código), câmera e localização em aparelho
  real, PDF do recibo aberto em leitor (só gerado pelo build).

## Etapa 4 — configurações do RH e plantão de freelancers (concluída em 02/12/2026)

- [x] Banco: migration aditiva `20261202130000_rh_plantao` (não aplicada em banco real).
- [x] Backend: `src/lib/rh/{configuracoes,plantao,plantao-dominio}.ts`, 5 ações, recurso de
  permissão `rh.plantao`.
- [x] Interface: `/rh/configuracoes` e `/rh/plantao`, itens de menu.
- [x] Testes: `testes/rh/plantao-dominio.test.ts` (6, exemplo do blueprint) e
  `testes/rh/plantao-banco.test.ts` (3, inclui os gatilhos de quadro pago); 2 cenários visuais.
- [ ] Pendências reais: check-in por QR Code com selfie e localização; pagamento do plantão
  lançado no Financeiro; envio do link por WhatsApp; assinatura eletrônica no HUB.

## Publicação (não autorizada)

- [ ] Aplicar as migrations `20261202120000_rh_modulo` e `20261202130000_rh_plantao`, merge
  na `main`, deploy e smoke. Depois: liberar as permissões do RH nos perfis e cadastrar
  cargos, feriados e configurações reais.

**Próximo passo exato:** revisão humana das telas (capturas em `evidencias/2026-12-02`) e
decisão de publicar.
