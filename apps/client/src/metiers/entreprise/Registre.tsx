import { useEffect, useState, type ComponentType, type ReactNode } from "react";

import {
  alerteDe,
  aEncaisser,
  aRegler,
  avecLots,
  avecNegoce,
  concernes,
  coutDe,
  coutMoyen,
  encaisseDe,
  estScellee,
  fichesLiees,
  formaterF,
  gestesPossibles,
  modulesPour,
  montantCalcule,
  nomDeFiche,
  nouvelId,
  peutCreer,
  peutModifier,
  peutNoter,
  peutSuivre,
  registreDe,
  registresDu,
  REGISTRES,
  soldeDe,
  statutDe,
  vide,
  type Entreprise,
  type Etat,
  type Fiche,
  type Fichier,
  type Ligne,
  type Point,
  type Moyen,
  type Registre,
  type StatutRegistre,
  type Valeurs,
} from "@fiessou/noyau";

import { Moyens } from "../../ecrans/Clients.tsx";
import { ChercherDans, Tableau, Tete, type Colonne } from "../../ecrans/Page.tsx";
import { lirePhotoFiche, noter, noterTout } from "../../magasin.ts";
import { date, entier, Erreur, heure, useAction, type PropsEcran, sansAccent } from "../../outils.tsx";
import { preparerPhoto } from "../restaurant/Photo.tsx";
import { affiche, champsOuverts, estOuvert, lien, rangerValeurs, Saisie, valeursDeDepart } from "./champs.tsx";
import { aujourdhui, Champ, Exige, Feuille, Lignes, PasOuvert, PayerAvec, pluriel } from "./commun.tsx";

import { BoutonFichier, LienFichier } from "./Fichiers.tsx";

/**
 * L'écran de tous les registres : la liste, une fiche, sa saisie. Ce qu'il
 * montre vient de la définition du registre, jamais d'un écran à part.
 *
 * Adresses : #projets, #projets-<fiche>, #projets-liste.<registre>,
 * #projets-nouveau.<registre>.<champ>.<fiche mère>, #projets-modifier.<fiche>.
 *
 * Un métier peut donner ses propres écrans à un registre (voir `EcransPropres`).
 */
export function ecranRegistre(module: string, propres: EcransPropres = {}) {
  return function EcranRegistre({ etat, argument = module }: PropsEcran) {
    const [geste, cle, champ, mere] = argument.split(".");
    const e = etat.entreprise!;
    if (!modulesPour(e).some((m) => m.cle === module)) return <PasOuvert />;
    const f = etat.fiches.find((x) => x.id === (geste === "modifier" ? cle : argument));
    const propre = propres[(geste === "liste" || geste === "nouveau" ? cle : f?.registre) ?? registresDu(module)[0]![0]] ?? {};
    const Saisir = propre.formulaire ?? Formulaire;
    if (geste === "nouveau" && registreDe(cle!)) {
      const parent = etat.fiches.find((x) => x.id === mere);
      return <Saisir etat={etat} cle={cle!} connues={parent ? { [champ!]: { id: parent.id, nom: nomDeFiche(parent) } } : {}} />;
    }
    if (geste === "modifier" && f && peutModifier(f, acteur(e))) return <Saisir etat={etat} cle={f.registre} fiche={f} />;
    const Montrer = propre.fiche ?? UneFiche;
    if (argument !== module && geste !== "liste")
      return f ? (
        <Montrer etat={etat} f={f} />
      ) : (
        <>
          <p>Cette fiche est introuvable sur cet appareil.</p>
          <a className="retour" href={`#${module}`}>Retour à la liste</a>
        </>
      );
    const Lister = propre.liste ?? Liste;
    return <Lister etat={etat} module={module} choisi={geste === "liste" ? cle : undefined} />;
  };
}

export interface PropsFormulaire {
  etat: Etat;
  cle: string;
  connues?: Valeurs;
  fiche?: Fiche;
}
/** Les écrans d'un métier, par registre. Ce qui manque prend l'écran commun. */
export type EcransPropres = Record<
  string,
  {
    liste?: ComponentType<{ etat: Etat; module: string; choisi?: string }>;
    formulaire?: ComponentType<PropsFormulaire>;
    fiche?: ComponentType<{ etat: Etat; f: Fiche }>;
  }
>;

export const acteur = (e: Entreprise) => ({ role: e.role, personneId: e.moi?.id ?? null });
export const adresseDe = (f: Pick<Fiche, "id" | "registre">) => `#${registreDe(f.registre)!.module}-${f.id}`;

export function EtatFiche({ f }: { f: Fiche }) {
  const s = statutDe(f);
  if (!s) return null;
  // « À approuver », « À payer » : quelqu'un doit agir.
  const ton = s.clos === "bien" ? "payee" : s.clos === "mal" ? "annulee" : s.nom.startsWith("À") ? "attente" : "";
  return <span className={`etat ${ton}`}>{s.nom}</span>;
}
export const texteAlerte = (jours: number) =>
  jours < 0 ? `En retard de ${pluriel(-jours, "jour")}` : jours === 0 ? "Aujourd’hui" : jours === 1 ? "Demain" : `Dans ${jours} jours`;

export function LigneFiche({ f, etat, avecRegistre = false }: { f: Fiche; etat: Etat; avecRegistre?: boolean }) {
  const r = registreDe(f.registre)!;
  const alerte = alerteDe(f, aujourdhui());
  const solde = soldeDe(f, etat.fiches);
  const seuil = r.solde && Number(f.valeurs[r.solde.seuil] ?? 0);
  const sous = [
    avecRegistre ? r.nom : "",
    ...(r.sous ?? []).map((cle) =>
      affiche(
        r.champs.find((c) => c.cle === cle)!,
        f.valeurs,
      ),
    ),
  ].filter(Boolean);
  const montant = r.montant ? f.valeurs[r.montant] : null;
  return (
    <li>
      <div className="tete">
        <div className="pousse">
          <a href={adresseDe(f)}>{nomDeFiche(f)}</a>
          <p className="doux">{sous.join(", ")}</p>
        </div>
        <div className="serre droite">
          {typeof montant === "number" && <b>{formaterF(montant)}</b>}
          {solde !== null && <span className={`etat ${solde <= (seuil || 0) ? "attente" : ""}`}>Reste {solde}</span>}
          {alerte !== null && <span className="etat attente">{texteAlerte(alerte)}</span>}
          <EtatFiche f={f} />
        </div>
      </div>
    </li>
  );
}


/** Les modules qui prolongent un registre, à une pastille de distance : la relation client passe du prospect au client. */
const SUITES: Record<string, string[]> = { affaires: ["prospection", "clients"] };

export function Liste({ etat, module, choisi }: { etat: Etat; module: string; choisi?: string }) {
  const e = etat.entreprise!;
  const [recherche, definirRecherche] = useState("");
  const onglets = registresDu(module).filter(([cle, r]) => peutCreer(r, e.role) || etat.fiches.some((f) => f.registre === cle));
  const [cle, r] = onglets.find(([c]) => c === choisi) ?? onglets[0] ?? registresDu(module)[0]!;
  const siens = modulesPour(e);
  const nomModule = siens.find((m) => m.cle === module)?.nom ?? r.nom;
  const suites = siens.filter((m) => SUITES[module]?.includes(m.cle));
  const toutes = etat.fiches.filter((f) => f.registre === cle);
  const cherche = sansAccent(recherche);
  const trouvees = toutes.filter(
    (f) => !cherche || sansAccent([f.numero, nomDeFiche(f), ...r.champs.map((c) => affiche(c, f.valeurs))].join(" ")).includes(cherche),
  );
  const ordre = (a: Fiche, b: Fiche) => (alerteDe(a, aujourdhui()) ?? 9999) - (alerteDe(b, aujourdhui()) ?? 9999);
  const ouvertes = trouvees.filter((f) => !statutDe(f)?.clos).sort(ordre);
  const closes = trouvees.filter((f) => statutDe(f)?.clos);
  const groupes = Object.entries(r.statuts ?? {}).filter(([, s]) => !s.clos);
  return (
    <>
      <Tete titre={nomModule}>
        {peutCreer(r, e.role) && (
          <a className="bouton" href={`#${module}-nouveau.${cle}`}>
            {r.nouveau}
          </a>
        )}
      </Tete>
      <Exige entreprise={e} module={module} />
      {onglets.length + suites.length > 1 && (
        <nav className="pastilles" aria-label={nomModule}>
          {onglets.map(([c, x]) => (
            <a key={c} href={`#${module}-liste.${c}`} aria-current={c === cle ? "page" : undefined}>
              {x.nom}
            </a>
          ))}
          {suites.map((m) => (
            <a key={m.cle} href={`#${m.cle}`}>
              {m.nom}
            </a>
          ))}
        </nav>
      )}
      {toutes.length > 8 && <ChercherDans titre="Rechercher" valeur={recherche} changer={definirRecherche} />}
      {trouvees.length === 0 && <p className="doux">{cherche ? "Aucune fiche ne correspond." : `« ${r.nom} » est vide pour le moment.`}</p>}
      {groupes.length > 1 ? (
        groupes.map(([statut, s]) => {
          const siennes = ouvertes.filter((f) => f.statut === statut);
          return (
            siennes.length > 0 && (
              <section key={statut} className="pile">
                <h2>
                  {s.nom} ({siennes.length})
                </h2>
                <ListeFiches fiches={siennes} etat={etat} />
              </section>
            )
          );
        })
      ) : (
        <ListeFiches fiches={ouvertes} etat={etat} />
      )}
      {closes.length > 0 && (
        <details open={cherche !== "" || ouvertes.length === 0}>
          <summary>Terminé et classé ({closes.length})</summary>
          <ListeFiches fiches={closes} etat={etat} />
        </details>
      )}
    </>
  );
}

export function ListeFiches({ fiches, etat, avecRegistre }: { fiches: Fiche[]; etat: Etat; avecRegistre?: boolean }) {
  const [combien, definirCombien] = useState(50);
  if (fiches.length === 0) return null;
  const montrees = fiches.slice(0, combien);
  const r = registreDe(fiches[0]!.registre)!;
  const seul = !avecRegistre && fiches.every((f) => f.registre === fiches[0]!.registre);
  const jour = aujourdhui();
  // Une colonne qui serait vide partout ne s'affiche pas.
  const si = (montrer: boolean, c: Colonne<Fiche>) => (montrer ? [c] : []);
  return (
    <>
      {seul ? (
        <Tableau
          lignes={montrees}
          cle={(f) => f.id}
          aller={adresseDe}
          colonnes={[
            { titre: "Nom", rendu: nomDeFiche },
            ...(r.sous ?? [])
              .map((cle) => r.champs.find((c) => c.cle === cle)!)
              .flatMap((c) => si(montrees.some((f) => affiche(c, f.valeurs)), { titre: c.nom, rendu: (f) => affiche(c, f.valeurs) })),
            ...si(!!r.montant, {
              titre: "Montant",
              rendu: (f) => typeof f.valeurs[r.montant!] === "number" && formaterF(f.valeurs[r.montant!] as number),
              genre: "montant",
            }),
            ...si(!!r.solde, {
              titre: "Stock",
              rendu: (f) => {
                const solde = soldeDe(f, etat.fiches);
                return solde !== null && <span className={`etat ${solde <= Number(f.valeurs[r.solde!.seuil] ?? 0) ? "attente" : ""}`}>Reste {solde}</span>;
              },
              genre: "etat",
            }),
            ...si(montrees.some((f) => alerteDe(f, jour) !== null), {
              titre: "Échéance",
              rendu: (f) => {
                const alerte = alerteDe(f, jour);
                return alerte !== null && <span className={`etat ${alerte < 0 ? "retard" : "attente"}`}>{texteAlerte(alerte)}</span>;
              },
              genre: "etat",
            }),
            ...si(!!r.statuts, { titre: "État", rendu: (f) => <EtatFiche f={f} />, genre: "etat" }),
          ]}
        />
      ) : (
        <ul className="liste">
          {montrees.map((f) => (
            <LigneFiche key={f.id} f={f} etat={etat} avecRegistre={avecRegistre} />
          ))}
        </ul>
      )}
      {fiches.length > combien && (
        <button className="lien" onClick={() => definirCombien(combien + 100)}>
          Afficher la suite
        </button>
      )}
    </>
  );
}

type Operations = Parameters<typeof noterTout>[0];
/** Enregistre de nouvelles valeurs, et prévient la personne à qui la fiche n'est plus confiée. */
export function operationsModifier(f: Fiche, valeurs: Valeurs): Operations {
  const pour = destinataires(f.registre, valeurs, f.par);
  const partis = f.pour.filter((p) => !pour.includes(p));
  const lienFiche = { registre: f.registre, ficheId: f.id };
  return [
    {
      type: "fiche.modifiee",
      corps: {
        ...lienFiche,
        pour,
        valeurs,
        numero: f.numero,
        statut: f.statut,
        // Une personne ajoutée maintenant n'a pas reçu ce qui a été joint avant elle.
        fichiers: f.fichiers.map(({ le: _, auteur: __, ...x }) => x),
      },
    },
    ...(partis.length > 0 ? [{ type: "fiche.quittee" as const, corps: { ...lienFiche, pour: partis } }] : []),
  ];
}
export function operationCreer(e: Entreprise, registre: string, ficheId: string, valeurs: Valeurs) {
  const par = e.moi && { id: e.moi.id, nom: e.moi.nom };
  return { type: "fiche.creee" as const, corps: { registre, ficheId, pour: destinataires(registre, valeurs, par), par, valeurs } };
}
const destinataires = (registre: string, v: Valeurs, par: { id: string } | null) => [
  ...new Set([...concernes(registreDe(registre)!, v), ...(par ? [par.id] : [])]),
];

function Formulaire({ etat, cle, connues = {}, fiche }: PropsFormulaire) {
  const e = etat.entreprise!;
  const r = registreDe(cle)!;
  const champs = champsOuverts(e, r.champs);
  const [valeurs, definir] = useState(() => valeursDeDepart(champs, e, fiche?.valeurs ?? connues));
  const [fichiers, definirFichiers] = useState<Fichier[]>([]);
  const { enCours, erreur, lancer } = useAction();
  const retour = fiche ? adresseDe(fiche) : `#${r.module}-liste.${cle}`;
  if (!fiche && !peutCreer(r, e.role)) return <PasOuvert />;
  const calcule = montantCalcule(r, valeurs);
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        void lancer(async () => {
          const v = { ...fiche?.valeurs, ...rangerValeurs(champs, valeurs) };
          if (r.calcul) v[r.calcul.cible] = montantCalcule(r, v);
          const ficheId = fiche?.id ?? nouvelId();
          if (fiche) await noterTout(operationsModifier(fiche, v));
          else {
            const creee = operationCreer(e, cle, ficheId, v);
            const { pour } = creee.corps;
            await noterTout([
              creee,
              ...fichiers.map((x) => ({ type: "fiche.fichier" as const, corps: { registre: cle, ficheId, pour, fichier: x } })),
            ]);
          }
          location.hash = adresseDe({ id: ficheId, registre: cle });
        });
      }}
    >
      <h1>{fiche ? `Modifier : ${nomDeFiche(fiche)}` : r.nouveau}</h1>
      {champs.map((c) =>
        c.cle === r.calcul?.cible ? (
          c.genre === "montant" &&
          !("lignes" in r.calcul) && (
            <p key={c.cle} className="entre">
              {c.nom} <b>{calcule === null ? "à calculer" : formaterF(calcule)}</b>
            </p>
          )
        ) : (
          <Saisie
            key={c.cle}
            champ={c}
            valeur={valeurs[c.cle] ?? null}
            valeurs={valeurs}
            etat={etat}
            changer={(x) => definir((avant) => ({ ...avant, [c.cle]: x }))}
          />
        ),
      )}
      {!fiche && r.fichiers && (
        <section className="serre">
          <h2>Fichiers</h2>
          {fichiers.map((x) => (
            <p key={x.id}>{x.nom}</p>
          ))}
          <BoutonFichier
            texte={fichiers.length === 0 ? "Joindre un fichier" : "Joindre un autre fichier"}
            occupe={enCours}
            lancer={lancer}
            recu={(x) => definirFichiers((avant) => [...avant, x])}
          />
        </section>
      )}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <a className="retour" href={retour}>Annuler</a>
    </form>
  );
}

export function UneFiche({
  etat,
  f,
  children,
  papier,
  deja = [],
  legendes,
}: {
  etat: Etat;
  f: Fiche;
  /** Ce que le métier montre en premier. */
  children?: ReactNode;
  /** Remplace la feuille imprimée. */
  papier?: ReactNode;
  /** Les champs que `children` montre déjà. */
  deja?: string[];
  legendes?: string[];
}) {
  const e = etat.entreprise!;
  const r = registreDe(f.registre)!;
  const lienFiche = { registre: f.registre, ficheId: f.id, pour: f.pour };
  const { enCours, erreur, lancer } = useAction();
  const [retirer, definirRetirer] = useState(false);
  const alerte = alerteDe(f, aujourdhui());
  const suit = peutSuivre(f, acteur(e));
  const courts = r.champs.filter(
    (c) => !["long", "points", "lignes", "reponses"].includes(c.genre) && !vide(f.valeurs[c.cle]) && !deja.includes(c.cle),
  );
  const solde = soldeDe(f, etat.fiches);
  return (
    <>
      <div className="serre">
        <h1>{nomDeFiche(f)}</h1>
        <p className="etats">
          <EtatFiche f={f} />
          {alerte !== null && <span className="etat attente">{texteAlerte(alerte)}</span>}
        </p>
        <p className="doux">{[r.nom, f.numero, `le ${date(f.le)}`, f.auteur && `par ${f.auteur}`].filter(Boolean).join(", ")}</p>
      </div>
      {r.budget && <Budget etat={etat} f={f} budget={Number(f.valeurs[r.budget] ?? 0)} />}
      <Gestes etat={etat} f={f} />
      <Reglement etat={etat} f={f} />
      <Encaisser etat={etat} f={f} />
      {children}
      <Accuse etat={etat} f={f} />
      <ul className="somme carte">
        {courts.map((c) => {
          const cible = c.genre === "fiche" ? etat.fiches.find((x) => x.id === lien(f.valeurs[c.cle])?.id) : null;
          return (
            <li key={c.cle}>
              <span className="doux">{c.nom}</span>
              <b>
                {cible && estOuvert(e, cible) ? (
                  <a href={adresseDe(cible)}>{nomDeFiche(cible)}</a>
                ) : c.genre === "lien" ? (
                  <a href={f.valeurs[c.cle] as string} target="_blank" rel="noreferrer">
                    Rejoindre
                  </a>
                ) : (
                  affiche(c, f.valeurs)
                )}
              </b>
            </li>
          );
        })}
        {solde !== null && (
          <li>
            <span className="doux">En stock</span> <b>{solde}</b>
          </li>
        )}
        {f.regle > 0 && (
          <li>
            <span className="doux">Déjà réglé</span> <b>{formaterF(f.regle)}</b>
          </li>
        )}
      </ul>
      {r.champs.map((c) => {
        const x = f.valeurs[c.cle];
        if (vide(x)) return null;
        if (c.genre === "long")
          return (
            <section key={c.cle} className="serre">
              <h2>{c.nom}</h2>
              <p className="texte-long">{x as string}</p>
            </section>
          );
        if (c.genre === "points")
          return (
            <section key={c.cle} className="serre">
              <h2>
                {c.nom} ({affiche(c, f.valeurs)})
              </h2>
              {(x as Point[]).map((p, rang) => (
                <label key={rang} className="option">
                  <input
                    type="checkbox"
                    checked={p.fait}
                    disabled={enCours || !suit}
                    onChange={() => void lancer(() => noter("fiche.point", { ...lienFiche, champ: c.cle, rang, fait: !p.fait }))}
                  />
                  {p.texte}
                </label>
              ))}
            </section>
          );
        if (c.genre === "lignes") return <TableArticles key={c.cle} lignes={x as Ligne[]} />;
        if (c.genre === "reponses") return <Reponses key={c.cle} etat={etat} f={f} reponses={x as string[]} />;
        return null;
      })}
      <Liees etat={etat} f={f} />
      {(r.photos || r.fichiers) && <Joints f={f} peut={suit} />}
      {r.photos && <Photos f={f} peut={suit} legendes={legendes} />}
      <Suivi f={f} titre={r.suivi ?? "Suivi"} peut={suit || Boolean(r.tous)} />
      <Erreur texte={erreur} />
      <div className="deux">
        {peutModifier(f, acteur(e)) && (
          <a className="bouton creux" href={`#${r.module}-modifier.${f.id}`}>
            Modifier
          </a>
        )}
        <button className="bouton creux" onClick={() => print()}>
          Imprimer
        </button>
      </div>
      {peutModifier(f, acteur(e)) &&
        f.regle === 0 &&
        encaisseDe(f) === 0 &&
        (retirer ? (
          <div className="message">
            <p>Supprimer cette fiche ? Elle disparaîtra pour tout le monde.</p>
            <button
              className="bouton creux"
              disabled={enCours}
              onClick={() =>
                void lancer(async () => {
                  await noter("fiche.retiree", lienFiche);
                  location.hash = `#${r.module}-liste.${f.registre}`;
                })
              }
            >
              Supprimer
            </button>
            <button className="lien" onClick={() => definirRetirer(false)}>
              Garder la fiche
            </button>
          </div>
        ) : (
          <button className="lien" onClick={() => definirRetirer(true)}>
            Supprimer la fiche
          </button>
        ))}
      <a className="retour" href={`#${r.module}-liste.${f.registre}`}>Retour à la liste</a>
      {papier ?? <Imprime etat={etat} f={f} r={r} />}
    </>
  );
}

/** Les décisions possibles pour cette personne. Une fin malheureuse demande un motif. */
export function Gestes({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const r = registreDe(f.registre)!;
  const [ouvert, definirOuvert] = useState<[string, StatutRegistre] | null>(null);
  const [reception, definirReception] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const recus = (statut: string) => {
    const mouvement = [r.entreeStock, r.sortieStock].find((m) => m?.statut === statut);
    return mouvement ? (f.valeurs[mouvement.lignes] as Ligne[]).filter((l) => l.articleId) : [];
  };
  const sort = (statut: string) => r.sortieStock?.statut === statut;
  const possibles = gestesPossibles(f, acteur(e)).filter(
    ([cle, s]) =>
      // Une fiche déjà réglée en partie ne s'annule plus, et seul qui tient le stock le fait bouger.
      !(s.clos === "mal" && f.regle + encaisseDe(f) > 0) && (recus(cle).length === 0 || peutNoter(e.role, "stock.mouvement")),
  );
  if (possibles.length === 0) return null;
  const passer = (statut: string, note = "", lots?: { numero: string; peremption: string | null }[]) =>
    void lancer(async () => {
      await noterTout([
        { type: "fiche.statut", corps: { registre: f.registre, ficheId: f.id, pour: f.pour, statut, note } },
        ...recus(statut).flatMap((l, i): Operations => {
          const lot = lots?.[i];
          const a = etat.articles.find((x) => x.id === l.articleId);
          if (sort(statut)) return [{ type: "stock.mouvement", corps: { articleId: l.articleId!, ecart: -l.quantite, motif: "retour" } }];
          return [
            lot?.numero
              ? {
                  type: "lot.recu",
                  corps: {
                    lotId: nouvelId(),
                    articleId: l.articleId!,
                    nom: l.nom,
                    quantite: l.quantite,
                    fournisseur: nomDeFiche(f).slice(0, 60),
                    ...lot,
                  },
                }
              : { type: "stock.mouvement", corps: { articleId: l.articleId!, ecart: l.quantite, motif: "entree" } },
            // Le prix de la commande entre dans le coût moyen, là où le coût est suivi.
            ...(a && l.prix > 0 && avecNegoce(e)
              ? [{ type: "article.cout" as const, corps: { articleId: a.id, cout: coutMoyen(a.stock, a.cout, l.quantite, l.prix) } }]
              : []),
          ];
        }),
      ]);
      definirReception(null);
      definirOuvert(null);
    });
  if (ouvert)
    return (
      <form
        className="pile"
        onSubmit={(ev) => {
          ev.preventDefault();
          passer(ouvert[0], String(new FormData(ev.currentTarget).get("note")));
        }}
      >
        <Champ titre="Motif (facultatif)" name="note" maxLength={1000} autoFocus />
        <Erreur texte={erreur} />
        <button className="bouton" disabled={enCours}>
          {ouvert[1].geste}
        </button>
        <button type="button" className="lien" onClick={() => definirOuvert(null)}>
          Ne rien changer
        </button>
      </form>
    );
  if (reception)
    return (
      <form
        className="carte pile"
        onSubmit={(ev) => {
          ev.preventDefault();
          const x = new FormData(ev.currentTarget);
          passer(
            reception,
            "",
            recus(reception).map((_, i) => ({
              numero: String(x.get(`numero-${i}`)).trim(),
              peremption: String(x.get(`peremption-${i}`)) || null,
            })),
          );
        }}
      >
        <h2>Lots reçus</h2>
        <p className="doux">Laissez vide pour un article sans numéro de lot.</p>
        {recus(reception).map((l, i) => (
          <fieldset key={i}>
            <legend>
              {l.quantite} × {l.nom}
            </legend>
            <div className="deux">
              <Champ titre="Numéro de lot" name={`numero-${i}`} maxLength={60} />
              <Champ titre="Péremption" name={`peremption-${i}`} type="date" />
            </div>
          </fieldset>
        ))}
        <Erreur texte={erreur} />
        <button className="bouton" disabled={enCours}>
          Entrer en stock
        </button>
        <button type="button" className="lien" onClick={() => definirReception(null)}>
          Annuler
        </button>
      </form>
    );
  /** Là où l'on suit les lots, la réception demande leur numéro. */
  const demanderLots = (cle: string) => avecLots(e) && r.entreeStock?.statut === cle && recus(cle).length > 0;
  return (
    <div className="serre">
      <div className="gestes-fiche">
        {possibles.map(([cle, s], i) => (
          <button
            key={cle}
            className={i === 0 && s.clos !== "mal" ? "bouton" : "bouton creux"}
            disabled={enCours}
            onClick={() => (s.clos === "mal" ? definirOuvert([cle, s]) : demanderLots(cle) ? definirReception(cle) : passer(cle))}
          >
            {s.geste}
          </button>
        ))}
      </div>
      {recus(possibles[0]![0]).length > 0 && (
        <p className="doux">
          {sort(possibles[0]![0]) ? "Les articles expédiés sortiront du stock." : "Les articles reçus entreront dans le stock."}
        </p>
      )}
      <Erreur texte={erreur} />
    </div>
  );
}

function Reglement({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const r = registreDe(f.registre)!;
  const reste = aRegler(f);
  const [ouvert, definirOuvert] = useState(false);
  const [montant, definirMontant] = useState(reste);
  const { enCours, erreur, lancer } = useAction();
  if (reste === 0 || !etat.bureau || !["proprietaire", "gerant", "comptable"].includes(e.role)) return null;
  if (!ouvert)
    return (
      <button
        className="bouton large"
        onClick={() => {
          definirMontant(reste);
          definirOuvert(true);
        }}
      >
        Régler {formaterF(reste)}
      </button>
    );
  return (
    <section className="carte pile">
      <Champ
        titre="Montant du règlement, en F"
        inputMode="numeric"
        value={montant || ""}
        onChange={(x) => definirMontant(entier(x.target.value))}
      />
      <h2>Avec quel compte ?</h2>
      <PayerAvec
        bureau={etat.bureau}
        montant={montant}
        occupe={enCours}
        payer={(moyen) =>
          void lancer(async () => {
            if (montant === 0) throw new Error("Indiquez le montant.");
            await noter("fiche.reglee", {
              registre: f.registre,
              ficheId: f.id,
              pour: f.pour,
              montant,
              moyen,
              motif: r.nom,
              libelle: [f.numero, nomDeFiche(f)].filter(Boolean).join(", ").slice(0, 160),
            });
            definirOuvert(false);
          })
        }
      />
      <Erreur texte={erreur} />
      <button className="lien" onClick={() => definirOuvert(false)}>
        Annuler
      </button>
    </section>
  );
}

/** Le client paie la fiche : comptant, par mobile money, ou sur son compte. Le reçu sort aussitôt. */
export function Encaisser({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const reste = aEncaisser(f);
  const paye = encaisseDe(f);
  const [ouvert, definirOuvert] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  if (!registreDe(f.registre)!.encaissement) return null;
  const tient = peutCreer(registreDe(f.registre)!, e.role);
  const peut = tient || peutSuivre(f, acteur(e));
  const client = lien(f.valeurs.client);
  return (
    <>
      {reste === 0 && paye > 0 && <p className="message bien">Prix réglé : {formaterF(paye)}</p>}
      {peut && reste > 0 && !ouvert && (
        <button className="bouton creux large" onClick={() => definirOuvert(true)}>
          Encaisser {formaterF(reste)}
        </button>
      )}
      {ouvert && reste > 0 && (
        <form
          className="carte pile"
          onSubmit={(ev) => {
            ev.preventDefault();
            const choix = (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            const montant = entier(new FormData(ev.currentTarget).get("montant"));
            void lancer(async () => {
              if (montant === 0 || montant > reste) throw new Error(`Tapez un montant entre 1 F et ${formaterF(reste)}.`);
              const id = await noter("fiche.encaissee", {
                registre: f.registre,
                ficheId: f.id,
                pour: f.pour,
                client,
                montant,
                libelle: [registreDe(f.registre)!.nom.replace(/s$/, ""), f.numero, nomDeFiche(f)].filter(Boolean).join(", ").slice(0, 160),
                paiement: choix === "credit" ? { genre: "credit" } : { genre: "comptant", moyen: choix as Moyen },
              });
              location.hash = `#ticket-${id}`;
            });
          }}
        >
          <Champ titre="Montant reçu, en F" name="montant" inputMode="numeric" defaultValue={reste} required />
          <Erreur texte={erreur} />
          <Moyens occupe={enCours} />
          {tient && client && (
            <button className="bouton creux" value="credit" disabled={enCours}>
              Mettre sur le compte de {client.nom}
            </button>
          )}
          <button type="button" className="lien" onClick={() => definirOuvert(false)}>
            Annuler
          </button>
        </form>
      )}
      {f.encaissements.length > 0 && (
        <ul className="somme carte">
          {f.encaissements.map((x) => (
            <li key={x.id}>
              <span className="doux">
                {x.moyen ? "Encaissé" : "Mis sur son compte"} le {date(x.le)}
                {x.auteur && `, ${x.auteur}`} <a href={`#ticket-${x.id}`}>Reçu</a>
              </span>
              <b>{formaterF(x.montant)}</b>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Accuse({ etat, f }: { etat: Etat; f: Fiche }) {
  const { accuse, tous } = registreDe(f.registre)!;
  const { moi, equipe } = etat.entreprise!;
  const { enCours, erreur, lancer } = useAction();
  if (!accuse) return null;
  const lu = f.lectures.find((x) => x.id === moi?.id);
  const attendus = tous ? equipe : equipe.filter((c) => f.pour.includes(c.id) && c.id !== f.par?.id);
  const manque = attendus.filter((c) => !f.lectures.some((x) => x.id === c.id));
  return (
    <div className="serre">
      {moi &&
        (tous || f.pour.includes(moi.id)) &&
        (lu ? (
          <p className="message bien">
            {accuse}. Le {date(lu.le)} à {heure(lu.le)}
          </p>
        ) : (
          <button
            className="bouton large"
            disabled={enCours}
            onClick={() =>
              void lancer(() =>
                noter("fiche.lue", { registre: f.registre, ficheId: f.id, pour: f.pour, personne: { id: moi.id, nom: moi.nom } }),
              )
            }
          >
            {accuse}
          </button>
        ))}
      {attendus.length > 0 && (
        <details>
          <summary>
            « {accuse} » : {attendus.length - manque.length} sur {attendus.length}
          </summary>
          <p className="doux">{manque.length === 0 ? "Tout le monde a répondu." : `En attente : ${manque.map((c) => c.nom).join(", ")}`}</p>
        </details>
      )}
      <Erreur texte={erreur} />
    </div>
  );
}

function Budget({ etat, f, budget }: { etat: Etat; f: Fiche; budget: number }) {
  // Un membre de l'équipe ne reçoit pas toutes les dépenses : un total faux tromperait.
  if (!["proprietaire", "gerant", "comptable"].includes(etat.entreprise!.role)) return null;
  const cout = coutDe(f, etat.fiches, etat.bureau?.demandes ?? []);
  const reste = budget - cout;
  return (
    <section className="carte serre">
      <ul className="somme">
        <li>
          Dépenses engagées <b>{formaterF(cout)}</b>
        </li>
        {budget > 0 && (
          <li>
            {reste < 0 ? "Dépassement du budget" : "Reste sur le budget"} <b>{formaterF(Math.abs(reste))}</b>
          </li>
        )}
      </ul>
      {budget > 0 && (
        <progress className={reste < 0 ? "depasse" : ""} max={budget} value={Math.min(cout, budget)} aria-label="Part du budget dépensée" />
      )}
    </section>
  );
}

function Liees({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  return fichesLiees(f, etat.fiches)
    .filter((l) => modulesPour(e).some((m) => m.cle === l.registre.module))
    .filter((l) => l.fiches.length > 0 || (l.registre.module === registreDe(f.registre)!.module && peutCreer(l.registre, e.role)))
    .map((l) => (
      <section key={`${l.cle} ${l.champ}`} className="pile">
        <div className="entre">
          <h2>
            {l.registre.nom}
            {l.fiches.length > 0 && ` (${l.fiches.length})`}
          </h2>
          {peutCreer(l.registre, e.role) && (
            <a href={`#${l.registre.module}-nouveau.${l.cle}.${l.champ}.${f.id}`} aria-label={l.registre.nouveau}>
              Ajouter
            </a>
          )}
        </div>
        <ListeFiches fiches={l.fiches} etat={etat} />
      </section>
    ));
}

const TableArticles = ({ lignes }: { lignes: Ligne[] }) => (
  <table className="tableau">
    <thead>
      <tr>
        <th>Article</th>
        <th>Quantité</th>
        <th>Prix</th>
        <th>Total</th>
      </tr>
    </thead>
    <tbody>
      {lignes.map((l, i) => (
        <tr key={i}>
          <td>{l.nom}</td>
          <td>{l.quantite}</td>
          <td>{formaterF(l.prix)}</td>
          <td>{formaterF(l.prix * l.quantite)}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const questionsDe = (etat: Etat, f: Fiche) =>
  (etat.fiches.find((x) => x.id === lien(f.valeurs.enquete)?.id)?.valeurs.questions ?? []) as Point[];
const Reponses = ({ etat, f, reponses }: { etat: Etat; f: Fiche; reponses: string[] }) => (
  <ul className="etapes">
    {reponses.map((x, i) => (
      <li key={i}>
        <p className="doux">{questionsDe(etat, f)[i]?.texte ?? `Question ${i + 1}`}</p>
        {x || "Sans réponse"}
      </li>
    ))}
  </ul>
);

function Suivi({ f, titre, peut }: { f: Fiche; titre: string; peut: boolean }) {
  const { enCours, erreur, lancer } = useAction();
  const statuts = registreDe(f.registre)!.statuts ?? {};
  if (!peut && f.suivi.length === 0) return null;
  return (
    <section className="pile">
      <h2>{titre}</h2>
      {f.suivi.length > 0 && (
        <ul className="etapes">
          {f.suivi.map((s) => (
            <li key={s.id}>
              {s.statut && <strong>{statuts[s.statut]?.nom ?? s.statut}</strong>}
              {s.texte && <p className="texte-long">{s.texte}</p>}
              <p className="doux">
                {date(s.le)} à {heure(s.le)}
                {s.auteur && `, ${s.auteur}`}
              </p>
            </li>
          ))}
        </ul>
      )}
      {peut && (
        <form
          className="serre"
          onSubmit={(ev) => {
            ev.preventDefault();
            const formulaire = ev.currentTarget;
            const texte = String(new FormData(formulaire).get("texte"));
            void lancer(async () => {
              await noter("fiche.note", { registre: f.registre, ficheId: f.id, pour: f.pour, texte });
              formulaire.reset();
            });
          }}
        >
          <Champ titre="Ajouter une note" name="texte" required pattern=".*\S.*" maxLength={3000} />
          <Erreur texte={erreur} />
          <button className="bouton creux" disabled={enCours}>
            Ajouter
          </button>
        </form>
      )}
    </section>
  );
}

function Joints({ f, peut }: { f: Fiche; peut: boolean }) {
  const { enCours, erreur, lancer } = useAction();
  if (!peut && f.fichiers.length === 0) return null;
  const preuve = registreDe(f.registre)!.scelle;
  return (
    <section className="serre">
      <h2>Fichiers{f.fichiers.length > 0 && ` (${f.fichiers.length})`}</h2>
      {f.fichiers.map((x) => (
        <div key={x.id}>
          <LienFichier fichier={x} />
          {preuve && <p className="doux empreinte">Empreinte SHA-256 : {x.empreinte}</p>}
        </div>
      ))}
      {estScellee(f) && <p className="message bien">Archive scellée : plus personne ne peut la modifier ni l’effacer.</p>}
      {preuve && !estScellee(f) && <p className="doux">Cette archive se scellera 24 heures après sa création.</p>}
      {peut && (
        <BoutonFichier
          texte="Joindre un fichier"
          occupe={enCours}
          lancer={lancer}
          recu={(fichier) => noter("fiche.fichier", { registre: f.registre, ficheId: f.id, pour: f.pour, fichier })}
        />
      )}
      <Erreur texte={erreur} />
    </section>
  );
}

function Photos({ f, peut, legendes = [""] }: { f: Fiche; peut: boolean; legendes?: string[] }) {
  const { enCours, erreur, lancer } = useAction();
  if (!peut && f.photos.length === 0) return null;
  return (
    <section className="pile">
      <h2>Photos</h2>
      {f.photos.length > 0 && (
        <div className="photos">
          {f.photos.map((p) => (
            <figure key={p.id}>
              <Vignette id={p.id} titre={p.legende || `Photo du ${date(p.le)}`} />
              {p.legende && (
                <figcaption className="doux">
                  {p.legende}, {date(p.le)} à {heure(p.le)}
                </figcaption>
              )}
            </figure>
          ))}
        </div>
      )}
      {peut && (
        <div className="gestes-fiche">
          {legendes.map((legende) => (
            <label key={legende} className="bouton creux">
              {enCours ? "Envoi…" : legende ? `Photo : ${legende.toLowerCase()}` : "Ajouter une photo"}
              <input
                className="cache"
                type="file"
                accept="image/*"
                disabled={enCours}
                onChange={(ev) => {
                  const fichier = ev.target.files?.[0];
                  ev.target.value = "";
                  if (fichier)
                    void lancer(async () =>
                      noter("fiche.photo", {
                        registre: f.registre,
                        ficheId: f.id,
                        pour: f.pour,
                        legende,
                        image: await preparerPhoto(fichier, true),
                      }),
                    );
                }}
              />
            </label>
          ))}
        </div>
      )}
      <Erreur texte={erreur} />
    </section>
  );
}
function Vignette({ id, titre }: { id: string; titre: string }) {
  const [image, definir] = useState<string | null>(null);
  useEffect(() => {
    let present = true;
    void lirePhotoFiche(id).then((i) => present && definir(i));
    return () => void (present = false);
  }, [id]);
  return image && <img src={image} alt={titre} />;
}

/** La même fiche sur papier à en-tête, avec les visas. */
function Imprime({ etat, f, r }: { etat: Etat; f: Fiche; r: Registre }) {
  const longs = r.champs.filter((c) => c.genre === "long" && !vide(f.valeurs[c.cle]));
  const seul = f.registre === "lettres";
  return (
    <Feuille
      entreprise={etat.entreprise!}
      titre={seul ? nomDeFiche(f) : `${r.nouveau.replace(/^Nouve(au|lle|l) /, "").replace(/^./, (x) => x.toUpperCase())} ${f.numero ?? ""}`}
    >
      <Lignes
        lignes={[
          ...r.champs
            .filter((c) => !["long", "lignes", "reponses", "points"].includes(c.genre))
            .map((c) => [c.nom, affiche(c, f.valeurs)] as const),
          ["Statut", statutDe(f)?.nom],
        ]}
      />
      {r.champs.map((c) => {
        const x = f.valeurs[c.cle];
        if (vide(x)) return null;
        if (c.genre === "lignes") return <TableArticles key={c.cle} lignes={x as Ligne[]} />;
        if (c.genre === "points")
          return <Lignes key={c.cle} lignes={(x as Point[]).map((p) => [p.texte, p.fait ? "Fait" : "À faire"] as const)} />;
        if (c.genre === "reponses") return <Reponses key={c.cle} etat={etat} f={f} reponses={x as string[]} />;
        return null;
      })}
      {longs.map((c) => (
        <div key={c.cle}>
          {!seul && <strong>{c.nom}</strong>}
          <p className="texte-long">{f.valeurs[c.cle] as string}</p>
        </div>
      ))}
      <div className="visas">
        <div>{f.par?.nom ?? f.auteur ?? "Établi par"}</div>
        <div>La direction</div>
      </div>
    </Feuille>
  );
}

/** Les modules tenus en registres, pour déclarer leurs écrans d'un coup. */
export const MODULES_REGISTRES = [...new Set(Object.values(REGISTRES).map((r) => r.module))];
