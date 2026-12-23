/** Telefone brasileiro em campo único: DDI fixo +55, DDD e número de oito ou nove dígitos. */
export const TAMANHO_CAMPO_TELEFONE = 20;

/** DDD + número têm até onze dígitos: o que passa disso e começa por 55 é DDI repetido, não DDD. */
function semDdiRepetido(digitos: string) {
  let nacionais = digitos;
  while (nacionais.length > 11 && nacionais.startsWith("55")) nacionais = nacionais.slice(2);
  return nacionais;
}

/** DDD + número digitados. Aceita o DDI colado ou digitado por cima do +55 fixo da máscara. */
export function digitosNacionaisTelefone(valor: string | null | undefined) {
  const texto = (valor ?? "").trim();
  return semDdiRepetido((texto.startsWith("+55") ? texto.slice(3) : texto).replace(/\D/g, "")).slice(0, 11);
}

/** Máscara progressiva: +55 (11) 3456-7890 ou +55 (11) 97658-6412. */
export function formatarTelefone(valor: string | null | undefined) {
  const d = digitosNacionaisTelefone(valor);
  if (!d) return "";
  if (d.length <= 2) return `+55 (${d}`;
  const numero = d.slice(2), corte = numero.length > 8 ? 5 : 4;
  return `+55 (${d.slice(0, 2)}) ${numero.length > 4 ? `${numero.slice(0, corte)}-${numero.slice(corte)}` : numero}`;
}

/** Valor persistido: +55 seguido de DDD e número, ou vazio. */
export function telefoneArmazenado(valor: string | null | undefined) {
  const d = digitosNacionaisTelefone(valor);
  return d ? `+55${d}` : "";
}

export function telefoneCompleto(valor: string | null | undefined) {
  const texto = (valor ?? "").trim();
  if (!/^[+\d\s().-]+$/.test(texto) || (texto.startsWith("+") && !texto.startsWith("+55"))) return false;
  const digitos = (texto.startsWith("+55") ? texto.slice(3) : texto).replace(/\D/g, "");
  const nacionais = semDdiRepetido(digitos);
  // A máscara limita a digitação; o servidor não pode aceitar um número truncado.
  if (!/^\d{10,11}$/.test(nacionais)) return false;
  // DDI repetido só é descartado quando sobra um número brasileiro possível.
  return !(texto.startsWith("+55") && nacionais !== digitos) || /^[1-9]{2}(?:9\d{8}|[2-5]\d{7})$/.test(nacionais);
}

/** DDD 55 com nove dígitos que não começam por 9 não existe: é o DDI no lugar do DDD, com o final cortado. */
export function telefoneComDdiNoLugarDoDdd(valor: string | null | undefined) {
  return /^55[0-8]\d{8}$/.test(digitosNacionaisTelefone(valor));
}

/** Telefone opcional: vazio continua vazio; preenchido precisa estar completo (`null` = inválido). */
export function telefoneOpcionalArmazenado(valor: string | null | undefined) {
  if (!(valor ?? "").trim()) return "";
  return telefoneCompleto(valor) ? telefoneArmazenado(valor) : null;
}

/** Exibição tolerante: valores antigos fora do padrão aparecem como foram gravados. */
export function exibirTelefone(valor: string | null | undefined) {
  return telefoneCompleto(valor) ? formatarTelefone(valor) : valor ?? "";
}
