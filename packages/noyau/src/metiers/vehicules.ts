/** Les catégories de Tobi Drive. Une clé ne change jamais : les fiches la portent. */
export const CATEGORIES_VEHICULE = {
  berline: "Berline",
  van: "Van, minibus",
  limousine: "Limousine",
  moto: "Moto",
  tricycle: "Tricycle",
  camionnette: "Camionnette",
} as const;
export type CategorieVehicule = keyof typeof CATEGORIES_VEHICULE;
