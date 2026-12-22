import { consultarCepVenda } from "./cep";
import { consultarCnpjVenda } from "./cnpj";
import type { EnderecoVenda } from "./dominio";

type CadastroCnpj = NonNullable<Awaited<ReturnType<typeof consultarCnpjVenda>>["cadastro"]>;
const POSTAIS = ["logradouro", "bairro", "cidade", "uf"] as const;
const CONFERIVEIS = ["cep", "logradouro", "numero", "complemento", "bairro", "cidade", "uf"] as const;
const digitos = (valor: string | undefined) => (valor ?? "").replace(/\D/g, "");

/** Preenchimento do formulário: a Receita pode informar só o CEP; rua e bairro ausentes vêm da consulta postal. */
export async function consultarCnpjComCep(cnpj: string): ReturnType<typeof consultarCnpjVenda> {
  const resultado = await consultarCnpjVenda(cnpj);
  const endereco = resultado.cadastro?.endereco;
  if (!resultado.cadastro || !endereco?.cep || POSTAIS.every(chave => endereco[chave])) return resultado;
  const postal = (await consultarCepVenda(endereco.cep)).endereco;
  // CEP de outra UF não completa o endereço do CNPJ.
  if (!postal || endereco.uf && postal.uf !== endereco.uf) return resultado;
  const completo = { ...endereco, ...Object.fromEntries(POSTAIS.filter(chave => !endereco[chave]).map(chave => [chave, postal[chave]])),
    ...(!endereco.codigoMunicipio && postal.codigoMunicipio ? { codigoMunicipio: postal.codigoMunicipio } : {}) };
  const faltantes = [["logradouro", "logradouro"], ["numero", "número"], ["bairro", "bairro"], ["cidade", "cidade"], ["uf", "UF"]]
    .filter(([chave]) => !completo[chave as keyof typeof completo]).map(([, rotulo]) => rotulo);
  return { ...resultado, cadastro: { ...resultado.cadastro, endereco: completo },
    aviso: `CNPJ consultado. A Receita não informa o endereço completo; o CEP completou o que faltava.${faltantes.length ? ` Preencha: ${faltantes.join(", ")}.` : " Confira os dados."}` };
}

/**
 * O que a Receita informa prevalece; campo ausente na fonte usa o digitado.
 * Devolve null quando o digitado é de outro CEP/UF: misturar criaria um endereço inexistente.
 */
export function completarEnderecoOficial(oficial: CadastroCnpj["endereco"], informado: EnderecoVenda): CadastroCnpj["endereco"] | null {
  const divergente = oficial.cep ? digitos(oficial.cep) !== digitos(informado.cep) : !!oficial.uf && oficial.uf !== informado.uf.trim().toUpperCase();
  if (divergente) return null;
  return { ...oficial, ...Object.fromEntries(CONFERIVEIS.filter(chave => !oficial[chave]?.trim()).map(chave => [chave, informado[chave] ?? ""])) };
}
