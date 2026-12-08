/** Mantém todo o conteúdo dentro da área útil de uma única folha A4 paisagem. */
export function ajustarFichaA4(documento: Document) {
  const pagina = documento.querySelector<HTMLElement>(".pagina-ficha");
  const ficha = documento.querySelector<HTMLElement>(".ficha-produto");
  if (!pagina || !ficha) return 1;
  pagina.style.setProperty("--escala-ficha", "1");
  const tamanho = ficha.getBoundingClientRect();
  const largura = Math.max(1, ficha.scrollWidth, tamanho.width);
  const altura = Math.max(1, ficha.scrollHeight, tamanho.height);
  const escala = Math.min(1, (pagina.clientWidth - 1) / largura, (pagina.clientHeight - 1) / altura);
  pagina.style.setProperty("--escala-ficha", String(escala));
  return escala;
}

/** Largura da folha A4 paisagem em px CSS (297 mm). */
const LARGURA_FOLHA_PX = 297 * 96 / 25.4;

/** Na prévia em tela, reduz a folha inteira para caber na largura disponível; a impressão ignora esse zoom. */
export function ajustarPreviaFicha(documento: Document) {
  const largura = documento.documentElement.clientWidth;
  const zoom = largura > 0 ? Math.min(1, largura / LARGURA_FOLHA_PX) : 1;
  documento.documentElement.style.setProperty("--zoom-previa", String(zoom));
  return zoom;
}
