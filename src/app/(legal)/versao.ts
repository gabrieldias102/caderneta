/** "2026-12-10" → "10 de dezembro de 2026". */
export const fmtData = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
