import { jourDe, type EtatRestaurant } from "@fiessou/noyau";

/** Les chiffres montrés sur l'accueil. */
export const bonsAPreparer = ({ lignes }: EtatRestaurant) =>
  new Set(lignes.filter((l) => l.etat === "prepare").map((l) => l.bonId)).size;

export const reservationsDuJour = ({ reservations }: EtatRestaurant) =>
  reservations.filter((r) => r.etat === "attendue" && jourDe(r.debut) === jourDe(Date.now())).length;
