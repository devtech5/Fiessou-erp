import { useEffect, useState, type FormEvent } from "react";

import {
  ABIDJAN,
  COMMERCES,
  COMMUNES,
  heureChamp,
  JOURS,
  lirePlage,
  normaliserLigne,
  RUBRIQUE_DU_METIER,
  SECTEURS,
  SERVICES_MAX,
  STATUTS_DEVIS,
  VILLES,
  type DemandeRecue,
  type Entreprise,
  type GesteDevis,
  type Horaires,
  type PageAnnuaire,
  type Service,
} from "@fiessou/noyau";

import { api } from "../../api.ts";
import { Indicateurs, Tete } from "../../ecrans/Page.tsx";
import { date, Erreur, telephoneLisible, useAction, type PropsEcran } from "../../outils.tsx";
import { Champ, Choisir, PasOuvert } from "./commun.tsx";

type Donnees = { page: PageAnnuaire | null; demandes: DemandeRecue[] };

/** La page publique de l'entreprise et les demandes de devis reçues. Tout se lit en ligne : rien n'est gardé sur l'appareil. */
export function Annuaire({ etat, argument }: PropsEcran) {
  const e = etat.entreprise;
  const [donnees, definir] = useState<Donnees | null>(null);
  const { erreur, enCours, lancer } = useAction();
  const lire = () => void lancer(async () => definir(await api.maPage.lire(e!.id)));
  useEffect(() => {
    if (e) lire();
  }, [e?.id]);
  if (!e) return <PasOuvert />;
  if (!donnees)
    return (
      <>
        <Tete titre="Annuaire" sous="Votre page publique et vos demandes de devis" />
        <Erreur texte={erreur} />
        {erreur ? (
          <button className="bouton" onClick={lire}>
            Réessayer
          </button>
        ) : (
          <p className="doux">{enCours ? "Chargement…" : ""}</p>
        )}
      </>
    );
  const { page, demandes } = donnees;
  const patron = e.role === "proprietaire";
  if (argument === "page" && patron)
    return <MaPage entreprise={e} page={page} fini={(p) => definir({ ...donnees, page: p })} />;
  const compter = (...statuts: DemandeRecue["statut"][]) => demandes.filter((d) => statuts.includes(d.statut)).length;
  return (
    <>
      <Tete titre="Annuaire" sous="Votre page publique et vos demandes de devis">
        {page?.publiee && (
          <a className="bouton creux" href={`/annuaire/${e.id}`} target="_blank" rel="noopener">
            Voir ma page
          </a>
        )}
        {patron && (
          <a className="bouton" href="#annuaire-page">
            {page ? "Modifier ma page" : "Créer ma page"}
          </a>
        )}
      </Tete>
      {!page?.publiee && (
        <p className="message">
          {patron
            ? "Votre entreprise n’est pas encore dans l’annuaire. Votre page est gratuite : publiez-la pour recevoir des demandes de devis."
            : "L’entreprise n’est pas encore dans l’annuaire. Le propriétaire doit publier sa page."}
        </p>
      )}
      <Indicateurs
        liste={[
          { nom: "En attente", valeur: compter("attente"), detail: "à répondre", ton: compter("attente") > 0 && "alerte" },
          { nom: "Acceptées", valeur: compter("acceptee"), detail: "en cours", ton: "bien" },
          { nom: "Terminées", valeur: compter("terminee") },
          { nom: "Refusées", valeur: compter("refusee") },
        ]}
      />
      <h2>Demandes de devis</h2>
      {demandes.length === 0 && <p className="doux">Aucune demande pour le moment.</p>}
      <ul className="demandes-devis">
        {demandes.map((d) => (
          <Demande key={d.id} demande={d} entreprise={e} recevoir={(demandes) => definir({ ...donnees, demandes })} />
        ))}
      </ul>
    </>
  );
}

const TONS: Partial<Record<DemandeRecue["statut"], string>> = { attente: "attente", acceptee: "payee", terminee: "payee" };

function Demande({ demande: d, entreprise: e, recevoir }: { demande: DemandeRecue; entreprise: Entreprise; recevoir: (l: DemandeRecue[]) => void }) {
  const [message, ecrire] = useState("");
  const { enCours, erreur, lancer } = useAction();
  const faire = (geste: GesteDevis) => void lancer(async () => recevoir(await api.maPage.repondre(e.id, d.id, geste, message)));
  return (
    <li className="carte pile">
      <div className="entre">
        <h2>{d.client}</h2>
        <span className={`etat ${TONS[d.statut] ?? ""}`}>{STATUTS_DEVIS[d.statut]}</span>
      </div>
      <p className="doux">
        {d.service ?? "Autre besoin"}, le {date(d.creeLe)}
      </p>
      <p className="texte-libre">{d.besoin}</p>
      {d.reponse && <p className="doux texte-libre">Votre réponse : {d.reponse}</p>}
      {d.statut === "attente" && (
        <>
          <label className="champ">
            Message au client (facultatif)
            <textarea rows={2} maxLength={500} value={message} onChange={(x) => ecrire(x.target.value)} placeholder="Je vous rappelle cet après-midi" />
          </label>
          <p className="doux">Accepter vous donne le numéro du client et l’avertit.</p>
          <div className="rang">
            <button className="bouton" disabled={enCours} onClick={() => faire("accepter")}>
              Accepter
            </button>
            <button className="bouton creux" disabled={enCours} onClick={() => faire("refuser")}>
              Refuser
            </button>
          </div>
        </>
      )}
      {d.telephone && (
        <div className="rang">
          <a className="bouton" href={`tel:${d.telephone}`}>
            Appeler le {telephoneLisible(d.telephone)}
          </a>
          <a className="bouton creux" href={`https://wa.me/${d.telephone.slice(1)}`} target="_blank" rel="noopener noreferrer">
            WhatsApp
          </a>
          {d.statut === "acceptee" && (
            <button className="bouton creux" disabled={enCours} onClick={() => faire("terminer")}>
              Marquer terminée
            </button>
          )}
        </div>
      )}
      <Erreur texte={erreur} />
    </li>
  );
}

const RUBRIQUES_GROUPEES = { Entreprises: SECTEURS, "Commerces et services": COMMERCES };
const VIDE: Service = { nom: "", detail: "" };
/** Du lundi au vendredi en journée, le samedi matin : le plus courant, à corriger. */
const COURANTS: Horaires = [...Array<[number, number]>(5).fill([480, 1080]), [480, 780], null];

function lireNumero(f: FormData, nom: string, titre: string) {
  const texte = String(f.get(nom) ?? "").trim();
  if (!texte) return null;
  return (
    normaliserLigne(texte) ??
    (() => {
      throw new Error(`${titre} : donnez un numéro à 10 chiffres.`);
    })()
  );
}

function MaPage({ entreprise: e, page, fini }: { entreprise: Entreprise; page: PageAnnuaire | null; fini: (p: PageAnnuaire) => void }) {
  const [ville, definirVille] = useState<string>(page?.ville ?? ABIDJAN);
  const [services, definirServices] = useState<Service[]>(page?.services.length ? page.services : [VIDE]);
  const [horaires, definirHoraires] = useState<Horaires | null>(page ? page.horaires : COURANTS);
  const [position, definirPosition] = useState(page?.position ?? null);
  const [enregistree, noter] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const gps = useAction();
  const changerService = (i: number, change: Partial<Service>) => definirServices(services.map((s, j) => (j === i ? { ...s, ...change } : s)));

  const enregistrer = (x: FormEvent<HTMLFormElement>) => {
    x.preventDefault();
    const f = new FormData(x.currentTarget);
    const texte = (nom: string) => String(f.get(nom) ?? "").trim();
    noter(false);
    void lancer(async () => {
      const heures =
        horaires &&
        JOURS.map((jour, i): [number, number] | null => {
          if (!horaires[i]) return null;
          const plage = lirePlage(texte(`de-${i}`), texte(`a-${i}`));
          if (!plage) throw new Error(`${jour} : donnez l’heure d’ouverture et de fermeture.`);
          return [...plage];
        });
      const p = await api.maPage.enregistrer(e.id, {
        publiee: f.get("publiee") === "on",
        rubrique: texte("rubrique") as PageAnnuaire["rubrique"],
        ville: ville as PageAnnuaire["ville"],
        commune: ville === ABIDJAN ? (texte("commune") as PageAnnuaire["commune"]) : null,
        presentation: texte("presentation"),
        services: services.filter((s) => s.nom.trim()),
        telephone: lireNumero(f, "telephone", "Téléphone"),
        whatsapp: lireNumero(f, "whatsapp", "WhatsApp"),
        email: texte("email") || null,
        site: texte("site") || null,
        adresse: texte("adresse") || null,
        repere: texte("repere") || null,
        position,
        horaires: heures,
      });
      fini(p);
      noter(true);
    });
  };
  const situer = () =>
    void gps.lancer(async () => {
      if (!navigator.geolocation) throw new Error("Cet appareil ne donne pas sa position.");
      const { coords } = await new Promise<GeolocationPosition>((bien, mal) =>
        navigator.geolocation.getCurrentPosition(
          bien,
          (er) =>
            mal(
              new Error(
                er.code === er.PERMISSION_DENIED
                  ? "Autorisez la position dans les réglages du navigateur, puis réessayez."
                  : "Position introuvable. Approchez-vous d’une fenêtre et réessayez.",
              ),
            ),
          { enableHighAccuracy: true, timeout: 20_000 },
        ),
      );
      definirPosition({ latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)) });
    });

  return (
    <>
      <Tete titre="Ma page dans l’annuaire" sous="Le nom, le logo, le slogan et la couleur viennent des paramètres de l’entreprise.">
        <a className="bouton creux" href="#annuaire">
          Retour
        </a>
      </Tete>
      <form className="pile ma-page" onSubmit={enregistrer}>
        <section className="carte pile">
          <h2>L’activité</h2>
          <label className="champ">
            Secteur
            <select name="rubrique" defaultValue={page?.rubrique ?? RUBRIQUE_DU_METIER[e.metier]}>
              {Object.entries(RUBRIQUES_GROUPEES).map(([groupe, options]) => (
                <optgroup key={groupe} label={groupe}>
                  {Object.entries(options).map(([cle, nom]) => (
                    <option key={cle} value={cle}>
                      {nom}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="champ">
            Présentation
            <textarea name="presentation" rows={3} maxLength={600} defaultValue={page?.presentation} placeholder="Ce que fait votre entreprise, en deux ou trois phrases" />
          </label>
        </section>
        <section className="carte pile">
          <h2>Services et produits</h2>
          {services.map((s, i) => (
            <div key={i} className="ligne-service">
              <Champ titre="Nom" maxLength={80} value={s.nom} onChange={(x) => changerService(i, { nom: x.target.value })} />
              <Champ titre="Précision (facultatif)" maxLength={160} value={s.detail} onChange={(x) => changerService(i, { detail: x.target.value })} />
              <button type="button" className="lien" aria-label={`Retirer ${s.nom || "cette ligne"}`} onClick={() => definirServices(services.filter((_, j) => j !== i))}>
                Retirer
              </button>
            </div>
          ))}
          {services.length < SERVICES_MAX && (
            <button type="button" className="bouton creux" onClick={() => definirServices([...services, VIDE])}>
              Ajouter un service
            </button>
          )}
        </section>
        <section className="carte pile">
          <h2>Les coordonnées</h2>
          <p className="doux">Elles s’affichent aux personnes qui ont un compte Fiessou.</p>
          <div className="deux-colonnes">
            <Champ titre="Téléphone, mobile ou fixe" name="telephone" type="tel" defaultValue={page?.telephone ? telephoneLisible(page.telephone) : ""} />
            <Champ titre="WhatsApp (facultatif)" name="whatsapp" type="tel" defaultValue={page?.whatsapp ? telephoneLisible(page.whatsapp) : ""} />
            <Champ titre="E-mail (facultatif)" name="email" type="email" maxLength={160} defaultValue={page?.email ?? ""} />
            <Champ titre="Site internet (facultatif)" name="site" inputMode="url" maxLength={200} defaultValue={page?.site ?? ""} placeholder="www.exemple.ci" />
          </div>
        </section>
        <section className="carte pile">
          <h2>L’adresse</h2>
          <div className="deux-colonnes">
            <Choisir titre="Ville" nom="ville" options={Object.fromEntries(Object.keys(VILLES).map((v) => [v, v]))} defaut={ville} changer={definirVille} />
            {ville === ABIDJAN && (
              <Choisir titre="Commune" nom="commune" options={Object.fromEntries(COMMUNES.map((c) => [c, c]))} defaut={page?.commune ?? "Cocody"} />
            )}
            <Champ titre="Adresse (facultatif)" name="adresse" maxLength={160} defaultValue={page?.adresse ?? ""} placeholder="Quartier, rue, immeuble" />
            <Champ titre="Repère (facultatif)" name="repere" maxLength={160} defaultValue={page?.repere ?? ""} placeholder="Derrière la pharmacie" />
          </div>
          <div className="rang">
            <button type="button" className="bouton creux" disabled={gps.enCours} onClick={situer}>
              {gps.enCours ? "Recherche de la position…" : position ? "Reprendre la position" : "Prendre la position exacte"}
            </button>
            {position && (
              <button type="button" className="lien" onClick={() => definirPosition(null)}>
                Retirer la position
              </button>
            )}
          </div>
          <p className="doux">
            {position
              ? `Position enregistrée : ${position.latitude.toLocaleString("fr-FR", { maximumFractionDigits: 5 })} et ${position.longitude.toLocaleString("fr-FR", { maximumFractionDigits: 5 })}`
              : "Faites-le sur place, avec votre téléphone : les clients auront l’itinéraire."}
          </p>
          <Erreur texte={gps.erreur} />
        </section>
        <section className="carte pile">
          <h2>Les horaires</h2>
          <label className="option">
            <input type="checkbox" checked={horaires !== null} onChange={(x) => definirHoraires(x.target.checked ? COURANTS : null)} />
            Afficher les horaires
          </label>
          {horaires && (
            <>
              <ul className="horaires">
                {JOURS.map((jour, i) => (
                  <li key={jour}>
                    <label className="option">
                      <input
                        type="checkbox"
                        checked={horaires[i] !== null}
                        onChange={(x) => definirHoraires(horaires.map((p, j) => (j === i ? (x.target.checked ? [480, 1080] : null) : p)))}
                      />
                      {jour}
                    </label>
                    {horaires[i] ? (
                      <div className="rang">
                        <input type="time" name={`de-${i}`} aria-label={`${jour}, ouverture`} defaultValue={heureChamp(horaires[i][0])} required />
                        à
                        <input type="time" name={`a-${i}`} aria-label={`${jour}, fermeture`} defaultValue={heureChamp(horaires[i][1])} required />
                      </div>
                    ) : (
                      <span className="doux">Fermé</span>
                    )}
                  </li>
                ))}
              </ul>
              <p className="doux">Une fermeture à 02:00 se comprend le lendemain. Deux heures égales : ouvert jour et nuit.</p>
            </>
          )}
        </section>
        <section className="carte pile">
          <label className="option">
            <input type="checkbox" name="publiee" defaultChecked={page?.publiee ?? true} />
            Publier ma page dans l’annuaire
          </label>
          <Erreur texte={erreur} />
          <div role="status">
            {enregistree && (
              <p className="message bien">{page?.publiee ? "Page enregistrée et visible dans l’annuaire." : "Page enregistrée. Elle n’est pas visible dans l’annuaire."}</p>
            )}
          </div>
          <div className="rang">
            <button className="bouton" disabled={enCours}>
              {enCours ? "Enregistrement…" : "Enregistrer"}
            </button>
            {enregistree && page?.publiee && (
              <a className="bouton creux" href={`/annuaire/${e.id}`} target="_blank" rel="noopener">
                Voir ma page
              </a>
            )}
          </div>
        </section>
      </form>
    </>
  );
}
