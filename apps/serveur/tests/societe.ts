import { expect } from "vitest";

import { Depot, nouvelId, synchroniser, type Acces, type Compte, type Envoi, type Reponse } from "@fiessou/noyau";

import { baseMemoire } from "../../../packages/noyau/tests/aide.ts";
import { codes, compteVerifie, navigateur, type Application } from "./aide.ts";

let suite = 0;
/** Une société avec son patron, et un appareil par personne. */
export async function societe(app: Application, { metier = "bureau", taille = "entreprise" } = {}) {
  const patron = await compteVerifie(app);
  const id = nouvelId();
  await patron.appeler(`/entreprises/${id}`, { nom: "Lagune Services", metier, taille }, "PUT");
  const depot = await Depot.ouvrir(baseMemoire());
  const synchro = () => synchroniser(depot, (x) => patron.synchro(id, x));
  await synchro();

  const embaucher = async (nom: string, acces: Acces, service: string | null = null) => {
    const personneId = nouvelId();
    const telephone = `+22505${String(++suite).padStart(8, "0")}`;
    const fiche = { nom, telephone, affectations: [{ entrepriseId: id, poste: nom, service, acces }], payeePar: id, salaire: 150_000 };
    expect((await patron.appeler(`/personnel/${personneId}`, fiche, "PUT")).status).toBe(200);
    const n = navigateur(app);
    await n.appeler("/auth/phone-number/send-otp", { phoneNumber: telephone });
    expect((await n.appeler("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone) })).status).toBe(200);
    const sien = await Depot.ouvrir(baseMemoire());
    const envoyer = async (envoi: Envoi) => {
      const r = await n.appeler(`/entreprises/${id}/synchro`, envoi);
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as Reponse;
    };
    const synchroSienne = () => synchroniser(sien, envoyer);
    await synchroSienne();
    const compte = async () => (await (await n.appeler("/compte")).json()) as Compte;
    return { moi: { id: personneId, nom }, appeler: n.appeler, depot: sien, synchro: synchroSienne, envoyer, compte };
  };
  return { id, patron, depot, synchro, embaucher };
}
