import { useMemo, useState } from "react";

import {
  aEncaisser,
  ajouterJours,
  chauffeursPour,
  chiffrer,
  confier,
  enChemin,
  formaterF,
  itineraire,
  joursEntre,
  normaliserTelephone,
  nouvelId,
  peutCreer,
  peutModifier,
  peutSuivre,
  prevueLe,
  registreDe,
  repetitions,
  REPETITIONS_MAX,
  statutDe,
  trajetVoisin,
  type Etat,
  type Fiche,
  type Usage,
  type Valeurs,
} from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { Erreur, grouper, useAction } from "../../outils.tsx";
import { lien, rangerValeurs, Saisie, valeursDeDepart } from "../entreprise/champs.tsx";
import { aujourdhui, Champ, Exige, Feuille, Lignes, PasOuvert, pluriel } from "../entreprise/commun.tsx";
import { acteur, adresseDe, operationCreer, operationsModifier, UneFiche, type PropsFormulaire } from "../entreprise/Registre.tsx";
import { chauffeur, Joindre, ListeTrajets, moment, parHeure, texte } from "./commun.tsx";
import { Signature } from "./Signature.tsx";

const sansAccent = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/** Les trajets par moment : ce qui attend un chauffeur se voit d'abord. */
export function ListeDesTrajets({ etat, module }: { etat: Etat; module: string }) {
  const e = etat.entreprise!;
  const r = registreDe(module)!;
  const tient = peutCreer(r, e.role);
  const [vue, definirVue] = useState<"cours" | "affecter" | "encaisser" | "finies">("cours");
  const [parChauffeur, definirParChauffeur] = useState(false);
  const [recherche, definirRecherche] = useState("");
  const toutes = etat.fiches.filter((f) => f.registre === module).sort(parHeure);
  const ouvertes = toutes.filter((f) => !statutDe(f)?.clos);
  const vues = {
    cours: ouvertes,
    affecter: ouvertes.filter((f) => !f.valeurs.chauffeur),
    encaisser: toutes.filter((f) => statutDe(f)?.clos === "bien" && aEncaisser(f) > 0),
    finies: toutes.filter((f) => statutDe(f)?.clos).reverse(),
  };
  const noms = { cours: "En cours", affecter: "À affecter", encaisser: "À encaisser", finies: "Terminées" };
  const cherche = sansAccent(recherche.trim());
  const trouvees = vues[vue].filter(
    (f) =>
      !cherche ||
      sansAccent([f.numero, ...Object.values(f.valeurs).map((v) => (typeof v === "string" ? v : (lien(v)?.nom ?? "")))].join(" ")).includes(
        cherche,
      ),
  );
  const jour = aujourdhui();
  const groupes =
    vue === "finies"
      ? [["", trouvees.slice(0, 100)] as const]
      : grouper(trouvees, (f) => {
          if (parChauffeur) return lien(f.valeurs.chauffeur)?.nom ?? "À affecter";
          const d = texte(f.valeurs.date);
          return enChemin(f)
            ? "En chemin"
            : d < jour
              ? "En retard"
              : d === jour
                ? "Aujourd’hui"
                : d === ajouterJours(jour, 1)
                  ? "Demain"
                  : "Plus tard";
        });
  return (
    <>
      <h1>{tient ? r.nom : `Mes ${r.nom.toLowerCase()}`}</h1>
      <Exige entreprise={e} module={module} />
      {tient && (
        <a className="bouton large" href={`#${module}-nouveau.${module}`}>
          {r.nouveau}
        </a>
      )}
      <nav className="pastilles" aria-label="Afficher">
        {(Object.keys(vues) as (keyof typeof vues)[])
          .filter((v) => tient || v !== "affecter")
          .map((v) => (
            <button key={v} aria-pressed={v === vue} onClick={() => definirVue(v)}>
              {noms[v]}
              {v !== "finies" && ` (${vues[v].length})`}
            </button>
          ))}
      </nav>
      {toutes.length > 8 && <Champ titre="Rechercher" type="search" value={recherche} onChange={(x) => definirRecherche(x.target.value)} />}
      {tient && vue !== "finies" && trouvees.length > 1 && (
        <label className="option">
          <input type="checkbox" checked={parChauffeur} onChange={(x) => definirParChauffeur(x.target.checked)} />
          Ranger par chauffeur
        </label>
      )}
      {trouvees.length === 0 && <p className="doux">{cherche ? "Aucun résultat." : VIDES[vue]}</p>}
      {groupes.map(([nom, siennes]) => (
        <section key={nom} className="pile">
          {nom && (
            <h2>
              {nom} ({siennes.length})
            </h2>
          )}
          <ListeTrajets fiches={siennes} etat={etat} />
        </section>
      ))}
    </>
  );
}
const VIDES = {
  cours: "Rien en cours.",
  affecter: "Tout est affecté.",
  encaisser: "Tout est encaissé.",
  finies: "Rien de terminé pour le moment.",
};

/** Relit « 2 × Siège enfant, Péage » pour une fiche déjà enregistrée. */
function supplementsDe(ecrit: string, fiches: readonly Fiche[]): Record<string, number> {
  const choix: Record<string, number> = {};
  for (const partie of ecrit.split(", ")) {
    const [, n, nom] = /^(?:(\d+) × )?(.+)$/.exec(partie) ?? [];
    const s = fiches.find((f) => f.registre === "supplements" && f.valeurs.nom === nom);
    if (s) choix[s.id] = Number(n ?? 1);
  }
  return choix;
}

export function FormulaireTrajet({ etat, cle, connues = {}, fiche }: PropsFormulaire) {
  const e = etat.entreprise!;
  const r = registreDe(cle)!;
  const usage = cle as Usage;
  const livraison = usage === "livraisons";
  const chauffeurs = chauffeursPour(usage, etat.fiches);
  const [v, definir] = useState<Valeurs>(() => {
    const depart = valeursDeDepart(r.champs, e, fiche?.valeurs ?? connues);
    // Un seul véhicule au travail : le trajet est pour lui.
    return !fiche && chauffeurs.length === 1 ? { ...confier(depart, chauffeurs[0]), categorie: chauffeurs[0]!.valeurs.categorie! } : depart;
  });
  const [client, definirClient] = useState(lien(v.client)?.nom ?? "");
  const [prixTape, definirPrixTape] = useState(Boolean(fiche));
  const [choisis, definirChoisis] = useState(() => supplementsDe(texte(v.supplements), etat.fiches));
  const [memeExpediteur, definirMeme] = useState(!fiche);
  const [repete, definirRepete] = useState(false);
  const [jours, definirJours] = useState([1, 2, 3, 4, 5]);
  const [fin, definirFin] = useState(() => ajouterJours(aujourdhui(), 30));
  const [ajoutee, definirAjoutee] = useState("");
  const { enCours, erreur, lancer } = useAction();

  const changer = (partie: Valeurs) => definir((avant) => ({ ...avant, ...partie }));
  const saisir = (champ: string) => (
    <Saisie
      key={champ}
      champ={r.champs.find((c) => c.cle === champ)!}
      valeur={v[champ] ?? null}
      valeurs={v}
      etat={etat}
      changer={(x) => changer({ [champ]: x })}
    />
  );
  const forfaits = etat.fiches.filter((f) => f.registre === "forfaits" && f.valeurs.usage === usage);
  const supplements = etat.fiches.filter((f) => f.registre === "supplements");
  const adresses = useMemo(
    () => [
      ...new Set(
        etat.fiches
          .filter((f) => ["forfaits", "courses", "livraisons"].includes(f.registre))
          .flatMap((f) => [texte(f.valeurs.depart), texte(f.valeurs.arrivee)]),
      ),
    ],
    [etat.fiches],
  );
  const devis = chiffrer(
    {
      usage,
      categorie: texte(v.categorie),
      depart: texte(v.depart),
      arrivee: texte(v.arrivee),
      jour: texte(v.date) || aujourdhui(),
      heure: texte(v.heure),
      distance: Number(v.distance ?? 0),
      allerRetour: v.aller_retour === true,
      passagers: Number(v.passagers ?? 1),
      supplements: Object.entries(choisis).map(([id, nombre]) => ({ id, nombre })),
    },
    etat.fiches,
  );
  const prix = prixTape ? v.prix! : (devis?.total ?? v.prix ?? null);
  const affecte = lien(v.chauffeur);
  const conflit = affecte && v.date && v.heure ? trajetVoisin(affecte.id, prevueLe({ valeurs: v }), etat.fiches, fiche?.id) : undefined;
  const dates = repete && v.date ? repetitions(texte(v.date), fin, jours) : [];

  if (!fiche && !peutCreer(r, e.role)) return <PasOuvert />;

  const enregistrer = async (encore: boolean) => {
    const nom = client.trim();
    if (!nom) throw new Error("Donnez le nom du client.");
    if (!prix) throw new Error("Indiquez le prix convenu.");
    if (repete && dates.length === 0) throw new Error("Aucun jour ne correspond à cette répétition.");
    if (dates.length > REPETITIONS_MAX) throw new Error(`Pas plus de ${REPETITIONS_MAX} courses à la fois. Rapprochez la dernière date.`);
    const telephone = texte(v.telephone).trim();
    const operations: Parameters<typeof noterTout>[0] = [];
    const deja = lien(v.client);
    let sien = deja?.nom === nom ? deja : etat.clients.find((c) => sansAccent(c.nom) === sansAccent(nom));
    if (!sien) {
      sien = { id: nouvelId(), nom };
      operations.push({
        type: "client.enregistre",
        corps: { clientId: sien.id, nom, telephone: telephone ? normaliserTelephone(telephone) : null, retire: false },
      });
    }
    const valeurs = rangerValeurs(r.champs, {
      ...v,
      prix,
      client: { id: sien.id, nom: sien.nom },
      ...(livraison && memeExpediteur ? { expediteur: nom, tel_expediteur: telephone } : {}),
      ...(v.aller_retour === true ? {} : livraison ? {} : { date_retour: null, heure_retour: null }),
      supplements: supplements
        .filter((s) => (choisis[s.id] ?? 0) > 0)
        .map((s) => (choisis[s.id]! > 1 ? `${choisis[s.id]} × ${s.valeurs.nom}` : s.valeurs.nom))
        .join(", "),
    });
    const ficheId = fiche?.id ?? nouvelId();
    if (fiche) operations.push(...operationsModifier(fiche, valeurs));
    else if (dates.length > 0) {
      const ecart = valeurs.date_retour ? joursEntre(texte(valeurs.date), texte(valeurs.date_retour)).length - 1 : 0;
      for (const [i, date] of dates.entries())
        operations.push(
          operationCreer(e, cle, i === 0 ? ficheId : nouvelId(), {
            ...valeurs,
            date,
            ...(valeurs.date_retour ? { date_retour: ajouterJours(date, ecart) } : {}),
          }),
        );
    } else operations.push(operationCreer(e, cle, ficheId, valeurs));
    await noterTout(operations);
    if (!encore) {
      location.hash = adresseDe({ id: ficheId, registre: cle });
      return;
    }
    // Même collecte, autre destinataire : seul ce qui change est à remplir.
    definirAjoutee(texte(valeurs.destinataire));
    definir({ ...valeurs, client: sien, destinataire: null, tel_destinataire: null, arrivee: null, distance: null, prix: null });
    definirPrixTape(false);
    scrollTo(0, 0);
  };

  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const encore = (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "encore";
        void lancer(() => enregistrer(encore));
      }}
    >
      <h1>{fiche ? `Modifier ${fiche.numero ?? ""}` : r.nouveau}</h1>
      {ajoutee && (
        <p className="message bien" role="status">
          Livraison pour {ajoutee} enregistrée. Au destinataire suivant.
        </p>
      )}
      <datalist id="adresses">
        {adresses.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <datalist id="clients">
        {etat.clients.map((c) => (
          <option key={c.id} value={c.nom} />
        ))}
      </datalist>

      <section className="pile">
        <h2>Client</h2>
        <Champ
          titre="Nom du client"
          list="clients"
          required
          maxLength={160}
          value={client}
          onChange={(x) => {
            definirClient(x.target.value);
            const connu = etat.clients.find((c) => c.nom === x.target.value);
            if (connu?.telephone) changer({ telephone: connu.telephone });
          }}
        />
        {saisir("telephone")}
      </section>

      {!livraison && forfaits.length > 0 && (
        <section className="serre">
          <h2>Forfait</h2>
          <div className="pastilles">
            {forfaits.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={v.depart === f.valeurs.depart && v.arrivee === f.valeurs.arrivee && v.categorie === f.valeurs.categorie}
                onClick={() => {
                  changer({ depart: f.valeurs.depart!, arrivee: f.valeurs.arrivee!, categorie: f.valeurs.categorie! });
                  definirPrixTape(false);
                }}
              >
                {texte(f.valeurs.nom)}, {formaterF(Number(f.valeurs.prix))}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="pile">
        <h2>{livraison ? "Collecte" : "Trajet"}</h2>
        {livraison && (
          <label className="option">
            <input type="checkbox" checked={memeExpediteur} onChange={(x) => definirMeme(x.target.checked)} />
            Le client est l’expéditeur
          </label>
        )}
        {livraison && !memeExpediteur && (
          <>
            {saisir("expediteur")}
            {saisir("tel_expediteur")}
          </>
        )}
        <Adresse titre={livraison ? "Adresse de collecte" : "Départ"} valeur={v.depart} changer={(depart) => changer({ depart })} />
        {!livraison && <Adresse titre="Arrivée" valeur={v.arrivee} changer={(arrivee) => changer({ arrivee })} />}
        <div className="deux">
          {saisir("date")}
          {saisir("heure")}
        </div>
        {!livraison && saisir("aller_retour")}
        {v.aller_retour === true && (
          <div className="deux">
            {saisir("date_retour")}
            {saisir("heure_retour")}
          </div>
        )}
      </section>

      {livraison && (
        <>
          <section className="pile">
            <h2>Destinataire</h2>
            {saisir("destinataire")}
            {saisir("tel_destinataire")}
            <Adresse titre="Adresse de livraison" valeur={v.arrivee} changer={(arrivee) => changer({ arrivee })} />
          </section>
          <section className="pile">
            <h2>Colis</h2>
            {saisir("colis")}
            <div className="deux">
              {saisir("taille")}
              {saisir("vitesse")}
            </div>
            {saisir("fragile")}
            <details>
              <summary>Poids et valeur déclarée</summary>
              <div className="deux">
                {saisir("poids")}
                {saisir("valeur")}
              </div>
            </details>
          </section>
        </>
      )}

      {!livraison && (
        <section className="pile">
          <h2>Passagers</h2>
          <div className="deux">
            {saisir("passagers")}
            {saisir("bagages")}
          </div>
          <details>
            <summary>Siège enfant, mobilité réduite, vol</summary>
            <div className="pile">
              {saisir("sieges")}
              {saisir("mobilite")}
              {saisir("vol")}
            </div>
          </details>
        </section>
      )}

      <section className="pile">
        <h2>Prix</h2>
        <div className="deux">
          {saisir("categorie")}
          {saisir("distance")}
        </div>
        {texte(v.depart) && texte(v.arrivee) && (
          <a href={itineraire(texte(v.depart), texte(v.arrivee))} target="_blank" rel="noreferrer">
            Voir la distance sur Google Maps
          </a>
        )}
        {supplements.length > 0 && (
          <fieldset className="serre">
            <legend>Suppléments</legend>
            {supplements.map((s) => (
              <label key={s.id} className="option">
                <input
                  type="checkbox"
                  checked={(choisis[s.id] ?? 0) > 0}
                  onChange={(x) => definirChoisis({ ...choisis, [s.id]: x.target.checked ? 1 : 0 })}
                />
                {texte(s.valeurs.nom)}, {formaterF(Number(s.valeurs.prix))}
                {s.valeurs.mode === "passager" && " par passager"}
              </label>
            ))}
          </fieldset>
        )}
        {devis ? (
          <ul className="somme carte">
            {devis.lignes.map((l, i) => (
              <li key={i}>
                {l.nom} <b>{formaterF(l.montant)}</b>
              </li>
            ))}
            <li className="total">
              Prix proposé <b>{formaterF(devis.total)}</b>
            </li>
          </ul>
        ) : (
          <p className="doux">Donnez la distance pour un prix proposé, ou tapez le prix convenu.</p>
        )}
        <Champ
          titre="Prix convenu, en F"
          inputMode="numeric"
          required
          value={typeof prix === "number" ? prix.toLocaleString("fr-FR") : ""}
          onChange={(x) => {
            definirPrixTape(true);
            const chiffres = x.target.value.replace(/\D/g, "");
            changer({ prix: chiffres ? Number(chiffres) : null });
          }}
        />
        {prixTape && devis && devis.total !== prix && (
          <button type="button" className="lien" onClick={() => definirPrixTape(false)}>
            Reprendre le prix proposé
          </button>
        )}
      </section>

      <section className="pile">
        <h2>{livraison ? "Livreur" : "Chauffeur"}</h2>
        <ChoixChauffeur etat={etat} usage={usage} choisi={affecte?.id ?? ""} choisir={(c) => definir((avant) => confier(avant, c))} />
        {conflit && (
          <p className="message">
            {affecte!.nom} a déjà un trajet à {texte(conflit.valeurs.heure)} : {texte(conflit.valeurs.depart)},{" "}
            {texte(conflit.valeurs.arrivee)}.
          </p>
        )}
        {saisir("consigne")}
      </section>

      {!livraison && !fiche && (
        <section className="serre">
          <label className="option">
            <input type="checkbox" checked={repete} onChange={(x) => definirRepete(x.target.checked)} />
            Cette course se répète
          </label>
          {repete && (
            <div className="pile retrait">
              <div className="pastilles" role="group" aria-label="Jours">
                {JOURS.map((nom, i) => (
                  <button
                    key={nom}
                    type="button"
                    aria-pressed={jours.includes(i + 1)}
                    onClick={() => definirJours(jours.includes(i + 1) ? jours.filter((j) => j !== i + 1) : [...jours, i + 1])}
                  >
                    {nom}
                  </button>
                ))}
              </div>
              <Champ titre="Jusqu’au" type="date" value={fin} onChange={(x) => definirFin(x.target.value)} />
              <p className="doux">
                {pluriel(dates.length, "course")}, {pluriel(REPETITIONS_MAX, "course")} au plus.
              </p>
            </div>
          )}
        </section>
      )}

      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      {livraison && !fiche && (
        <button className="bouton creux" value="encore" disabled={enCours}>
          Enregistrer et ajouter un destinataire
        </button>
      )}
      <a href={fiche ? adresseDe(fiche) : `#${cle}`}>Annuler</a>
    </form>
  );
}

const Adresse = ({ titre, valeur, changer }: { titre: string; valeur: Valeurs[string] | undefined; changer: (v: string) => void }) => (
  <Champ titre={titre} list="adresses" required maxLength={300} value={texte(valeur)} onChange={(x) => changer(x.target.value)} />
);

function ChoixChauffeur({
  etat,
  usage,
  choisi,
  choisir,
}: {
  etat: Etat;
  usage: Usage;
  choisi: string;
  choisir: (c: Fiche | undefined) => void;
}) {
  const connus = chauffeursPour(usage, etat.fiches);
  const actuel = etat.fiches.find((f) => f.id === choisi);
  // Un chauffeur suspendu ou parti reste affiché là où il était.
  const choix = actuel && !connus.includes(actuel) ? [actuel, ...connus] : connus;
  return choix.length === 0 ? (
    <p className="doux">
      Aucun chauffeur pour le moment. <a href="#chauffeurs-nouveau.chauffeurs">Ajouter un chauffeur</a>
    </p>
  ) : (
    <label className="champ">
      Affecter à
      <select value={choisi} onChange={(x) => choisir(choix.find((f) => f.id === x.target.value))}>
        <option value="">Affecter plus tard</option>
        {choix.map((f) => (
          <option key={f.id} value={f.id}>
            {[texte(f.valeurs.nom), texte(f.valeurs.vehicule), f.statut !== "disponible" && statutDe(f)!.nom.toLowerCase()]
              .filter(Boolean)
              .join(", ")}
          </option>
        ))}
      </select>
    </label>
  );
}

const DEJA = ["client", "telephone", "expediteur", "tel_expediteur", "destinataire", "tel_destinataire", "depart", "arrivee"];
const CACHES = [...DEJA, "date", "heure", "chauffeur", "conducteur", "prix"];

export function FicheTrajet({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const livraison = f.registre === "livraisons";
  const v = f.valeurs;
  const [client, destinataire] = [lien(v.client)!.nom, texte(v.destinataire)];
  const sien = chauffeur(f, etat);
  const suit = peutSuivre(f, acteur(e));
  const bonjour = (nom: string) => `Bonjour ${nom}, ici ${e.nom}. `;
  const annonce =
    f.statut === "a_faire"
      ? `Votre ${livraison ? "livraison" : "course"} du ${moment(f)} est bien notée.`
      : `Votre ${livraison ? "livreur" : "chauffeur"} ${lien(v.chauffeur)?.nom ?? ""} est en route${v.vehicule ? `, véhicule ${v.vehicule}` : ""}.`;
  return (
    <UneFiche
      etat={etat}
      f={f}
      deja={[...CACHES, ...["mobilite", "aller_retour", "fragile"].filter((c) => v[c] !== true)]}
      legendes={livraison ? ["Colis collecté", "Colis remis"] : undefined}
      papier={<Bordereau etat={etat} f={f} />}
    >
      <section className="carte pile">
        <h2>{moment(f)}</h2>
        <div className="serre">
          <span className="doux">{livraison ? `Collecte chez ${texte(v.expediteur)}` : `Départ, ${client}`}</span>
          <b>{texte(v.depart)}</b>
          {livraison ? (
            <Joindre nom={texte(v.expediteur)} telephone={texte(v.tel_expediteur)} message={bonjour(texte(v.expediteur)) + annonce} />
          ) : (
            <Joindre nom={client} telephone={texte(v.telephone)} message={bonjour(client) + annonce} />
          )}
        </div>
        <div className="serre">
          <span className="doux">{livraison ? `Livraison à ${destinataire}` : "Arrivée"}</span>
          <b>{texte(v.arrivee)}</b>
          {livraison && (
            <Joindre
              nom={destinataire}
              telephone={texte(v.tel_destinataire)}
              message={`${bonjour(destinataire)}Nous avons un colis pour vous de la part de ${texte(v.expediteur)}.`}
            />
          )}
        </div>
        <a className="bouton creux" href={itineraire(texte(v.depart), texte(v.arrivee))} target="_blank" rel="noreferrer">
          Itinéraire sur Google Maps
        </a>
        <p className="entre">
          Prix <b>{formaterF(Number(v.prix))}</b>
        </p>
      </section>
      {peutModifier(f, acteur(e)) && !statutDe(f)?.clos ? (
        <Affecter etat={etat} f={f} />
      ) : (
        v.chauffeur && e.role !== "employe" && <p>{lien(v.chauffeur)!.nom}</p>
      )}
      {/* Un chauffeur sans accès reçoit tout par WhatsApp. */}
      {sien && !statutDe(f)?.clos && e.role !== "employe" && (
        <Joindre
          nom={texte(sien.valeurs.nom)}
          ecrire={livraison ? "Envoyer la livraison" : "Envoyer la course"}
          telephone={texte(sien.valeurs.telephone)}
          message={[
            `${registreDe(f.registre)!.nom.replace(/s$/, "")} ${f.numero ?? ""}, ${moment(f)}`,
            `Départ : ${texte(v.depart)}${livraison ? ` (${texte(v.expediteur)}, ${texte(v.tel_expediteur)})` : ""}`,
            `Arrivée : ${texte(v.arrivee)}${livraison ? ` (${destinataire}, ${texte(v.tel_destinataire)})` : ""}`,
            livraison ? `Colis : ${texte(v.colis)}` : `Client : ${client}, ${texte(v.telephone)}`,
            texte(v.consigne),
            aEncaisser(f) > 0 ? `À encaisser : ${formaterF(aEncaisser(f))}` : "Déjà payé",
          ]
            .filter(Boolean)
            .join("\n")}
        />
      )}
      {livraison && suit && !f.photos.some((p) => p.legende.startsWith("Signature")) && ["collecte", "livree"].includes(f.statut!) && (
        <Signature
          nom={destinataire}
          signer={(image) =>
            noter("fiche.photo", {
              registre: f.registre,
              ficheId: f.id,
              pour: f.pour,
              legende: `Signature de ${destinataire}`.slice(0, 160),
              image,
            })
          }
        />
      )}
    </UneFiche>
  );
}

function Affecter({ etat, f }: { etat: Etat; f: Fiche }) {
  const { enCours, erreur, lancer } = useAction();
  const [choisi, definir] = useState(lien(f.valeurs.chauffeur)?.id ?? "");
  const nouveau = etat.fiches.find((x) => x.id === choisi);
  const conflit = nouveau && trajetVoisin(nouveau.id, prevueLe(f), etat.fiches, f.id);
  const change = choisi !== (lien(f.valeurs.chauffeur)?.id ?? "");
  return (
    <section className="serre">
      <h2>{f.registre === "livraisons" ? "Livreur" : "Chauffeur"}</h2>
      <ChoixChauffeur etat={etat} usage={f.registre as Usage} choisi={choisi} choisir={(c) => definir(c?.id ?? "")} />
      {conflit && (
        <p className="message">
          Déjà un trajet à {texte(conflit.valeurs.heure)} : {texte(conflit.valeurs.depart)}, {texte(conflit.valeurs.arrivee)}.
        </p>
      )}
      <Erreur texte={erreur} />
      {change && (
        <button
          className="bouton"
          disabled={enCours}
          onClick={() => void lancer(() => noterTout(operationsModifier(f, confier(f.valeurs, nouveau))))}
        >
          {nouveau ? `Affecter à ${texte(nouveau.valeurs.nom)}` : "Retirer l’affectation"}
        </button>
      )}
    </section>
  );
}

/** Le papier que l'on remet : bon de course, ou bordereau de livraison à signer. */
function Bordereau({ etat, f }: { etat: Etat; f: Fiche }) {
  const v = f.valeurs;
  const livraison = f.registre === "livraisons";
  const personne = (nom: string, tel: string) => [texte(v[nom]), texte(v[tel])].filter(Boolean).join(", ");
  return (
    <Feuille entreprise={etat.entreprise!} titre={`${livraison ? "Bordereau de livraison" : "Bon de course"} ${f.numero ?? ""}`}>
      <Lignes
        lignes={[
          ["Client", [lien(v.client)?.nom, texte(v.telephone)].filter(Boolean).join(", ")],
          ["Date", `${texte(v.date).split("-").reverse().join("/")} à ${texte(v.heure)}`],
          ["Expéditeur", personne("expediteur", "tel_expediteur")],
          [livraison ? "Adresse de collecte" : "Départ", texte(v.depart)],
          ["Destinataire", personne("destinataire", "tel_destinataire")],
          [livraison ? "Adresse de livraison" : "Arrivée", texte(v.arrivee)],
          ["Colis", [texte(v.colis), v.fragile && "fragile"].filter(Boolean).join(", ")],
          ["Valeur déclarée", v.valeur ? formaterF(Number(v.valeur)) : null],
          ["Passagers", v.passagers ? String(v.passagers) : null],
          ["Suppléments", texte(v.supplements)],
          [livraison ? "Livreur" : "Chauffeur", lien(v.chauffeur)?.nom],
          ["Véhicule", texte(v.vehicule)],
          ["Prix", formaterF(Number(v.prix))],
          ["Reste à payer", aEncaisser(f) > 0 ? formaterF(aEncaisser(f)) : "Réglé"],
        ]}
      />
      <div className="visas">
        <div>{livraison ? "Le livreur" : "Le chauffeur"}</div>
        <div>{livraison ? "Le destinataire" : "Le client"}</div>
      </div>
    </Feuille>
  );
}
