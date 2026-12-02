# RH

Colaboradores, admissão por link, escalas e desligamentos. Feature em andamento:
[SPEC](../features/rh/SPEC.md) e [TASKS](../features/rh/TASKS.md) dizem o que já existe.

| Caminho | Responsabilidade |
| --- | --- |
| `src/lib/rh/datas.ts` | Dia civil da empresa (`America/Sao_Paulo`), colunas `@db.Date`, `ErroRh` |
| `src/lib/rh/admissao-dominio.ts` | Link, rascunho do candidato, pendências, ASO, assinatura, bytes do arquivo |
| `src/lib/rh/escala-motor.ts` | Único motor de escala (6x1, 5x2, 12x36), avisos, folgas |
| `src/lib/rh/desligamento-dominio.ts` | Travas de etapa, prazo de pagamento, código e hash do recibo |
| `src/lib/rh/comum.ts` | `exigirNaTransacao`, `auditarRh`, `executarRh`, `configuracaoRh` |
| `src/lib/rh/{colaboradores,admissoes,email}.ts` | Serviços com transação, versão e auditoria |
| `src/lib/rh/escalas.ts` | Regra por pessoa, prévia e geração do mês, ajuste de dia, feriados, férias/afastamentos, pedidos de folga, banco de horas e créditos de feriado |
| `src/app/(protegido)/rh` | Páginas, `actions.ts` e `componentes.tsx` (quadro por etapas) |
| `src/app/admissao`, `src/app/api/rh/admissao-publica` | Página e rota públicas do candidato |
| `src/app/api/rh/admissoes/[id]` | Upload, leitura de arquivo e pacote da contabilidade |
| `src/components/rh/campos-candidato.tsx` | Campos compartilhados entre o link público e o RH |

## Invariantes

- Regra de negócio fica nos arquivos `*-dominio.ts`/`escala-motor.ts`, puros e testados em
  `testes/rh`. A tela nunca decide pendência, etapa ou prazo: só mostra o que o servidor calculou.
- Datas de negócio são dia civil (`AAAA-MM-DD`, coluna DATE). Usar `hojeCivilRh`,
  `diaDeColunaData` e `colunaDataDeDia`; nunca o fuso do servidor.
- Toda escrita chama `exigirPermissao` na ação e `exigirNaTransacao` no serviço, trava a linha
  (`FOR UPDATE`) e confere `versao`. Conclusão usa `operacaoId` para idempotência.
- O link público é credencial: token de 32 bytes, só o hash no banco, enviado em cabeçalho
  (`x-rh-link`), nunca em URL de requisição. A página tira o fragmento da barra de endereço.
  Rascunho aceita só `CAMPOS_DO_CANDIDATO`; salário, cargo e status nunca vêm do link.
- Resposta pública não revela outra pessoa: usar `MENSAGEM_LINK_RECUSADO` e
  `MENSAGEM_CPF_INDISPONIVEL`. O motivo real vai só para o log, sem token.
- Arquivo é conferido pelos bytes (`tipoDoArquivo`): JPEG, PNG, WebP ou PDF. Upload usa rota
  própria porque Server Actions têm limite de 3 MB.
- Dados pessoais, salário e ASO têm recursos próprios (`rh.colaboradores.dados`,
  `rh.admissoes.saude`). Listagens não carregam CPF nem `dados`. Eventos não guardam CPF.
- Escala: prévia e geração usam o mesmo `calcularMes`; `gerarMes` só grava com o hash da prévia
  e sob trava do mês (`pg_advisory_xact_lock`). Ajuste `MANUAL` nunca é reescrito; dia passado com
  registro também não. Férias e afastamento não apagam o dia salvo: valem por cima na leitura
  (`camadaDoDia`).
- Banco de horas é somente inclusão (gatilho no banco): cancelar folga aprovada lança estorno,
  nunca apaga o débito. O débito nasce na mesma transação da aprovação, com `pedidoFolgaId` único.
- Crédito de feriado segue a escala enquanto está `PENDENTE_CONFERENCIA`; depois de conferido,
  só muda por pedido de folga (`RESERVADO`, `COMPENSADO`, de volta a `DISPONIVEL`).
- Dentro de `$transaction`, consultas em sequência (sem `Promise.all` no `tx`).
- Ação nova em `actions.ts` começa pela guarda e entra em `testes/permissoes/contrato-acoes.json`.

## Testes

`npx vitest run testes/rh`; integração com `RH_BANCO_TESTE=1` e `DATABASE_URL` local (cria e
remove schema `teste_rh_*`). Visual: `testes/visual/rh.playwright.config.ts`
(`GRAZING_CANAL_NAVEGADOR=msedge` em máquina sem o Chromium do Playwright).
