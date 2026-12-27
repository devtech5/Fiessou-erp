import { formaterF, MOYENS, type Bureau, type Demande, type Entreprise, type Moyen, type Statut } from "@fiessou/noyau";

export const STATUTS: Record<Statut, string> = {
  attente: "Attend la direction",
  validee: "Validé, à payer",
  payee: "Payé",
  refusee: "Refusé",
  annulee: "Retiré",
};
export const EtatDemande = ({ statut }: { statut: Statut }) => <span className={`etat ${statut}`}>{STATUTS[statut]}</span>;

export const somme = (liste: readonly { montant: number }[]) => liste.reduce((s, x) => s + x.montant, 0);
export const pluriel = (n: number, nom: string) => `${n} ${nom}${n > 1 ? "s" : ""}`;
export const enCours = (d: Demande) => d.statut === "attente" || d.statut === "validee";

/** Le propriétaire décide de tout. Un gérant ne valide pas sa propre demande. */
export const peutDecider = (e: Entreprise, d: Demande) =>
  d.statut === "attente" && (e.role === "proprietaire" || (e.role === "gerant" && d.demandeur.id !== e.moi?.id));
export const peutPayer = (e: Entreprise, d: Demande) =>
  d.statut === "validee" && (e.role === "proprietaire" || e.role === "gerant" || e.role === "comptable");

/** Un bouton par endroit où il y a de l'argent, avec ce qu'il en reste. */
export function PayerAvec({
  bureau,
  montant,
  occupe,
  payer,
}: {
  bureau: Bureau;
  montant: number;
  occupe: boolean;
  payer: (m: Moyen) => void;
}) {
  return (
    <div className="choix">
      {(Object.keys(MOYENS) as Moyen[]).map((m) => {
        const reste = bureau.soldes.find((s) => s.moyen === m)!.montant;
        return (
          <button key={m} type="button" disabled={occupe} onClick={() => payer(m)}>
            {MOYENS[m]}
            <span className="doux">{reste >= montant ? `Il y a ${formaterF(reste)}` : `Pas assez : ${formaterF(Math.max(0, reste))}`}</span>
          </button>
        );
      })}
    </div>
  );
}
