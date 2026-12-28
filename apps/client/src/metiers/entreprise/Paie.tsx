import { useState } from "react";

import {
  absencesDuMois,
  CONTRATS,
  echeanceDeclarations,
  finDeMois,
  formaterF,
  formatJours,
  jourLong,
  libelleMois,
  libelleParts,
  moisDe,
  moisVoisin,
  NATURES_LIGNE,
  nouvelId,
  ORGANISMES,
  preparerBulletin,
  SITUATIONS,
  totauxPaie,
  type Bulletin,
  type Contrat,
  type Entreprise,
  type Etat,
  type LigneBulletin,
  type Moyen,
  type NatureLigne,
  type Paie as EtatPaie,
  type ReglagesPaie,
} from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Choisir, Feuille, Lignes, PasOuvert, PayerAvec, Periode, pluriel } from "./commun.tsx";

const TIENT = ["proprietaire", "gerant", "comptable"];

/** La comptable tient la paie du mois ; chacun retrouve ici ses propres bulletins. */
export function Paie({ etat, argument = "" }: PropsEcran) {
  const { paie, entreprise: e } = etat;
  if (!paie || !e) return <PasOuvert />;
  if (!TIENT.includes(e.role)) return <MesBulletins paie={paie} />;
  if (argument === "bareme") return <Bareme reglages={paie.reglages} />;
  const [, mois, personneId] = /^(\d{4}-\d{2})-(.+)$/.exec(argument) ?? [];
  if (mois && personneId) return <Preparer etat={etat} mois={mois} personneId={personneId} />;
  return <Mois etat={etat} depart={/^\d{4}-\d{2}$/.test(argument) ? argument : moisDe(aujourdhui())} />;
}

function MesBulletins({ paie }: { paie: EtatPaie }) {
  const miens = paie.bulletins.filter((b) => b.annule === null);
  return (
    <>
      <h1>Mes bulletins de paie</h1>
      {miens.length === 0 ? (
        <p>Vos bulletins de paie s’afficheront ici.</p>
      ) : (
        <ListeBulletins bulletins={miens} titre={(b) => libelleMois(b.mois)} />
      )}
    </>
  );
}

const ListeBulletins = ({ bulletins, titre }: { bulletins: Bulletin[]; titre: (b: Bulletin) => string }) => (
  <ul className="liste">
    {bulletins.map((b) => (
      <li key={b.id}>
        <div className="pousse">
          <a href={`#bulletin-${b.id}`}>{titre(b)}</a>
          <p className="doux">Net à payer</p>
        </div>
        <b>{formaterF(b.calcul.net)}</b>
        <EtatBulletin b={b} />
      </li>
    ))}
  </ul>
);
const EtatBulletin = ({ b }: { b: Bulletin }) =>
  b.annule !== null ? (
    <span className="etat annulee">Annulé</span>
  ) : b.payeLe ? (
    <span className="etat payee">Payé</span>
  ) : (
    <span className="etat attente">À payer</span>
  );

function Mois({ etat, depart }: { etat: Etat; depart: string }) {
  const [mois, definirMois] = useState(depart);
  const { enCours, erreur, lancer } = useAction();
  const paie = etat.paie!;
  const e = etat.entreprise!;
  const equipe = e.equipe.filter((c) => c.payeeIci);
  const contratDe = (id: string) => paie.contrats.find((c) => c.personne.id === id);
  const sansContrat = equipe.filter((c) => !contratDe(c.id));
  const duMois = paie.bulletins.filter((b) => b.mois === mois && b.annule === null);
  const aFaire = equipe.filter((c) => {
    const k = contratDe(c.id);
    return k && k.embauche <= finDeMois(mois) && (!k.fin || k.fin >= `${mois}-01`) && !duMois.some((b) => b.personne.id === c.id);
  });
  // On ne fait pas sa propre paie : la comptable laisse la sienne à la direction.
  const possibles = aFaire.filter((c) => e.role === "proprietaire" || c.id !== e.moi?.id);
  const ferme = !paie.reglages.verifie;
  const totaux = totauxPaie(duMois);
  return (
    <>
      <h1>Paie</h1>
      <Periode
        titre={libelleMois(mois)}
        avant={() => definirMois(moisVoisin(mois, -1))}
        apres={mois >= moisDe(aujourdhui()) ? null : () => definirMois(moisVoisin(mois, 1))}
      />
      {ferme && (
        <p className="message">
          Avant le premier bulletin, votre comptable confirme les taux de la CNPS et de l’impôt.{" "}
          <a href="#paie-bareme">Vérifier le barème</a>
        </p>
      )}
      {sansContrat.length > 0 && (
        <section className="pile">
          <h2>Contrats à saisir</h2>
          <ul className="liste">
            {sansContrat.map((c) => (
              <li key={c.id}>
                <span className="pousse">{c.nom}</span>
                {e.role === "proprietaire" ? (
                  <a className="bouton creux" href={`#contrat-${c.id}`} aria-label={`Saisir le contrat de ${c.nom}`}>
                    Saisir
                  </a>
                ) : (
                  <span className="doux">Par le propriétaire</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {aFaire.length > 0 && (
        <section className="pile">
          <h2>Bulletins à établir</h2>
          <Erreur texte={erreur} />
          <ul className="liste">
            {aFaire.map((c) => (
              <li key={c.id}>
                <div className="pousse">
                  {c.nom}
                  <p className="doux">Salaire de base {formaterF(contratDe(c.id)!.salaire)}</p>
                </div>
                {possibles.includes(c) ? (
                  !ferme && (
                    <a className="bouton creux" href={`#paie-${mois}-${c.id}`} aria-label={`Préparer le bulletin de ${c.nom}`}>
                      Préparer
                    </a>
                  )
                ) : (
                  <span className="doux">Par la direction</span>
                )}
              </li>
            ))}
          </ul>
          {!ferme && possibles.length > 1 && (
            <button
              className="bouton large"
              disabled={enCours}
              onClick={() =>
                void lancer(async () => {
                  for (const c of possibles) await noter("bulletin.etabli", bulletinSimple(etat, mois, contratDe(c.id)!, c.poste));
                })
              }
            >
              Établir les {possibles.length} bulletins
            </button>
          )}
        </section>
      )}
      {duMois.length > 0 && (
        <>
          <section className="pile">
            <h2>Bulletins établis</h2>
            <ListeBulletins bulletins={duMois} titre={(b) => b.personne.nom} />
          </section>
          <section className="carte pile">
            <h2>Masse salariale</h2>
            <ul className="somme">
              <li>
                Salaires bruts <b>{formaterF(totaux.brut)}</b>
              </li>
              <li>
                Nets à payer <b>{formaterF(totaux.net)}</b>
              </li>
              <li>
                Coût pour l’entreprise <b>{formaterF(totaux.cout)}</b>
              </li>
            </ul>
          </section>
          <Cotisations etat={etat} mois={mois} dus={{ cnps: totaux.cnps, impot: totaux.impot }} />
        </>
      )}
      {equipe.length === 0 && <p>Ajoutez d’abord votre personnel, dans Personnel.</p>}
      <ul className="liste liens">
        {e.role === "proprietaire" &&
          equipe
            .filter((c) => contratDe(c.id))
            .map((c) => (
              <li key={c.id}>
                <a href={`#contrat-${c.id}`}>Contrat de {c.nom}</a>
              </li>
            ))}
        <li>
          <a href="#paie-bareme">Barème de la paie</a>
        </li>
      </ul>
    </>
  );
}

const avanceDe = (etat: Etat, id: string) => etat.bureau?.avances.find((a) => a.id === id)?.reste ?? 0;
/** Les indemnités du contrat reviennent chaque mois sans qu'on les ressaisisse. */
const lignesDuContrat = (c: Contrat): LigneBulletin[] =>
  c.transport > 0 ? [{ libelle: "Indemnité de transport", montant: c.transport, nature: "non_imposable" }] : [];

/** L'avance est retenue au plus à hauteur du net : un bulletin n'est jamais négatif. */
function bulletinSimple(etat: Etat, mois: string, contrat: Contrat, poste: string) {
  const faire = (avance: number) =>
    preparerBulletin(nouvelId(), mois, contrat, poste, etat.rh!, etat.paie!.reglages.bareme, lignesDuContrat(contrat), avance);
  return faire(Math.min(avanceDe(etat, contrat.personne.id), faire(0).calcul.net));
}

function Preparer({ etat, mois, personneId }: { etat: Etat; mois: string; personneId: string }) {
  const contrat = etat.paie!.contrats.find((c) => c.personne.id === personneId);
  const collegue = etat.entreprise!.equipe.find((c) => c.id === personneId);
  const [lignes, definirLignes] = useState<LigneBulletin[]>(() => (contrat ? lignesDuContrat(contrat) : []));
  const du = avanceDe(etat, personneId);
  const [avance, definirAvance] = useState(() =>
    contrat && collegue && etat.paie!.reglages.verifie ? bulletinSimple(etat, mois, contrat, collegue.poste).avance! : 0,
  );
  const { enCours, erreur, lancer } = useAction();
  const retour = <a className="retour" href={`#paie-${mois}`}>Retour à la paie</a>;
  if (!contrat || !collegue)
    return (
      <>
        <p>Le contrat de cette personne n’est pas encore saisi.</p>
        {retour}
      </>
    );
  let bulletin: ReturnType<typeof preparerBulletin> | null = null;
  let refus: string | null = null;
  try {
    bulletin = preparerBulletin(nouvelId(), mois, contrat, collegue.poste, etat.rh!, etat.paie!.reglages.bareme, lignes, avance);
  } catch (e) {
    refus = (e as Error).message;
  }
  const absences = absencesDuMois(etat.rh!, contrat, mois);
  return (
    <>
      <div className="serre">
        <h1>Bulletin de {contrat.personne.nom}</h1>
        <p>{libelleMois(mois)}</p>
      </div>
      {(absences.joursNonPayes > 0 || absences.congesPris > 0) && (
        <p>
          {absences.joursNonPayes > 0 && `Jours non payés : ${formatJours(absences.joursNonPayes)}. `}
          {absences.congesPris > 0 && `Congés payés pris : ${formatJours(absences.congesPris)}.`}
        </p>
      )}
      <section className="pile">
        <h2>Primes, indemnités et retenues</h2>
        {lignes.length > 0 && (
          <ul className="liste">
            {lignes.map((l, i) => (
              <li key={i}>
                <div className="pousse">
                  {l.libelle}
                  <p className="doux">{NATURES_LIGNE[l.nature]}</p>
                </div>
                <b>{formaterF(l.montant)}</b>
                <button className="lien" aria-label={`Retirer ${l.libelle}`} onClick={() => definirLignes(lignes.filter((x) => x !== l))}>
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary>Ajouter une ligne</summary>
          <form
            className="pile"
            onSubmit={(ev) => {
              ev.preventDefault();
              const f = new FormData(ev.currentTarget);
              const montant = entier(f.get("montant"));
              if (montant === 0) return;
              definirLignes([...lignes, { libelle: String(f.get("libelle")).trim(), montant, nature: f.get("nature") as NatureLigne }]);
              ev.currentTarget.reset();
            }}
          >
            <Choisir titre="Nature" nom="nature" options={NATURES_LIGNE} />
            <Champ titre="Libellé" name="libelle" required pattern=".*\S.*" maxLength={160} placeholder="Prime de rendement" />
            <Champ titre="Montant en F" name="montant" inputMode="numeric" required />
            <button className="bouton creux">Ajouter</button>
          </form>
        </details>
        {du > 0 && (
          <Champ
            titre={`Avance à retenir en F (reste dû : ${formaterF(du)})`}
            inputMode="numeric"
            value={avance || ""}
            onChange={(ev) => definirAvance(Math.min(du, entier(ev.target.value)))}
          />
        )}
      </section>
      <Erreur texte={refus ?? erreur} />
      {bulletin && (
        <>
          <Detail b={{ ...bulletin, retenueAbsence: bulletin.retenueAbsence ?? 0 }} />
          <button
            className="bouton large"
            disabled={enCours}
            onClick={() =>
              void lancer(async () => {
                await noter("bulletin.etabli", bulletin!);
                location.hash = `bulletin-${bulletin!.bulletinId}`;
              })
            }
          >
            Établir le bulletin
          </button>
        </>
      )}
      {retour}
    </>
  );
}

type Montants = Pick<Bulletin, "salaireBase" | "retenueAbsence" | "lignes" | "calcul" | "parts">;
/** Les lignes du bulletin, dans l'ordre où elles se lisent. */
function lignesDe(b: Montants): [string, number, "gain" | "retenue" | "total"][] {
  const de = (n: NatureLigne) => b.lignes.filter((l) => l.nature === n);
  const { calcul: c } = b;
  const toutes: [string, number, "gain" | "retenue" | "total"][] = [
    ["Salaire de base", b.salaireBase, "gain"],
    ["Absences non payées", b.retenueAbsence, "retenue"],
    ...de("imposable").map((l): [string, number, "gain"] => [l.libelle, l.montant, "gain"]),
    ["Salaire brut", c.brut, "total"],
    ["Retraite CNPS", c.cnpsSalarie, "retenue"],
    ["Couverture maladie (CMU)", c.cmuSalarie, "retenue"],
    [`Impôt sur salaire (ITS), ${libelleParts(b.parts)}`, c.impot, "retenue"],
    ...de("non_imposable").map((l): [string, number, "gain"] => [l.libelle, l.montant, "gain"]),
    ...de("retenue").map((l): [string, number, "retenue"] => [l.libelle, l.montant, "retenue"]),
    ["Net à payer", c.net, "total"],
  ];
  return toutes.filter(([, m, sorte]) => m !== 0 || sorte === "total");
}
const Detail = ({ b }: { b: Montants }) => (
  <section className="carte">
    <ul className="somme">
      {lignesDe(b).map(([nom, montant, sorte], i) => (
        <li key={i} className={sorte}>
          {nom} <b>{sorte === "retenue" ? `− ${formaterF(montant)}` : formaterF(montant)}</b>
        </li>
      ))}
    </ul>
  </section>
);

/** Un bulletin établi : le payer, l'imprimer, ou l'annuler tant qu'il n'est pas payé. */
export function BulletinSeul({ etat, argument }: PropsEcran) {
  const [ouvert, definirOuvert] = useState<"paiement" | "annulation" | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const { paie, entreprise: e, bureau } = etat;
  const b = paie?.bulletins.find((x) => x.id === argument);
  if (!b || !e || !bureau)
    return (
      <>
        <p>Ce bulletin est introuvable sur cet appareil.</p>
        <a className="retour" href="#paie">Retour à la paie</a>
      </>
    );
  const agit =
    TIENT.includes(e.role) && b.annule === null && b.payeLe === null && (e.role === "proprietaire" || b.personne.id !== e.moi?.id);
  const lien = { bulletinId: b.id, personne: b.personne };
  return (
    <>
      <div className="serre">
        <h1>Bulletin de {b.personne.nom}</h1>
        <p>
          {libelleMois(b.mois)}
          {b.numero && `, ${b.numero}`}
        </p>
        <p>
          <EtatBulletin b={b} />
        </p>
        {b.payeLe && (
          <p className="doux">
            Le {date(b.payeLe)}, {b.moyen}
          </p>
        )}
        {b.annule !== null && <p>Motif : {b.annule}</p>}
      </div>
      <Detail b={b} />
      <Erreur texte={erreur} />
      {agit && ouvert === null && (
        <button className="bouton large" onClick={() => definirOuvert("paiement")}>
          Payer {formaterF(b.calcul.net)}
        </button>
      )}
      {agit && ouvert === "paiement" && (
        <section className="pile">
          <h2>Mode de règlement</h2>
          <PayerAvec
            bureau={bureau}
            montant={b.calcul.net}
            occupe={enCours}
            payer={(moyen) =>
              void lancer(() => noter("bulletin.paye", { ...lien, mois: b.mois, montant: b.calcul.net, avance: b.avance, moyen }))
            }
          />
          <button className="lien" onClick={() => definirOuvert(null)}>
            Retour
          </button>
        </section>
      )}
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer le bulletin
      </button>
      {agit && ouvert === null && (
        <button className="lien" onClick={() => definirOuvert("annulation")}>
          Annuler ce bulletin
        </button>
      )}
      {agit && ouvert === "annulation" && (
        <form
          className="pile"
          onSubmit={(ev) => {
            ev.preventDefault();
            const raison = String(new FormData(ev.currentTarget).get("raison"));
            void lancer(() => noter("bulletin.annule", { ...lien, raison }));
          }}
        >
          <Champ titre="Motif de l’annulation" name="raison" required pattern=".*\S.*" maxLength={160} />
          <button className="bouton" disabled={enCours}>
            Annuler le bulletin
          </button>
          <button type="button" className="lien" onClick={() => definirOuvert(null)}>
            Garder le bulletin
          </button>
        </form>
      )}
      <a className="retour" href={TIENT.includes(e.role) ? `#paie-${b.mois}` : "#paie"}>Retour à la paie</a>
      <BulletinImprime b={b} entreprise={e} />
    </>
  );
}

function BulletinImprime({ b, entreprise }: { b: Bulletin; entreprise: Entreprise }) {
  const { calcul: c } = b;
  return (
    <Feuille entreprise={entreprise} titre={`Bulletin de paie, ${libelleMois(b.mois)}`}>
      <Lignes
        lignes={[
          ["Numéro", b.numero],
          ["Salarié", b.personne.nom],
          ["Emploi", b.poste],
          ["Catégorie", b.categorie],
          ["Numéro CNPS", b.cnps],
          ["Date d’embauche", jourLong(b.embauche)],
          ["Congés pris dans le mois", formatJours(b.congesPris)],
          ["Solde de congés", b.soldeConges === null ? null : formatJours(b.soldeConges)],
        ]}
      />
      <table>
        <thead>
          <tr>
            <th>Rubrique</th>
            <th>Gains</th>
            <th>Retenues</th>
          </tr>
        </thead>
        <tbody>
          {lignesDe(b).map(([nom, montant, sorte], i) => (
            <tr key={i} className={sorte}>
              <td>{nom}</td>
              <td>{sorte !== "retenue" && formaterF(montant)}</td>
              <td>{sorte === "retenue" && formaterF(montant)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Lignes
        lignes={[
          ["Cotisations de l’employeur (CNPS, CMU)", formaterF(c.chargesPatronales)],
          ["Taxes de l’employeur sur salaires", formaterF(c.taxesEmployeur)],
          ["Coût total pour l’entreprise", formaterF(c.coutTotal)],
          ["Règlement", b.payeLe ? `${b.moyen}, le ${date(b.payeLe)}` : null],
        ]}
      />
      <div className="visas">
        <div>Le salarié</div>
        <div>L’employeur</div>
      </div>
    </Feuille>
  );
}

/** Ce qui est dû à la CNPS et aux impôts, et ce qui est déjà versé. */
function Cotisations({ etat, mois, dus }: { etat: Etat; mois: string; dus: Record<keyof typeof ORGANISMES, number> }) {
  const [ouvert, definirOuvert] = useState<keyof typeof ORGANISMES | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const payer = (organisme: keyof typeof ORGANISMES, montant: number, moyen: Moyen) =>
    void lancer(async () => {
      await noter("cotisations.versees", { organisme, mois, montant, moyen });
      definirOuvert(null);
    });
  return (
    <section className="pile">
      <div className="serre">
        <h2>Déclarations</h2>
        <p className="doux">À verser avant le {jourLong(echeanceDeclarations(mois))}, date à confirmer avec votre comptable.</p>
      </div>
      <Erreur texte={erreur} />
      <ul className="liste">
        {(Object.keys(ORGANISMES) as (keyof typeof ORGANISMES)[]).map((o) => {
          const verse = etat.paie!.versements.filter((v) => v.mois === mois && v.organisme === o).reduce((s, v) => s + v.montant, 0);
          const reste = Math.max(0, dus[o] - verse);
          return (
            <li key={o}>
              <div className="pousse">
                {ORGANISMES[o]}
                {verse > 0 && <p className="doux">Versé : {formaterF(verse)}</p>}
              </div>
              <b>{formaterF(reste)}</b>
              {reste === 0 ? (
                <span className="etat payee">Versé</span>
              ) : (
                ouvert !== o && (
                  <button className="bouton creux" aria-label={`Verser : ${ORGANISMES[o]}`} onClick={() => definirOuvert(o)}>
                    Verser
                  </button>
                )
              )}
              {ouvert === o && (
                <div className="gestes">
                  <PayerAvec bureau={etat.bureau!} montant={reste} occupe={enCours} payer={(m) => payer(o, reste, m)} />
                  <button className="lien" onClick={() => definirOuvert(null)}>
                    Annuler
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const TAUX = [
  ["cnpsRetraiteSalarieBp", "Retraite CNPS, part du salarié"],
  ["cnpsRetraitePatronalBp", "Retraite CNPS, part de l’employeur"],
  ["prestationsFamilialesBp", "Prestations familiales"],
  ["accidentTravailBp", "Accident du travail"],
  ["contributionEmployeurBp", "Contribution employeur"],
  ["taxeApprentissageBp", "Taxe d’apprentissage"],
  ["formationContinueBp", "Formation continue"],
] as const;
const FORFAITS = [
  ["cnpsPlafondMensuel", "Plafond de la retraite, par mois"],
  ["plafondPrestationsMensuel", "Plafond des prestations familiales et accidents"],
  ["cmuSalarie", "CMU, part du salarié"],
  ["cmuPatronal", "CMU, part de l’employeur"],
  ["reductionParDemiPart", "Réduction d’impôt par demi-part"],
] as const;
const enTaux = (bp: number) => (bp / 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** Les taux changent avec la loi : quelqu'un de l'entreprise les confirme. */
function Bareme({ reglages }: { reglages: ReglagesPaie }) {
  const { enCours, erreur, lancer } = useAction();
  const { bareme } = reglages;
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        void lancer(async () => {
          const taux = Object.fromEntries(
            TAUX.map(([cle, nom]) => {
              const v = Number(String(f.get(cle)).replace(",", ".").replace(/\s/g, ""));
              if (!Number.isFinite(v) || v < 0) throw new Error(`Taux à corriger : ${nom}.`);
              return [cle, Math.round(v * 100)];
            }),
          );
          const montants = Object.fromEntries(FORFAITS.map(([cle]) => [cle, entier(f.get(cle))]));
          await noter("reglages.paie", { bareme: { ...bareme, ...taux, ...montants }, verifie: true });
          location.hash = "paie";
        });
      }}
    >
      <div className="serre">
        <h1>Barème de la paie</h1>
        <p>
          Taux de Côte d’Ivoire connus de Fiessou. Votre comptable les compare avec ceux de la CNPS et des impôts, puis les confirme. Un
          bulletin déjà établi garde ses anciens taux.
        </p>
      </div>
      {TAUX.map(([cle, nom]) => (
        <Champ key={cle} titre={`${nom}, en %`} name={cle} inputMode="decimal" defaultValue={enTaux(bareme[cle])} required />
      ))}
      {FORFAITS.map(([cle, nom]) => (
        <Champ key={cle} titre={`${nom}, en F`} name={cle} inputMode="numeric" defaultValue={bareme[cle]} required />
      ))}
      <section className="pile">
        <h2>Tranches de l’impôt sur salaire</h2>
        <ul className="liste">
          {bareme.tranchesImpot.map((t) => (
            <li key={t.seuil}>
              <span className="pousse">Au-delà de {formaterF(t.seuil)}</span>
              <b>{enTaux(t.tauxBp)} %</b>
            </li>
          ))}
        </ul>
      </section>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Confirmer le barème
      </button>
      <a className="retour" href="#paie">Retour à la paie</a>
    </form>
  );
}

/** Le contrat : ce qu'il faut pour les congés et la paie. Seul le propriétaire l'écrit. */
export function ContratSeul({ etat, argument }: PropsEcran) {
  const { paie, entreprise: e } = etat;
  const { enCours, erreur, lancer } = useAction();
  const c = e?.equipe.find((x) => x.id === argument);
  const actuel = paie?.contrats.find((x) => x.personne.id === argument);
  const [type, definirType] = useState<string>(actuel?.type ?? "cdi");
  if (!paie || !c || !c.payeeIci)
    return (
      <>
        <p>Cette personne n’est pas payée par cette entreprise.</p>
        <a className="retour" href="#paie">Retour à la paie</a>
      </>
    );
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        const champ = (nom: string) => String(f.get(nom) ?? "");
        void lancer(async () => {
          const salaire = entier(f.get("salaire"));
          if (salaire === 0) throw new Error("Indiquez le salaire de base.");
          await noter("contrat.enregistre", {
            personne: { id: c.id, nom: c.nom },
            type: champ("type") as Contrat["type"],
            embauche: champ("embauche"),
            fin: champ("fin") || null,
            situation: champ("situation") as Contrat["situation"],
            enfants: entier(f.get("enfants")),
            cnps: champ("cnps"),
            categorie: champ("categorie"),
            salaire,
            transport: entier(f.get("transport")),
          });
          location.hash = "paie";
        });
      }}
    >
      <div className="serre">
        <h1>Contrat de {c.nom}</h1>
        <p>{c.poste}</p>
      </div>
      <Choisir titre="Type de contrat" nom="type" options={CONTRATS} defaut={type} changer={definirType} />
      <div className="deux">
        <Champ titre="Date d’embauche" name="embauche" type="date" defaultValue={actuel?.embauche} required />
        <Champ
          titre={type === "cdi" ? "Fin (facultatif)" : "Fin du contrat"}
          name="fin"
          type="date"
          defaultValue={actuel?.fin ?? ""}
          required={type === "cdd" || type === "stage"}
        />
      </div>
      <Champ titre="Salaire de base brut par mois, en F" name="salaire" inputMode="numeric" defaultValue={actuel?.salaire} required />
      <Champ titre="Indemnité de transport par mois, en F" name="transport" inputMode="numeric" defaultValue={actuel?.transport} />
      <div className="deux">
        <Choisir titre="Situation familiale" nom="situation" options={SITUATIONS} defaut={actuel?.situation} />
        <Champ titre="Enfants à charge" name="enfants" inputMode="numeric" defaultValue={actuel?.enfants ?? 0} />
      </div>
      <Champ titre="Numéro CNPS (facultatif)" name="cnps" maxLength={40} defaultValue={actuel?.cnps} />
      <Champ titre="Catégorie (facultatif)" name="categorie" maxLength={40} defaultValue={actuel?.categorie} />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer le contrat
      </button>
      <a className="retour" href="#paie">Retour à la paie</a>
    </form>
  );
}

export const resumePaie = (paie: EtatPaie, mois: string) => {
  const aPayer = paie.bulletins.filter((b) => b.annule === null && b.payeLe === null && b.mois <= mois);
  return aPayer.length > 0 ? `${pluriel(aPayer.length, "bulletin")} à payer` : "À jour";
};
