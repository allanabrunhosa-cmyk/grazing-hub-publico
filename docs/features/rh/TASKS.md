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

## Etapa 2 — escalas, folgas e feriados (pendente)

Motor e regras de folga prontos e testados (`escala-motor.ts`). Falta: serviço
(regra por pessoa, prévia com hash, gerar, ajuste manual, feriados, ausências, pedidos de folga
com débito do banco de horas, crédito de feriado), ações, telas `/rh/escalas` e `/rh/folgas`,
itens de menu, teste de integração e contratos visuais.

## Etapa 3 — desligamentos e recibo (pendente)

Travas de etapa, prazo, código e hash do recibo prontos e testados (`desligamento-dominio.ts`).
Falta: serviço (abertura com corte de acesso, anexos por etapa, pedido ao contador, entrega com
link, confirmação com código/selfie/localização, encerrar vínculo, pagamento, cancelar/reabrir),
PDF do recibo, telas `/rh/desligamentos` e `/receber-rescisao`, testes.

## Etapa 4 — configurações do RH e plantão de freelancers (pendente; plantão depende de decisão)

**Próximo passo exato:** criar `src/lib/rh/escalas.ts` com `salvarRegraEscala`, `previaDoMes`
e `gerarMes` usando `gerarDias`/`mesclarEscala`, e a página `/rh/escalas`.
