import { z } from "zod";

import type { Depot } from "./depot.ts";
import type { Entreprise } from "./profil.ts";
import type { Operation } from "./operations.ts";

/** De petits paquets : un réseau faible en laisse passer un, puis le suivant. */
export const TAILLE_PAQUET = 50;

/** Les opérations sont validées une par une : une seule mauvaise ne bloque pas les autres. */
export const schemaEnvoi = z.object({
  appareil: z.object({ id: z.uuid(), nom: z.string().trim().min(1).max(80) }),
  depuis: z.int().min(0),
  /** Dernière réponse bien reçue : le serveur sait ainsi quelles parts l'appareil applique. */
  tour: z.uuid().nullable(),
  operations: z.array(z.looseObject({ id: z.uuid() })).max(TAILLE_PAQUET),
});
export interface Envoi {
  appareil: { id: string; nom: string };
  depuis: number;
  tour: string | null;
  operations: Operation[];
}

export type OperationRecue = Operation & { rang: number; appareilId: string; auteur: string };

export interface Reponse {
  recues: { id: string; rang: number; faiteLe: number }[];
  refusees: { id: string; raison: string }[];
  operations: OperationRecue[];
  /** Dernier rang couvert par cette réponse. */
  rang: number;
  reste: boolean;
  tour: string;
  /** Numéro de cette caisse, attribué une fois pour toutes par le serveur. */
  caisse: number;
  parts: { articleId: string; quantite: number }[];
  appareils: { id: string; nom: string; vuLe: number; par: string }[];
  entreprise: Entreprise;
}

/** Envoie tout ce qui attend, puis reçoit tout ce qui manque. Rend le nombre d'opérations envoyées. */
export async function synchroniser(
  depot: Pick<Depot, "preparerEnvoi" | "integrer" | "enAttente">,
  echanger: (envoi: Envoi) => Promise<Reponse>,
): Promise<number> {
  let envoyees = 0;
  for (;;) {
    const envoi = await depot.preparerEnvoi(TAILLE_PAQUET);
    const reponse = await echanger(envoi);
    await depot.integrer(reponse);
    envoyees += reponse.recues.length;
    const progres = reponse.recues.length + reponse.refusees.length;
    if (envoi.operations.length > 0 && progres === 0) throw new Error("Le serveur n’a pas répondu pour ces opérations");
    if (!reponse.reste && (await depot.enAttente()) === 0) return envoyees;
  }
}
