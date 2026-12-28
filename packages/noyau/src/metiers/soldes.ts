import { MOYENS, type Moyen } from "../champs.ts";
import type { Base } from "../depot.ts";

export interface Solde {
  moyen: Moyen;
  nom: string;
  montant: number;
}

/** Une transaction mobile money compte si elle n'est ni annulée, ni refusée, ni en attente d'accord. */
export const FAITES = `mobile_transaction t LEFT JOIN mobile_decision d ON d.id = t.id
  WHERE (t.a_valider = 0 OR d.accord = 1) AND t.id NOT IN (SELECT id FROM mobile_annulation)`;

/** Ce qu'il y a dans chaque caisse, depuis le premier jour : la trésorerie et le mobile money lisent le même chiffre. */
export async function lireSoldes(base: Base): Promise<Solde[]> {
  const soldes = new Map(
    (
      await base.lire<{ nom: string; montant: number }>(
        `SELECT nom, sum(montant) AS montant FROM (
           SELECT moyen AS nom, CASE genre WHEN 'depense' THEN -montant ELSE montant END AS montant FROM ecriture WHERE genre <> 'credit'
           UNION ALL SELECT vers, montant FROM fonds WHERE vers IS NOT NULL
           UNION ALL SELECT de, -montant FROM fonds WHERE de IS NOT NULL
           UNION ALL SELECT '${MOYENS.especes}', t.especes FROM ${FAITES}
           UNION ALL SELECT t.compte, -t.especes FROM ${FAITES}
         ) GROUP BY nom`,
      )
    ).map((s) => [s.nom, s.montant]),
  );
  return (Object.keys(MOYENS) as Moyen[]).map((m) => ({ moyen: m, nom: MOYENS[m], montant: soldes.get(MOYENS[m]) ?? 0 }));
}
