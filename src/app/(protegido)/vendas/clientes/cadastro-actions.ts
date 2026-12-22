"use server";

import { exigirPermissao } from "@/lib/permissoes/servidor";
import { consultarCnpjComCep } from "@/lib/vendas/cnpj-endereco";
import { consultarCepVenda } from "@/lib/vendas/cep";

export async function buscarCepClienteAction(cep: string) {
  await exigirPermissao("vendas.clientes");
  return consultarCepVenda(cep);
}

export async function buscarCnpjClienteAction(cnpj: string) {
  await exigirPermissao("vendas.clientes");
  return consultarCnpjComCep(cnpj);
}
