import { useState } from "react";

import { JOURS, nomLieu, nouvelId, plageDite, RUBRIQUES_ANNUAIRE, type Carte, type Details, type FicheAnnuaire } from "@fiessou/noyau";

import { api } from "../api.ts";
import { Icone, type Trait } from "../icones.tsx";
import { Feuille } from "../mouvement.tsx";
import { Erreur, telephoneLisible, useAction } from "../outils.tsx";
import { CONNEXION, INSCRIPTION } from "../public/adresses.ts";
import { Lien } from "../public/Lien.tsx";
import { Attente, Embleme, Ouvert, useLecture } from "./commun.tsx";
import { Banniere } from "./dessins.tsx";
import { ACCUEIL, DEMANDES } from "./navigation.ts";
import { garderRetour } from "./retour.ts";

/** Reprend la recherche d'où l'on vient ; ouverte par un lien partagé, la page mène à l'accueil. */
const Retour = () => (
  <button className="ann-retour" onClick={() => (history.length > 1 ? history.back() : location.assign(ACCUEIL))}>
    <Icone nom="chevron" />
    Retour
  </button>
);

export function Fiche({ id }: { id: string }) {
  const lecture = useLecture(id, () => api.annuaire.fiche(id));
  const f = lecture.donnees;
  if (!f)
    return (
      <main className="ann-large ann-corps">
        <Attente lecture={lecture} />
        <Lien href={ACCUEIL}>Retour à l’annuaire</Lien>
      </main>
    );
  const { carte, details } = f;
  return (
    <main className="ann-large ann-fiche">
      <div className="ann-photo">
        <Banniere carte={carte} large />
        <Retour />
      </div>
      <header>
        <Embleme carte={carte} />
        <div>
          <h1>{carte.nom}</h1>
          <p>
            {RUBRIQUES_ANNUAIRE[carte.rubrique]}, {nomLieu(carte)}
          </p>
          <Ouvert horaires={carte.horaires} />
        </div>
      </header>
      {details ? <Ouverte carte={carte} details={details} /> : <Fermee fiche={f} />}
    </main>
  );
}

function Fermee({ fiche: { acces, carte } }: { fiche: FicheAnnuaire }) {
  return (
    <section className="ann-bloc ann-inviter">
      <Icone nom="cle" />
      {acces === "a-verifier" ? (
        <>
          <h2>Terminez la vérification de votre compte</h2>
          <p>Vous verrez ensuite les services et les coordonnées de {carte.nom}.</p>
          <a className="bouton" href={CONNEXION} onClick={() => garderRetour()}>
            Terminer mon compte
          </a>
        </>
      ) : (
        <>
          <h2>Créez votre compte pour voir la suite</h2>
          <p>Les services, le numéro, l’adresse et la demande de devis s’ouvrent avec un compte Fiessou.</p>
          <div className="rang">
            <a className="bouton" href={INSCRIPTION} onClick={() => garderRetour()}>
              Créer mon compte
            </a>
            <a className="bouton creux" href={CONNEXION} onClick={() => garderRetour()}>
              J’ai déjà un compte
            </a>
          </div>
        </>
      )}
    </section>
  );
}

function Ouverte({ carte, details: d }: { carte: Carte; details: Details }) {
  const [devis, ouvrir] = useState(false);
  const contacts: [Trait, string, string, string][] = [];
  const memeNumero = d.telephone !== null && d.telephone === d.whatsapp;
  if (d.telephone) contacts.push(["appel", `tel:${d.telephone}`, telephoneLisible(d.telephone), "Téléphone"]);
  if (d.whatsapp) contacts.push(["bulle", `https://wa.me/${d.whatsapp.slice(1)}`, memeNumero ? "Écrire sur WhatsApp" : telephoneLisible(d.whatsapp), "WhatsApp"]);
  if (d.email) contacts.push(["lettre", `mailto:${d.email}`, d.email, "E-mail"]);
  if (d.site) contacts.push(["globe", d.site, d.site.replace(/^https?:\/\/|\/$/g, ""), "Site internet"]);
  const { position: p } = d;
  return (
    <>
      <div className="ann-principal">
        {d.presentation && <p className="ann-presentation">{d.presentation}</p>}
        {d.services.length > 0 && (
          <section className="ann-bloc">
            <h2>Services et produits</h2>
            <ul>
              {d.services.map((s) => (
                <li key={s.nom}>
                  <strong>{s.nom}</strong>
                  {s.detail && <p className="doux">{s.detail}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
        {carte.horaires && (
          <section className="ann-bloc">
            <h2>Horaires</h2>
            <dl>
              {JOURS.map((jour, i) => (
                <div key={jour}>
                  <dt>{jour}</dt>
                  <dd>{plageDite(carte.horaires![i]!)}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
      <div className="ann-cote">
        <button className="ann-orange" onClick={() => ouvrir(true)}>
          Demander un devis
        </button>
        <section className="ann-bloc">
          <h2>Coordonnées</h2>
          <ul>
            {contacts.map(([icone, adresse, texte, genre]) => (
              <li key={genre} className="ann-contact">
                <Icone nom={icone} />
                <div>
                  <a href={adresse} {...(adresse.startsWith("http") && { target: "_blank", rel: "noopener noreferrer nofollow" })}>
                    {texte}
                  </a>
                  <p className="doux">{genre}</p>
                </div>
              </li>
            ))}
            <li className="ann-contact">
              <Icone nom="repere" />
              <div>
                <strong>{[d.adresse, carte.commune, carte.ville].filter(Boolean).join(", ")}</strong>
                {d.repere && <p className="doux">Repère : {d.repere}</p>}
              </div>
            </li>
          </ul>
          {p && (
            <a
              className="bouton creux"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://www.google.com/maps/dir/?api=1&destination=${p.latitude},${p.longitude}`}
            >
              <Icone nom="plan" />
              Itinéraire vers la position exacte
            </a>
          )}
        </section>
      </div>
      {devis && <Devis carte={carte} services={d.services} fermer={() => ouvrir(false)} />}
    </>
  );
}

const AUTRE = "Autre besoin";
function Devis({ carte, services, fermer }: { carte: Carte; services: Details["services"]; fermer: () => void }) {
  // Un seul identifiant par feuille ouverte : un double appui n'envoie qu'une demande.
  const [id] = useState(nouvelId);
  const [envoyee, noter] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  if (envoyee)
    return (
      <Feuille titre="Demande envoyée" fermer={fermer}>
        <h2>Demande envoyée à {carte.nom}</h2>
        <p>Vous verrez sa réponse dans « Mes demandes ».</p>
        <Lien className="bouton" href={DEMANDES}>
          Voir mes demandes
        </Lien>
        <button className="lien" onClick={fermer}>
          Fermer
        </button>
      </Feuille>
    );
  return (
    <Feuille titre="Demander un devis" fermer={fermer}>
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const service = String(f.get("service") ?? "");
          void lancer(async () => {
            await api.annuaire.demander(carte.id, { id, service: service || null, besoin: String(f.get("besoin")) });
            noter(true);
          });
        }}
      >
        <h2>Demander un devis à {carte.nom}</h2>
        {services.length > 0 && (
          <label className="champ">
            Service
            <select name="service">
              {services.map((s) => (
                <option key={s.nom}>{s.nom}</option>
              ))}
              <option value="">{AUTRE}</option>
            </select>
          </label>
        )}
        <label className="champ">
          Votre besoin
          <textarea name="besoin" rows={5} minLength={10} maxLength={1000} required placeholder="Ce qu’il vous faut, en quelle quantité, où et pour quand" />
        </label>
        <p className="doux">Votre nom est transmis avec la demande. Votre numéro n’est donné que si l’entreprise accepte.</p>
        <Erreur texte={erreur} />
        <button className="ann-orange" disabled={enCours}>
          {enCours ? "Envoi…" : "Envoyer la demande"}
        </button>
        <button type="button" className="lien" onClick={fermer}>
          Annuler
        </button>
      </form>
    </Feuille>
  );
}
