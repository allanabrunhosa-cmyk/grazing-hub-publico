export function somenteDigitos(valor: string) {
  return valor.replace(/\D/g, "");
}

export function formatarCpfCnpj(valor: string) {
  const numeros = somenteDigitos(valor).slice(0, 14);
  if (numeros.length <= 11) {
    return numeros
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2");
  }
  return numeros
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\/\d{4})(\d)/, "$1-$2");
}

/** Confere tamanho e dígitos verificadores; recusa sequência de um só número. */
export function cpfValido(cpf: unknown) {
  const d = somenteDigitos(String(cpf ?? ""));
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function documentoValidoOuVazio(valor: string) {
  const tamanho = somenteDigitos(valor).length;
  return tamanho === 0 || tamanho === 11 || tamanho === 14;
}
