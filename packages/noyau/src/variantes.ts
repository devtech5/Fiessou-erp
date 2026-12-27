export const POINTURES = Array.from({ length: 13 }, (_, i) => String(35 + i));
export const TAILLES_VETEMENT = ["XS", "S", "M", "L", "XL", "XXL", "XXXL"];

const rang = (v: string) => {
  const t = TAILLES_VETEMENT.indexOf(v.toUpperCase());
  return t >= 0 ? t : Number(v.replace(",", "."));
};

/** Range 9 avant 10, et S avant XL. Le reste suit l'ordre alphabétique. */
export function comparerVariantes(a: string, b: string): number {
  const [x, y] = [rang(a), rang(b)];
  if (Number.isNaN(x) || Number.isNaN(y))
    return Number(Number.isNaN(x)) - Number(Number.isNaN(y)) || a.localeCompare(b, "fr", { numeric: true });
  return x - y;
}

export const nomComplet = (a: { nom: string; variante: string | null }) => (a.variante ? `${a.nom}, ${a.variante}` : a.nom);
