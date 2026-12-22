/** O máximo pertence à soma das quantidades do grupo, não a cada opção. */
export function limiteQuantidadeEscolha(opcoes: { id: string }[], escolhas: Record<string, number>, opcaoId: string, maximo: number | null, repetir: boolean) {
  const outras = opcoes.reduce((soma, opcao) => soma + (opcao.id === opcaoId ? 0 : escolhas[opcao.id] ?? 0), 0);
  return Math.max(0, Math.min(1000, repetir ? 1000 : 1, maximo === null ? 1000 : maximo - outras));
}

/** Altera uma escolha mantendo as chaves na ordem em que o cliente escolheu. Item zerado e
 * escolhido de novo vai para o fim: a primeira Opção escolhida define o NCM da nota. */
export function alterarEscolha(escolhas: Record<string, number>, opcaoId: string, quantidade: number): Record<string, number> {
  if (escolhas[opcaoId] > 0) return { ...escolhas, [opcaoId]: quantidade };
  const outras = Object.fromEntries(Object.entries(escolhas).filter(([id]) => id !== opcaoId));
  return { ...outras, [opcaoId]: quantidade };
}

/** Ordem das escolhas: a lista gravada prevalece (o banco não preserva a ordem das chaves do
 * rascunho); sem ela, vale a ordem recebida. Sempre contém exatamente as escolhas feitas. */
export function ordemDasEscolhas(escolhas: Record<string, number>, gravada: readonly string[] = []): string[] {
  const feitas = Object.keys(escolhas).filter(id => escolhas[id] > 0);
  return [...new Set([...gravada.filter(id => feitas.includes(id)), ...feitas])];
}

/** Na tela a ordem fica nas próprias chaves; a lista gravada é consumida ao abrir o rascunho. */
export function restaurarOrdemEscolhas<T extends { escolhas: Record<string, number>; ordemEscolhas?: string[] }>(item: T): T {
  if (!item.ordemEscolhas) return item;
  const { ordemEscolhas, ...resto } = item;
  return { ...resto, escolhas: Object.fromEntries(ordemDasEscolhas(item.escolhas, ordemEscolhas).map(id => [id, item.escolhas[id]])) } as T;
}
