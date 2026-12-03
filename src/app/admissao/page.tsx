import { FormularioAdmissao } from "./formulario-admissao";

export const metadata = { title: "Admissão | Grazing Table & Co", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** Página pública do candidato. O link pessoal fica no fragmento da URL e nunca chega ao servidor na navegação. */
export default function AdmissaoPublicaPage() {
  return <main className="tela-login px-4 py-6"><FormularioAdmissao /></main>;
}
