import { useState } from "react";

import {
  ajouterJours,
  formaterF,
  joursDeLocation,
  joursEntre,
  jourCourt,
  jourDe,
  jourLong,
  nomDeFiche,
  normaliserTelephone,
  nouvelId,
  occupations,
  peutCreer,
  prevueLe,
  prixLocation,
  registreDe,
  statutDe,
  type Etat,
  type Fiche,
  type Valeurs,
} from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { Erreur, useAction } from "../../outils.tsx";
import { lien, rangerValeurs, Saisie, valeursDeDepart } from "../entreprise/champs.tsx";
import { aujourdhui, Champ, Feuille, Lignes, PasOuvert, pluriel } from "../entreprise/commun.tsx";
import { adresseDe, Liste, operationCreer, operationsModifier, UneFiche, type PropsFormulaire } from "../entreprise/Registre.tsx";
import { Joindre, texte } from "./commun.tsx";

const finDe = (v: Valeurs) => new Date(`${v.fin}T${v.heure_fin || "00:00"}`).getTime();
const nombre = (v: Valeurs[string] | undefined) => (typeof v === "number" ? v : 0);

/** Les kilomètres au-delà de ceux compris dans le prix. */
function kilometresEnPlus(v: Valeurs, vehicule: Fiche | undefined, jours: number) {
  const inclus = nombre(vehicule?.valeurs.km_inclus);
  if (!inclus || !v.km_retour || v.km_depart === null) return null;
  const km = nombre(v.km_retour) - nombre(v.km_depart) - inclus * jours;
  return km > 0 ? { km, montant: km * nombre(vehicule!.valeurs.km_sup) } : null;
}

/** Avant la liste : quel véhicule est libre, et quand. */
export function ListeDesLocations(props: { etat: Etat; module: string; choisi?: string }) {
  return (
    <>
      <Liste {...props} />
      <Disponibilites etat={props.etat} />
    </>
  );
}

const JOURS_MONTRES = 14;
function Disponibilites({ etat }: { etat: Etat }) {
  const debut = aujourdhui();
  const jours = joursEntre(debut, ajouterJours(debut, JOURS_MONTRES - 1));
  const vehicules = etat.fiches.filter((f) => f.registre === "vehicules_location");
  if (vehicules.length === 0) return null;
  return (
    <section className="pile">
      <h2>Disponibilités sur {JOURS_MONTRES} jours</h2>
      <div className="defile">
        <table className="tableau disponibilites">
          <thead>
            <tr>
              <th>Véhicule</th>
              {jours.map((j) => (
                <th key={j}>{Number(j.slice(8))}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {vehicules.map((v) => (
              <tr key={v.id}>
                <th>
                  <a href={adresseDe(v)}>{nomDeFiche(v)}</a>
                </th>
                {jours.map((j) => {
                  const matin = new Date(`${j}T00:00`).getTime();
                  const [pris] = occupations(v.id, matin, matin + 86_400_000, etat.fiches);
                  return (
                    <td key={j}>
                      {pris ? (
                        <a
                          href={adresseDe(pris)}
                          className={pris.registre === "locations" ? "pris" : "bloque"}
                          aria-label={`${pris.registre === "locations" ? "Loué" : "Indisponible"} le ${jourCourt(j)}`}
                        />
                      ) : (
                        <span aria-label={`Libre le ${jourCourt(j)}`} />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="legende">
        <li className="loue">Loué</li>
        <li className="bloque">Indisponible</li>
      </ul>
    </section>
  );
}

export function FormulaireLocation({ etat, cle, connues = {}, fiche }: PropsFormulaire) {
  const e = etat.entreprise!;
  const r = registreDe(cle)!;
  const [v, definir] = useState<Valeurs>(() => valeursDeDepart(r.champs, e, fiche?.valeurs ?? connues));
  const [client, definirClient] = useState(lien(v.client)?.nom ?? "");
  const [prixTape, definirPrixTape] = useState(Boolean(fiche));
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
  const vehicule = etat.fiches.find((f) => f.id === lien(v.vehicule)?.id);
  const complet = Boolean(v.date && v.heure && v.fin && v.heure_fin);
  const [debut, fin] = [prevueLe({ valeurs: v }), finDe(v)];
  const jours = complet && fin > debut ? joursDeLocation(debut, fin) : 0;
  const enPlus = kilometresEnPlus(v, vehicule, jours);
  const propose = vehicule && jours > 0 ? prixLocation(jours, vehicule.valeurs) + (enPlus?.montant ?? 0) : null;
  const prix = prixTape ? v.prix! : (propose ?? v.prix ?? null);
  const pris = vehicule && jours > 0 ? occupations(vehicule.id, debut, fin, etat.fiches, fiche?.id) : [];
  if (!fiche && !peutCreer(r, e.role)) return <PasOuvert />;

  const enregistrer = async () => {
    const nom = client.trim();
    if (!nom) throw new Error("Donnez le nom du client.");
    if (complet && jours === 0) throw new Error("Le retour doit venir après le départ.");
    if (pris.length > 0) throw new Error("Ce véhicule n’est pas libre à ces dates.");
    if (!prix) throw new Error("Indiquez le prix convenu.");
    const operations: Parameters<typeof noterTout>[0] = [];
    let sien = lien(v.client)?.nom === nom ? lien(v.client) : etat.clients.find((c) => c.nom.toLowerCase() === nom.toLowerCase());
    if (!sien) {
      sien = { id: nouvelId(), nom };
      const telephone = texte(v.telephone).trim();
      operations.push({
        type: "client.enregistre",
        corps: { clientId: sien.id, nom, telephone: telephone ? normaliserTelephone(telephone) : null, retire: false },
      });
    }
    const valeurs = rangerValeurs(r.champs, {
      ...v,
      prix,
      caution: v.caution ?? vehicule?.valeurs.caution ?? null,
      client: { id: sien.id, nom: sien.nom },
    });
    const ficheId = fiche?.id ?? nouvelId();
    if (fiche) operations.push(...operationsModifier(fiche, valeurs));
    else operations.push(operationCreer(e, cle, ficheId, valeurs));
    await noterTout(operations);
    location.hash = adresseDe({ id: ficheId, registre: cle });
  };
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        void lancer(enregistrer);
      }}
    >
      <h1>{fiche ? `Modifier ${fiche.numero ?? ""}` : r.nouveau}</h1>
      <section className="pile">
        <h2>Véhicule et dates</h2>
        {saisir("vehicule")}
        <div className="deux">
          {saisir("date")}
          {saisir("heure")}
          {saisir("fin")}
          {saisir("heure_fin")}
        </div>
        {pris.map((f) => (
          <p key={f.id} className="message">
            Déjà pris du {jourCourt(texte(f.valeurs.date))} au {jourCourt(texte(f.valeurs.fin))} :{" "}
            {f.registre === "locations" ? nomDeFiche(f) : "véhicule indisponible"}.
          </p>
        ))}
        {vehicule && jours > 0 && pris.length === 0 && <p className="message bien">Libre à ces dates.</p>}
      </section>
      <section className="pile">
        <h2>Conducteur</h2>
        <datalist id="clients">
          {etat.clients.map((c) => (
            <option key={c.id} value={c.nom} />
          ))}
        </datalist>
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
        {saisir("permis")}
      </section>
      <details>
        <summary>Lieux de remise et de retour</summary>
        <div className="pile">
          {saisir("lieu")}
          {saisir("lieu_retour")}
        </div>
      </details>
      {fiche && (
        <section className="pile">
          <h2>Compteur</h2>
          <div className="deux">
            {saisir("km_depart")}
            {saisir("km_retour")}
          </div>
        </section>
      )}
      <section className="pile">
        <h2>Prix et caution</h2>
        {propose !== null && (
          <ul className="somme carte">
            <li>
              {pluriel(jours, "jour")} <b>{formaterF(propose - (enPlus?.montant ?? 0))}</b>
            </li>
            {enPlus && (
              <li>
                {enPlus.km} km en plus <b>{formaterF(enPlus.montant)}</b>
              </li>
            )}
            <li className="total">
              Prix proposé <b>{formaterF(propose)}</b>
            </li>
          </ul>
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
        {prixTape && propose !== null && propose !== prix && (
          <button type="button" className="lien" onClick={() => definirPrixTape(false)}>
            Reprendre le prix proposé
          </button>
        )}
        <Saisie
          champ={r.champs.find((c) => c.cle === "caution")!}
          valeur={v.caution ?? vehicule?.valeurs.caution ?? null}
          valeurs={v}
          etat={etat}
          changer={(caution) => changer({ caution })}
        />
        {saisir("caution_etat")}
        {saisir("consigne")}
      </section>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      <a className="retour" href={fiche ? adresseDe(fiche) : "#locations"}>Annuler</a>
    </form>
  );
}

export function FicheLocation({ etat, f }: { etat: Etat; f: Fiche }) {
  const e = etat.entreprise!;
  const v = f.valeurs;
  const vehicule = etat.fiches.find((x) => x.id === lien(v.vehicule)?.id);
  const jours = joursDeLocation(prevueLe(f), finDe(v));
  const client = lien(v.client)!.nom;
  const enPlus = kilometresEnPlus(v, vehicule, jours);
  const retard = f.statut === "en_cours" && finDe(v) < Date.now();
  return (
    <UneFiche
      etat={etat}
      f={f}
      deja={["telephone"]}
      legendes={["État au départ", "État au retour"]}
      papier={<Contrat etat={etat} f={f} vehicule={vehicule} jours={jours} />}
    >
      <Joindre
        nom={client}
        telephone={texte(v.telephone)}
        message={`Bonjour ${client}, ici ${e.nom}. ${
          retard
            ? `Le retour du véhicule était prévu le ${jourLong(texte(v.fin))} à ${texte(v.heure_fin)}. Merci de nous rappeler.`
            : `Votre location ${f.numero ?? ""} va du ${jourLong(texte(v.date))} à ${texte(v.heure)} au ${jourLong(texte(v.fin))} à ${texte(v.heure_fin)}.`
        }`}
      />
      {f.statut === "en_cours" && (
        <p className="doux">Au retour, notez le compteur et la caution avec « Modifier », puis touchez « Véhicule rendu ».</p>
      )}
      {enPlus && (
        <p className="message">
          {enPlus.km} km au-delà du compris : {formaterF(enPlus.montant)}. Le prix se met à jour avec « Modifier ».
        </p>
      )}
      {statutDe(f)?.clos === "bien" && v.caution_etat === "recue" && (
        <p className="message">La caution de {formaterF(nombre(v.caution))} est encore chez vous.</p>
      )}
    </UneFiche>
  );
}

/** Le contrat reprend la saisie ; les conditions générales restent à l'entreprise. */
function Contrat({ etat, f, vehicule, jours }: { etat: Etat; f: Fiche; vehicule: Fiche | undefined; jours: number }) {
  const v = f.valeurs;
  const w = vehicule?.valeurs ?? {};
  return (
    <Feuille entreprise={etat.entreprise!} titre={`Contrat de location ${f.numero ?? ""}`}>
      <Lignes
        lignes={[
          ["Locataire", lien(v.client)?.nom],
          ["Téléphone", texte(v.telephone)],
          ["Permis de conduire", texte(v.permis)],
          ["Véhicule", [lien(v.vehicule)?.nom, texte(w.immatriculation)].filter(Boolean).join(", ")],
          ["Départ", `${jourLong(texte(v.date))} à ${texte(v.heure)}`],
          ["Lieu de remise", texte(v.lieu)],
          ["Retour", `${jourLong(texte(v.fin))} à ${texte(v.heure_fin)}`],
          ["Lieu de retour", texte(v.lieu_retour) || texte(v.lieu)],
          ["Durée", pluriel(jours, "jour")],
          ["Prix", formaterF(nombre(v.prix))],
          ["Caution", v.caution ? formaterF(nombre(v.caution)) : null],
          ["Kilomètres compris", w.km_inclus ? `${nombre(w.km_inclus) * jours} km` : null],
          ["Kilomètre en plus", w.km_sup ? formaterF(nombre(w.km_sup)) : null],
          ["Compteur au départ", v.km_depart ? `${nombre(v.km_depart).toLocaleString("fr-FR")} km` : null],
          ["Compteur au retour", v.km_retour ? `${nombre(v.km_retour).toLocaleString("fr-FR")} km` : null],
        ]}
      />
      {texte(v.consigne) && <p className="texte-long">{texte(v.consigne)}</p>}
      <p>
        Le locataire reconnaît avoir reçu le véhicule en bon état de marche et s’engage à le rendre à la date prévue. La caution est rendue
        au retour, après contrôle du véhicule.
      </p>
      <p>Fait le {jourLong(jourDe(f.le))}</p>
      <div className="visas">
        <div>Le loueur</div>
        <div>Le locataire, « lu et approuvé »</div>
      </div>
    </Feuille>
  );
}
