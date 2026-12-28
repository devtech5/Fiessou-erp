import { useEffect, useState } from "react";

import {
  balance,
  enCsv,
  finDeMois,
  formaterF,
  inverser,
  jourLong,
  JOURNAUX,
  libelleMois,
  moisDe,
  moisVoisin,
  nomCompte,
  nouvelId,
  PLAN_SYSCOHADA,
  resultat,
  type EcritureComptable,
  type Entreprise,
  type Journal,
} from "@fiessou/noyau";

import { lireComptabilite, noter } from "../../magasin.ts";
import { entier, Erreur, telechargerCsv, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Choisir, Feuille, Periode } from "../entreprise/commun.tsx";

const VUES = { journal: "Journaux", livre: "Grand livre", balance: "Balance" } as const;
type Vue = keyof typeof VUES;
const F = (n: number) => (n === 0 ? "" : n.toLocaleString("fr-FR"));

export function Ecritures({ etat, argument }: PropsEcran) {
  const [ecritures, definir] = useState<EcritureComptable[] | null>(null);
  const [mois, definirMois] = useState(moisDe(aujourdhui()));
  const [vue, definirVue] = useState<Vue>("journal");
  const [journal, definirJournal] = useState<Journal | "tous">("tous");
  const [compte, definirCompte] = useState("");
  useEffect(() => {
    let present = true;
    void lireComptabilite().then((e) => present && definir(e));
    return () => void (present = false);
  }, [etat]);
  if (argument === "nouvelle") return <OperationDiverse />;
  const [debut, fin] = [`${mois}-01`, finDeMois(mois)];
  const toutes = ecritures ?? [];
  const duMois = toutes.filter((e) => e.jour >= debut && e.jour <= fin);
  const comptes = balance(toutes, debut, fin);
  const r = resultat(comptes);
  const aVentiler = comptes.find((c) => c.compte === "471")?.solde ?? 0;
  const montrees = duMois.filter((e) => journal === "tous" || e.journal === journal);
  const exporter = () =>
    telechargerCsv(
      `ecritures-${mois}`,
      enCsv([
        ["Date", "Journal", "Pièce", "Compte", "Nom du compte", "Libellé", "Débit", "Crédit"],
        ...duMois.flatMap((e) => e.lignes.map((l) => [e.jour, e.journal, e.piece, l.compte, nomCompte(l.compte), e.libelle, l.debit, l.credit])),
      ]),
    );
  return (
    <>
      <h1>Journaux comptables</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definirMois(moisVoisin(mois, -1))}
        apres={mois < moisDe(aujourdhui()) ? () => definirMois(moisVoisin(mois, 1)) : null}
      />
      <section className="caisse">
        <span>{r.resultat >= 0 ? "Bénéfice du mois" : "Perte du mois"}</span>
        <b>{formaterF(Math.abs(r.resultat))}</b>
        <ul>
          <li>
            Produits <b>{formaterF(r.produits)}</b>
          </li>
          <li>
            Charges <b>{formaterF(r.charges)}</b>
          </li>
        </ul>
      </section>
      {aVentiler !== 0 && (
        <p className="message">
          {formaterF(Math.abs(aVentiler))} sont au compte 471, en attente : votre comptable les classe par une opération diverse.
        </p>
      )}
      <div className="onglets" role="group" aria-label="Affichage">
        {(Object.keys(VUES) as Vue[]).map((v) => (
          <button key={v} aria-pressed={vue === v} onClick={() => definirVue(v)}>
            {VUES[v]}
          </button>
        ))}
      </div>
      {vue === "journal" && (
        <>
          <Choisir
            titre="Journal"
            nom="journal"
            options={{ tous: "Tous les journaux", ...JOURNAUX }}
            defaut={journal}
            changer={(j) => definirJournal(j as Journal | "tous")}
          />
          {montrees.length === 0 && ecritures && <p className="doux">Aucune écriture sur ce mois.</p>}
          <TableEcritures ecritures={montrees} />
        </>
      )}
      {vue === "livre" && (
        <>
          <label className="champ">
            Compte
            <select value={compte} onChange={(e) => definirCompte(e.target.value)}>
              <option value="">Choisir un compte</option>
              {comptes.map((c) => (
                <option key={c.compte} value={c.compte}>
                  {c.compte} {nomCompte(c.compte)}
                </option>
              ))}
            </select>
          </label>
          {compte && <GrandLivre ecritures={duMois} compte={compte} ouverture={comptes.find((c) => c.compte === compte)?.ouverture ?? 0} />}
        </>
      )}
      {vue === "balance" && <Balance comptes={comptes} />}
      <a className="bouton large" href="#ecritures-nouvelle">
        Opération diverse
      </a>
      <button className="bouton creux large" disabled={duMois.length === 0} onClick={exporter}>
        Exporter vers Excel
      </button>
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer la balance
      </button>
      <p className="doux">
        Ces écritures viennent des ventes, factures, dépenses et mouvements déjà saisis. Les salaires y entrent quand ils sont payés, et les
        stocks ne sont pas valorisés. Un expert-comptable doit les vérifier avant toute déclaration.
      </p>
      <Feuille entreprise={etat.entreprise as Entreprise} titre={`Balance, ${libelleMois(mois)}`}>
        <Balance comptes={comptes} />
      </Feuille>
    </>
  );
}

function TableEcritures({ ecritures }: { ecritures: EcritureComptable[] }) {
  const [combien, definirCombien] = useState(100);
  const { enCours, erreur, lancer } = useAction();
  if (ecritures.length === 0) return null;
  const contrepasser = (e: EcritureComptable) =>
    void lancer(() =>
      noter("ecriture.passee", {
        ecritureId: nouvelId(),
        jour: aujourdhui(),
        libelle: `Contre-passation, ${e.libelle}`.slice(0, 160),
        lignes: inverser(e.lignes),
        contrepasse: e.id,
      }),
    );
  return (
    <>
      <Erreur texte={erreur} />
      <div className="defile">
        <table className="tableau ecritures">
          <thead>
            <tr>
              <th>Compte</th>
              <th>Débit</th>
              <th>Crédit</th>
            </tr>
          </thead>
          {ecritures.slice(0, combien).map((e) => (
            <tbody key={e.id}>
              <tr>
                <th colSpan={3} scope="rowgroup">
                  {jourLong(e.jour)}, {[JOURNAUX[e.journal], e.piece, e.libelle].filter(Boolean).join(", ")}
                  {e.diverse && !e.contrepassee && (
                    <button className="lien" disabled={enCours} onClick={() => contrepasser(e)}>
                      Contre-passer
                    </button>
                  )}
                </th>
              </tr>
              {e.lignes.map((l, i) => (
                <tr key={i}>
                  <td>
                    {l.compte} {nomCompte(l.compte)}
                  </td>
                  <td>{F(l.debit)}</td>
                  <td>{F(l.credit)}</td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      {ecritures.length > combien && (
        <button className="lien" onClick={() => definirCombien(combien + 200)}>
          Afficher la suite
        </button>
      )}
    </>
  );
}

function GrandLivre({ ecritures, compte, ouverture }: { ecritures: EcritureComptable[]; compte: string; ouverture: number }) {
  let solde = ouverture;
  const lignes = ecritures.flatMap((e) =>
    e.lignes
      .filter((l) => l.compte === compte)
      .map((l) => {
        solde += l.debit - l.credit;
        return { e, l, solde };
      }),
  );
  return (
    <div className="defile">
      <table className="tableau ecritures">
        <thead>
          <tr>
            <th>Date et libellé</th>
            <th>Débit</th>
            <th>Crédit</th>
            <th>Solde</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Solde d’ouverture</td>
            <td />
            <td />
            <td>{texteSolde(ouverture)}</td>
          </tr>
          {lignes.map(({ e, l, solde: apres }, i) => (
            <tr key={i}>
              <td>
                {jourLong(e.jour)}, {[e.piece, e.libelle].filter(Boolean).join(", ")}
              </td>
              <td>{F(l.debit)}</td>
              <td>{F(l.credit)}</td>
              <td>{texteSolde(apres)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
const texteSolde = (n: number) => (n === 0 ? "0" : `${Math.abs(n).toLocaleString("fr-FR")} ${n > 0 ? "D" : "C"}`);

function Balance({ comptes }: { comptes: ReturnType<typeof balance> }) {
  const total = (f: (c: (typeof comptes)[number]) => number) => comptes.reduce((s, c) => s + f(c), 0);
  const reprise = comptes.some((c) => c.ouverture !== 0);
  return (
    <div className="defile">
      <table className={`tableau ecritures balance ${reprise ? "" : "neuve"}`}>
        <thead>
          <tr>
            <th>Compte</th>
            {reprise && <th>Ouverture</th>}
            <th>Débit</th>
            <th>Crédit</th>
            <th>Solde</th>
          </tr>
        </thead>
        <tbody>
          {comptes.map((c) => (
            <tr key={c.compte}>
              <td>
                {c.compte} {nomCompte(c.compte)}
              </td>
              {reprise && <td>{texteSolde(c.ouverture)}</td>}
              <td>{F(c.debit)}</td>
              <td>{F(c.credit)}</td>
              <td>{texteSolde(c.solde)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td>
            {reprise && <td />}
            <td>{F(total((c) => c.debit))}</td>
            <td>{F(total((c) => c.credit))}</td>
            <td />
          </tr>
        </tbody>
      </table>
      <p className="doux">D : solde débiteur. C : solde créditeur.</p>
    </div>
  );
}

const VIDE = { compte: "", debit: 0, credit: 0 };
function OperationDiverse() {
  const [lignes, definirLignes] = useState([VIDE, VIDE]);
  const { enCours, erreur, lancer } = useAction();
  const changer = (i: number, partie: Partial<typeof VIDE>) => definirLignes(lignes.map((l, j) => (i === j ? { ...l, ...partie } : l)));
  const [debit, credit] = (["debit", "credit"] as const).map((s) => lignes.reduce((t, l) => t + l[s], 0)) as [number, number];
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const utiles = lignes.filter((l) => l.compte || l.debit || l.credit).map((l) => ({ ...l, compte: l.compte.split(" ")[0]! }));
          if (utiles.some((l) => !/^[1-8]\d{1,9}$/.test(l.compte))) throw new Error("Donnez un numéro de compte à chaque ligne.");
          if (utiles.some((l) => l.debit > 0 === l.credit > 0)) throw new Error("Chaque ligne porte un débit ou un crédit, pas les deux.");
          if (utiles.length < 2 || debit !== credit) throw new Error("Le total des débits doit être égal au total des crédits.");
          await noter("ecriture.passee", { ecritureId: nouvelId(), jour: String(f.get("jour")), libelle: String(f.get("libelle")), lignes: utiles });
          location.hash = "ecritures";
        });
      }}
    >
      <h1>Opération diverse</h1>
      <p>Pour ce que Fiessou ne connaît pas : amortissement, régularisation, compte d’attente à classer.</p>
      <Champ titre="Date" name="jour" type="date" defaultValue={aujourdhui()} max={aujourdhui()} required />
      <Champ titre="Libellé" name="libelle" required pattern=".*\S.*" maxLength={160} />
      <datalist id="comptes">
        {PLAN_SYSCOHADA.filter(([n]) => n.length >= 3).map(([n, nom]) => (
          <option key={n} value={`${n} ${nom}`} />
        ))}
      </datalist>
      {lignes.map((l, i) => (
        <fieldset key={i} className="carte pile">
          <Champ titre={`Compte ${i + 1}`} list="comptes" value={l.compte} onChange={(e) => changer(i, { compte: e.target.value })} />
          <div className="deux">
            <Champ titre="Débit" inputMode="numeric" value={l.debit || ""} onChange={(e) => changer(i, { debit: entier(e.target.value) })} />
            <Champ titre="Crédit" inputMode="numeric" value={l.credit || ""} onChange={(e) => changer(i, { credit: entier(e.target.value) })} />
          </div>
        </fieldset>
      ))}
      <button type="button" className="bouton creux" onClick={() => definirLignes([...lignes, VIDE])}>
        Ajouter une ligne
      </button>
      <ul className="somme carte">
        <li>
          Total débit <b>{formaterF(debit)}</b>
        </li>
        <li>
          Total crédit <b>{formaterF(credit)}</b>
        </li>
      </ul>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Passer l’écriture
      </button>
      <a className="retour" href="#ecritures">Annuler</a>
    </form>
  );
}
