/** Les icônes au trait de la page publique, dans un carré de 24. */
const TRAITS = {
  plat: "M4 12h16a8 8 0 0 1-16 0zM8 8V5M12 8V3M16 8V5",
  sac: "M5 8h14l1 13H4zM9 8V6a3 3 0 0 1 6 0v2",
  lit: "M3 20V6M3 16h18v4M21 16v-3a3 3 0 0 0-3-3H9v6",
  auto: "M4 16v-4l2-6h12l2 6v4zM4 12h16M7 16v3M17 16v3",
  tel: "M7 3h10v18H7zM11 18h2",
  croix: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  casque: "M4 17a8 8 0 0 1 16 0zM2 17h20M10 9V6h4v3",
  ok: "M5 13l4 4L19 7",
  bas: "M6 9l6 6 6-6",
  gens: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-5 14-5 14 0M17 4a4 4 0 0 1 0 7M19 15c2 1 3 3 3 6",
  boite: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9",
  courbe: "M4 4v16h16M8 14l4-4 3 3 5-6",
  carte: "M3 6h18v12H3zM3 10h18",
  clef: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  nuage: "M3 3l18 18M8 7a7 7 0 0 1 10 4 4 4 0 0 1 2 7M6 10a4 4 0 0 0 1 8h9",
  pinceau: "M4 20c4 0 5-2 5-4l9-12 2 2-10 11",
  grille: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  ecran: "M3 5h13v10H3zM8 19h4M18 9h4v11h-4z",
  feuille: "M6 3h9l4 4v14H6zM9 11h7M9 15h7",
  porte: "M5 21V3h11v18M3 21h16M12 12h1",
  fleche: "M5 12h14M13 6l6 6-6 6",
  menu: "M4 7h16M4 12h16M4 17h16",
  fermer: "M6 6l12 12M18 6L6 18",
  monter: "M12 19V5M6 11l6-6 6 6",
};
export type Trait = keyof typeof TRAITS;

export const Icone = ({ nom }: { nom: Trait }) => (
  <svg className="pub-trait" viewBox="0 0 24 24" aria-hidden="true">
    <path d={TRAITS[nom]} />
  </svg>
);
