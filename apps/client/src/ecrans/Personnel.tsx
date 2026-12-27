import { useEffect, useState } from "react";

import {
  ACCES,
  accesPour,
  formaterF,
  grandeEntreprise,
  MOYENS,
  nouvelId,
  type Acces,
  type AppareilEnAttente,
  type Compte,
  type Entreprise,
  type Moyen,
  type Personne,
} from "@fiessou/noyau";

import { api } from "../api.ts";
import { payerPersonne, recevoirCompte, salaireDuMois, type Vue } from "../magasin.ts";
import { lienPersonnel } from "../marque.ts";
import { date, entier, Erreur, heure, useAction } from "../outils.tsx";
import { lireTelephone, Moyens } from "./Clients.tsx";

const TOUS_MOYENS = Object.keys(MOYENS) as Moyen[];
const SERVICES = ["Direction", "Comptabilité", "Commercial", "Technique", "Transport", "Accueil et sécurité"];

/** Commun à toutes les activités : on choisit une personne déjà connue au lieu de la ressaisir. */
export function Personnel({ vue }: { vue: Vue }) {
  const compte = vue.compte!;
  const [choix, definirChoix] = useState<string | null>(null);
  const [modifie, definirModifie] = useState(false);
  const nomDe = (id: string) => compte.entreprises.find((e) => e.id === id)?.nom ?? "Autre activité";
  const personne = compte.personnel.find((p) => p.id === choix) ?? null;
  const fermer = () => definirChoix(null);
  if (choix === "nouvelle") return <Fiche compte={compte} courante={vue.courante} personne={null} fermer={fermer} />;
  if (personne && modifie)
    return <Fiche compte={compte} courante={vue.courante} personne={personne} fermer={() => definirModifie(false)} />;
  if (personne) {
    return (
      <>
        <div className="serre">
          <h1>{personne.nom}</h1>
          {personne.telephone && <a href={`tel:${personne.telephone}`}>{personne.telephone}</a>}
        </div>
        <ul className="liste">
          {personne.affectations.map((a) => (
            <li key={a.entrepriseId}>
              <div className="pousse">
                {a.poste}, {nomDe(a.entrepriseId)}
                <p className="doux">
                  {a.acces ? `Accès ${ACCES[a.acces].nom.toLowerCase()} à l’application` : "Pas d’accès à l’application"}
                </p>
              </div>
            </li>
          ))}
        </ul>
        {personne.telephone && personne.affectations.some((a) => a.acces) && <Inviter personne={personne} />}
        <Salaire personne={personne} payeur={nomDe(personne.payeePar)} />
        <button className="bouton creux large" onClick={() => definirModifie(true)}>
          Modifier la fiche ou l’accès
        </button>
        <button className="lien" onClick={fermer}>
          Retour
        </button>
      </>
    );
  }
  const ici = compte.entreprises.find((e) => e.id === vue.courante);
  const groupes = parService(compte.personnel, ici);
  return (
    <>
      <div className="serre">
        <h1>Personnel</h1>
        <p className="doux">Une seule fiche par personne, même si elle travaille dans plusieurs activités.</p>
      </div>
      <button
        className="bouton large"
        onClick={() => {
          definirModifie(false);
          definirChoix("nouvelle");
        }}
      >
        Nouveau collaborateur
      </button>
      {(compte.appareilsEnAttente ?? []).map((a) => (
        <Accord key={a.id} attente={a} />
      ))}
      {groupes.map(([service, personnes]) => (
        <section key={service} className="pile">
          {service && (
            <h2>
              {service} <span className="doux">({personnes.length})</span>
            </h2>
          )}
          <ul className="liste">
            {personnes.map((p) => (
              <li key={p.id}>
                <div className="pousse">
                  {p.nom}
                  {p.affectations.map((a) => (
                    <p key={a.entrepriseId} className="doux">
                      {a.poste}, {nomDe(a.entrepriseId)}
                      {p.affectations.length > 1 && a.entrepriseId === p.payeePar && " (paie le salaire)"}
                    </p>
                  ))}
                </div>
                <button
                  className="bouton creux"
                  aria-label={`Ouvrir ${p.nom}`}
                  onClick={() => {
                    definirModifie(false);
                    definirChoix(p.id);
                  }}
                >
                  Ouvrir
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/** Un nouveau téléphone du personnel n'entre jamais tout seul. */
function Accord({ attente: a }: { attente: AppareilEnAttente }) {
  const { enCours, erreur, lancer } = useAction();
  const decider = (accepter: boolean) => lancer(async () => recevoirCompte(await api.deciderAppareil(a.id, accepter)));
  return (
    <div className="message">
      <p>
        {a.personne} veut entrer depuis un nouvel appareil ({a.appareil}), le {date(a.quand)} à {heure(a.quand)}. Appelez cette personne en
        cas de doute.
      </p>
      <Erreur texte={erreur} />
      <div className="rang">
        <button className="bouton" disabled={enCours} onClick={() => void decider(true)}>
          Accepter
        </button>
        <button className="bouton creux" disabled={enCours} onClick={() => void decider(false)}>
          Refuser
        </button>
      </div>
    </div>
  );
}

/** Le lien accepte d'avance le téléphone de cette personne, une seule fois et pendant 24 heures. */
function Inviter({ personne }: { personne: Personne }) {
  const [lien, definirLien] = useState<string | null>(null);
  const [copie, definirCopie] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const texte = `Bonjour ${personne.nom}, ouvrez ce lien sur votre téléphone, puis entrez votre numéro : ${lien}`;
  if (!lien)
    return (
      <>
        <button
          className="bouton large"
          disabled={enCours}
          onClick={() =>
            void lancer(async () =>
              definirLien(lienPersonnel(personne.affectations.find((a) => a.acces)!.entrepriseId, await api.inviter(personne.id))),
            )
          }
        >
          Inviter sur son téléphone
        </button>
        <Erreur texte={erreur} />
      </>
    );
  return (
    <section className="carte pile">
      <div className="serre">
        <h2>Invitation prête</h2>
        <p className="doux">Valable 24 heures, pour un seul téléphone. Elle ne marche qu’avec le {personne.telephone}.</p>
      </div>
      <a
        className="bouton large"
        target="_blank"
        rel="noreferrer"
        href={`https://wa.me/${personne.telephone!.slice(1)}?text=${encodeURIComponent(texte)}`}
      >
        Envoyer par WhatsApp
      </a>
      <button
        className="bouton creux"
        onClick={() =>
          void lancer(async () => {
            await navigator.clipboard.writeText(texte);
            definirCopie(true);
          })
        }
      >
        {copie ? "Message copié" : "Copier le message"}
      </button>
      <Erreur texte={erreur} />
    </section>
  );
}

/** Une grande entreprise range son personnel par service. Ailleurs, une seule liste sans titre. */
function parService(personnel: Personne[], ici: Entreprise | undefined): [string, Personne[]][] {
  if (personnel.length === 0) return [];
  if (!ici || !grandeEntreprise(ici)) return [["", personnel]];
  const groupes = new Map<string, Personne[]>();
  for (const p of personnel) {
    const place = p.affectations.find((a) => a.entrepriseId === ici.id);
    const service = place ? (place.service ?? "Sans service") : "Autres activités";
    groupes.set(service, [...(groupes.get(service) ?? []), p]);
  }
  const derniers = ["Sans service", "Autres activités"];
  return [...groupes].sort(([a], [b]) => derniers.indexOf(a) - derniers.indexOf(b) || a.localeCompare(b, "fr"));
}

/** Le versement devient une dépense « Salaire » dans la comptabilité de l'activité qui paie. */
function Salaire({ personne, payeur }: { personne: Personne; payeur: string }) {
  const [mois, definirMois] = useState<{ verse: number; retenu: number; reste: number } | null>(null);
  const [ouvert, definirOuvert] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const charger = async () => definirMois(await salaireDuMois(personne));
  useEffect(() => void charger(), [personne]);
  if (!mois) return null;
  const { verse, retenu, reste: avance } = mois;
  const reste = personne.salaire === null ? null : Math.max(0, personne.salaire - verse - retenu);
  const aRetenir = Math.min(avance, reste ?? avance);
  return (
    <section className="pile">
      <div className="serre">
        <h2>Salaire, payé par {payeur}</h2>
        <p>
          {personne.salaire !== null && `${formaterF(personne.salaire)} par mois. `}
          {verse > 0 ? `Déjà versé ce mois-ci : ${formaterF(verse)}.` : "Rien de versé ce mois-ci."}
          {retenu > 0 && ` Retenu pour une avance : ${formaterF(retenu)}.`}
          {reste !== null && verse + retenu > 0 && reste > 0 && ` Reste ${formaterF(reste)}.`}
        </p>
        {avance > 0 && <p>Avance encore due : {formaterF(avance)}.</p>}
      </div>
      {ouvert ? (
        <form
          className="pile"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const moyen = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as Moyen;
            void lancer(async () => {
              const [montant, retenue] = [entier(f.get("montant")), entier(f.get("retenue"))];
              if (montant + retenue === 0) throw new Error("Tapez le montant versé.");
              if (retenue > avance) throw new Error(`L’avance encore due est de ${formaterF(avance)}.`);
              await payerPersonne(personne, montant, moyen, retenue);
              await charger();
              definirOuvert(false);
            });
          }}
        >
          {avance > 0 && (
            <label className="champ">
              Avance à retenir en F
              <input name="retenue" inputMode="numeric" autoComplete="off" defaultValue={aRetenir} />
            </label>
          )}
          <label className="champ">
            Montant versé en F
            <input
              className="montant"
              name="montant"
              inputMode="numeric"
              autoComplete="off"
              required
              defaultValue={reste === null ? undefined : reste - aRetenir}
            />
          </label>
          <Erreur texte={erreur} />
          <Moyens occupe={enCours} choix={TOUS_MOYENS} />
          <button type="button" className="lien" onClick={() => definirOuvert(false)}>
            Annuler
          </button>
        </form>
      ) : (
        <button className="bouton large" onClick={() => definirOuvert(true)}>
          Saisir un versement
        </button>
      )}
    </section>
  );
}

function Fiche({
  compte,
  courante,
  personne,
  fermer,
}: {
  compte: Compte;
  courante: string | null;
  personne: Personne | null;
  fermer: () => void;
}) {
  const [id] = useState(() => personne?.id ?? nouvelId());
  const siennes = compte.entreprises.filter((e) => e.role === "proprietaire");
  const [postes, definirPostes] = useState<Record<string, { poste: string; service: string | null; acces: Acces | null }>>(() =>
    personne
      ? Object.fromEntries(personne.affectations.map((a) => [a.entrepriseId, { poste: a.poste, service: a.service, acces: a.acces }]))
      : { [siennes.find((e) => e.id === courante)?.id ?? siennes[0]!.id]: { poste: "", service: null, acces: null } },
  );
  const [payeur, definirPayeur] = useState(personne?.payeePar ?? "");
  const { enCours, erreur, lancer } = useAction();
  const choisies = siennes.filter((e) => e.id in postes);
  const payeePar = choisies.some((e) => e.id === payeur) ? payeur : (choisies[0]?.id ?? "");

  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const telephone = lireTelephone(f.get("telephone"));
          if (choisies.length === 0) throw new Error("Choisissez au moins une activité.");
          const affectations = choisies.map((a) => ({ entrepriseId: a.id, ...postes[a.id]! }));
          if (!telephone && affectations.some((a) => a.acces)) throw new Error("Pour donner un accès, il faut son numéro mobile.");
          const salaire = entier(f.get("salaire")) || null;
          await recevoirCompte(
            await api.enregistrerPersonne({ id, nom: String(f.get("nom")), telephone, affectations, payeePar, salaire }),
          );
          fermer();
        });
      }}
    >
      <h1>{personne?.nom ?? "Nouvelle personne"}</h1>
      <label className="champ">
        Nom
        <input name="nom" required pattern=".*\S.*" maxLength={120} defaultValue={personne?.nom} autoComplete="off" />
      </label>
      <label className="champ">
        Téléphone, obligatoire pour lui donner un accès
        <input name="telephone" type="tel" inputMode="tel" defaultValue={personne?.telephone ?? ""} autoComplete="off" />
      </label>
      <fieldset>
        <legend>
          <h2>Où travaille cette personne ?</h2>
        </legend>
        {siennes.map((a) => (
          <div key={a.id}>
            <label className="option">
              <input
                type="checkbox"
                checked={a.id in postes}
                onChange={(e) => {
                  const { [a.id]: _, ...autres } = postes;
                  definirPostes(e.target.checked ? { ...autres, [a.id]: { poste: "", service: null, acces: null } } : autres);
                }}
              />
              {a.nom}
            </label>
            {a.id in postes && (
              <div className="pile retrait">
                <label className="champ">
                  <span className="doux">Poste chez {a.nom}</span>
                  <input
                    required
                    pattern=".*\S.*"
                    maxLength={80}
                    placeholder="Vendeuse, chauffeur, comptable…"
                    value={postes[a.id]!.poste}
                    onChange={(e) => definirPostes({ ...postes, [a.id]: { ...postes[a.id]!, poste: e.target.value } })}
                  />
                </label>
                {grandeEntreprise(a) && (
                  <label className="champ">
                    <span className="doux">Service (facultatif)</span>
                    <input
                      list="services"
                      maxLength={80}
                      placeholder="Comptabilité, transport…"
                      value={postes[a.id]!.service ?? ""}
                      onChange={(e) => definirPostes({ ...postes, [a.id]: { ...postes[a.id]!, service: e.target.value } })}
                    />
                  </label>
                )}
                <fieldset>
                  <legend className="doux">Accès à l’application</legend>
                  {[null, ...accesPour(a)].map((acces) => (
                    <label key={acces ?? "non"} className="option">
                      <input
                        type="radio"
                        name={`acces-${a.id}`}
                        checked={postes[a.id]!.acces === acces}
                        onChange={() => definirPostes({ ...postes, [a.id]: { ...postes[a.id]!, acces } })}
                      />
                      <span>
                        {acces ? ACCES[acces].nom : "Aucun accès"}
                        {acces && <span className="doux bloc">{ACCES[acces].detail}</span>}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </div>
            )}
          </div>
        ))}
      </fieldset>
      <datalist id="services">
        {[...new Set([...SERVICES, ...siennes.flatMap((e) => e.equipe.flatMap((c) => c.service ?? []))])].map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {choisies.length > 1 && (
        <fieldset>
          <legend>
            <h2>Employeur payeur</h2>
          </legend>
          {choisies.map((a) => (
            <label key={a.id} className="option">
              <input type="radio" name="payeur" checked={payeePar === a.id} onChange={() => definirPayeur(a.id)} />
              {a.nom}
            </label>
          ))}
        </fieldset>
      )}
      <label className="champ">
        Salaire mensuel brut en F (facultatif)
        <input name="salaire" inputMode="numeric" autoComplete="off" defaultValue={personne?.salaire ?? ""} />
      </label>
      {choisies.some((a) => postes[a.id]!.acces) && (
        <p className="doux">Après l’enregistrement, ouvrez sa fiche et envoyez-lui une invitation. Un gérant ou un comptable installera aussi un double facteur.</p>
      )}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {enCours ? "Un instant…" : "Enregistrer"}
      </button>
      <button type="button" className="lien" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}
