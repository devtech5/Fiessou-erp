import { formaterF, libelleMois, moisDe, modulesPour, type Etat } from "@fiessou/noyau";

import { IconePleine } from "../../ecrans/IconePleine.tsx";
import { aujourdhui, pluriel } from "./commun.tsx";
import { congesADecider } from "./Conges.tsx";
import { etatDe } from "./Presences.tsx";

interface Ligne {
  cle: string;
  nom: string;
  valeur: string;
  detail: string;
  presse?: boolean;
}

/** Ce que l'équipe demande aujourd'hui : qui est là, qui attend une réponse, qui reste à payer. */
function lignes(etat: Etat): Ligne[] {
  const { rh, paie, entreprise } = etat;
  const e = entreprise!;
  const jour = aujourdhui();
  const ouverts = new Set(modulesPour(e).map((m) => m.cle));
  const liste: Ligne[] = [];
  if (rh && ouverts.has("presences")) {
    const jours = e.equipe.map((c) => etatDe(rh, paie, c.id, jour).etat);
    const presents = jours.filter((x) => x === "present").length;
    const attendus = presents + jours.filter((x) => x === "absent" || x === "avenir").length;
    const enConge = jours.filter((x) => x === "conge").length;
    liste.push({
      cle: "presences",
      nom: "Présents aujourd’hui",
      valeur: attendus > 0 ? `${presents} sur ${attendus}` : "Repos",
      detail: enConge > 0 ? `${enConge} en congé` : "Personne en congé",
    });
  }
  if (rh && ouverts.has("conges")) {
    const n = congesADecider(rh, e).length;
    liste.push({ cle: "conges", nom: "Congés à approuver", valeur: String(n), detail: n > 0 ? "Votre réponse est attendue" : "Aucune demande", presse: n > 0 });
  }
  if (paie && ouverts.has("paie")) {
    const mois = moisDe(jour);
    const actifs = paie.bulletins.filter((b) => b.annule === null);
    const dus = actifs.filter((b) => b.payeLe === null);
    liste.push({
      cle: "paie",
      nom: "Paie",
      valeur: dus.length > 0 ? formaterF(dus.reduce((s, b) => s + b.calcul.net, 0)) : actifs.some((b) => b.mois === mois) ? "Réglée" : "À préparer",
      detail: dus.length > 0 ? `${pluriel(dus.length, "bulletin")} à payer` : libelleMois(mois),
    });
  }
  return liste;
}

/** La grande tuile de l'accueil : les employés, puis leurs trois sujets du jour. */
export function TuileEmployes({ etat, nom }: { etat: Etat; nom: string }) {
  const n = etat.entreprise!.equipe.length;
  return (
    <section className="tuile-large">
      <a href="#personnel">
        <IconePleine cle="personnel" />
        <span>{nom}</span>
        <small>{n > 0 ? pluriel(n, "personne") : "Ajouter une personne"}</small>
      </a>
      <ul>
        {lignes(etat).map((l) => (
          <li key={l.cle}>
            <a href={`#${l.cle}`}>
              <span>
                {l.nom}
                <small>{l.detail}</small>
              </span>
              <b className={l.presse ? "presse" : ""}>{l.valeur}</b>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
