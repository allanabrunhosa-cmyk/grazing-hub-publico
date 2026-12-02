import { ReciboRescisao } from "./recibo-rescisao";

export const metadata = { title: "Documentos da rescisão | Grazing Table & Co", robots: { index: false, follow: false }, referrer: "no-referrer" as const };

/** Página pública do colaborador desligado. O link pessoal fica no fragmento da URL e nunca chega ao servidor na navegação. */
export default function ReceberRescisaoPage() {
  return <main className="tela-login px-4 py-6"><ReciboRescisao /></main>;
}
