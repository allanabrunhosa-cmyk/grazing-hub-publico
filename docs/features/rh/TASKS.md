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

## Etapa 3 — desligamentos e recibo (pendente)

Travas de etapa, prazo, código e hash do recibo prontos e testados (`desligamento-dominio.ts`).
Falta: serviço (abertura com corte de acesso, anexos por etapa, pedido ao contador, entrega com
link, confirmação com código/selfie/localização, encerrar vínculo, pagamento, cancelar/reabrir),
PDF do recibo, telas `/rh/desligamentos` e `/receber-rescisao`, testes.

## Etapa 4 — configurações do RH e plantão de freelancers (pendente; plantão depende de decisão)

**Próximo passo exato:** criar `src/lib/rh/desligamentos.ts` (abertura com corte de acesso e
travas de `desligamento-dominio.ts`) e a página `/rh/desligamentos`.
