import { formaterF, modulesPour, registreDe, statutDe, type Bureau, type Etat } from "@fiessou/noyau";

import { ASuivre, Habitudes, nombreux, Raccourcis, Recherche } from "../../ecrans/Essentiel.tsx";
import { useAppareil } from "../../ecrans/Menu.tsx";
import { ListeModules } from "../../ecrans/Modules.tsx";
import { TitreCarte } from "../../ecrans/Page.tsx";
import { Icone } from "../../icones.tsx";
import type { PropsEcran } from "../../outils.tsx";
import { resumesNegoce } from "../negoce/resumes.ts";
import { alertes, nonLus } from "./alertes.ts";
import { departNote } from "./Caisse.tsx";
import { enCours, peutDecider, peutPayer, pluriel, somme } from "./commun.tsx";
import { ListeDemandes } from "./Demandes.tsx";
import { MonTravail } from "./Planning.tsx";
import { MODULES_REGISTRES } from "./Registre.tsx";
import { Arrivee, MonAvance, SurPlace, VisiteurAttend } from "./Visiteurs.tsx";

export function Bonjour({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const telephone = useAppareil() === "telephone";
  const jour = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const lire = nonLus(etat);
  return (
    <>
      <div>
        <h1>Bonjour {(e.moi?.nom ?? vue.compte!.nom).split(" ")[0]}</h1>
        <p className="doux">
          {jour[0]!.toUpperCase() + jour.slice(1)}
          {[e.moi?.poste, e.moi?.service].filter(Boolean).map((x) => `, ${x}`)}
        </p>
      </div>
      {/* Ailleurs que sur téléphone, la recherche et les messages sont déjà en haut de l'écran. */}
      {telephone && nombreux(e) && <Recherche etat={etat} />}
      {lire > 0 && telephone && (
        <p className="message">
          {lire === 1 ? "Un collègue vous a écrit." : `${lire} messages à lire.`} <a href="#messagerie">Ouvrir la messagerie</a>
        </p>
      )}
    </>
  );
}

const PasOuvert = () => (
  <p>Rien n’est ouvert pour vous dans cette entreprise en ce moment. Demandez à votre responsable de vérifier votre accès.</p>
);

function Argent({ etat, bureau }: { etat: Etat; bureau: Bureau }) {
  const siens = modulesPour(etat.entreprise!);
  const raccourcis = [
    { nom: "Facture", adresse: "factures-nouvelle", dessin: "facture" as const, module: "factures" },
    { nom: "Bon de caisse", adresse: "demandes-nouvelle", dessin: "billet" as const, module: "demandes" },
    { nom: "Vente", adresse: "vendre", dessin: "panier" as const, module: "vendre" },
    { nom: "Trésorerie", adresse: "caisse", dessin: "banque" as const, module: "caisse" },
    { nom: "Rapports", adresse: "rapports", dessin: "courbe" as const, module: "rapports" },
    { nom: "Comptabilité", adresse: "comptes", dessin: "courbe" as const, module: "comptes" },
  ];
  return (
    <section className="caisse">
      <span>
        <Icone nom="banque" />
        Trésorerie disponible
      </span>
      {departNote(bureau) ? (
        <>
          <b>{formaterF(somme(bureau.soldes))}</b>
          <p className="doux">
            {bureau.soldes
              .filter((s) => s.montant !== 0)
              .map((s, i) => (
                <span key={s.moyen}>
                  {i > 0 && " · "}
                  {s.nom} <strong>{formaterF(s.montant)}</strong>
                </span>
              ))}
          </p>
        </>
      ) : (
        <a href="#caisse">Saisir les soldes de départ</a>
      )}
      <Raccourcis nom="Accès rapide" liste={raccourcis.filter((r) => siens.some((m) => m.cle === r.module)).slice(0, 4)} />
    </section>
  );
}

/** Le bonjour annonce déjà les messages : « À suivre » ne les répète pas. */
export const Modules = ({ etat, vue, sauf = [] }: PropsEcran & { sauf?: string[] }) => (
  <ListeModules
    etat={etat}
    compteId={vue.compte!.id}
    modules={modulesPour(etat.entreprise!).filter((m) => !sauf.includes(m.cle) && !(m.cle === "messagerie" && nombreux(etat.entreprise!)))}
    resume={resumesEntreprise(etat)}
  />
);

/** Le directeur voit où est l'argent, ce qui attend sa décision et ce qui presse. */
export function AccueilDirection({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  const telephone = useAppareil() === "telephone";
  if (!bureau || !e) return <PasOuvert />;
  const aValider = bureau.demandes.filter((d) => peutDecider(e, d));
  const aPayer = bureau.demandes.filter((d) => peutPayer(e, d));
  const presents = bureau.visites.filter((v) => v.depart === null).length;
  const avances = bureau.avances.reduce((s, a) => s + a.reste, 0);
  const visiteurs = modulesPour(e).some((m) => m.cle === "visiteurs");
  const services = bureau.parService.some((s) => s.nom !== "Sans service") ? bureau.parService : [];
  const grand = nombreux(e);
  const suivre = grand ? <ASuivre etat={etat} sauf={["demandes"]} /> : <Modules etat={etat} vue={vue} />;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      {e.equipe.length === 0 && e.role === "proprietaire" && (
        <p className="message">
          Commencez par ajouter votre personnel et ouvrir ses accès. <a href="#personnel">Ajouter une personne</a>
        </p>
      )}
      <div className="colonnes">
        <div className="colonne">
          <Argent etat={etat} bureau={bureau} />
          {!telephone && suivre}
        </div>
        <section className="carte pile">
          <TitreCarte dessin="billet" titre="Bons à approuver">
            {aValider.length > 0 && <span className="etat attente">{aValider.length}</span>}
          </TitreCarte>
          <ListeDemandes demandes={aValider.slice(0, 4)} entreprise={e} bureau={bureau} vide="Aucun bon à approuver." />
          {aValider.length > 4 && (
            <a className="bouton creux" href="#demandes">
              Voir les {aValider.length} bons
            </a>
          )}
        </section>
        <div className="colonne">
          <section className="carte duo">
            <a href="#comptes">
              <span className="doux">Dépenses du mois</span>
              <b>{formaterF(bureau.depenseMois)}</b>
            </a>
            <a href="#demandes">
              <span className="doux">À décaisser</span>
              <b>{formaterF(somme(aPayer))}</b>
            </a>
          </section>
          <section className="carte duo">
            {visiteurs && (
              <a href="#visiteurs">
                <span className="doux">{presents > 1 ? "Visiteurs" : "Visiteur"} sur place</span>
                <b>{presents}</b>
              </a>
            )}
            <a href="#avances">
              <span className="doux">Avances en cours</span>
              <b>{formaterF(avances)}</b>
            </a>
          </section>
          {services.length > 0 && (
            <section className="carte pile">
              <TitreCarte dessin="courbe" titre="Dépenses par service" />
              <div>
                {services.map((s) => (
                  <div key={s.nom} className="service">
                    <div>
                      {s.nom} <b>{formaterF(s.montant)}</b>
                    </div>
                    <i style={{ width: `${Math.round((100 * s.montant) / services[0]!.montant)}%` }} />
                  </div>
                ))}
              </div>
            </section>
          )}
          {grand && <Habitudes etat={etat} compteId={vue.compte!.id} />}
          {telephone && suivre}
        </div>
      </div>
    </>
  );
}

export function AccueilComptable({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const aPayer = bureau.demandes.filter((d) => d.statut === "validee");
  const attend = bureau.demandes.filter((d) => d.statut === "attente").length;
  const grand = nombreux(e);
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      <div className="colonnes">
        <div className="colonne">
          <Argent etat={etat} bureau={bureau} />
          {grand && <Habitudes etat={etat} compteId={vue.compte!.id} />}
        </div>
        <section className="carte pile">
          <TitreCarte dessin="billet" titre="À décaisser">
            {aPayer.length > 0 && <strong>{formaterF(somme(aPayer))}</strong>}
          </TitreCarte>
          <ListeDemandes
            demandes={aPayer}
            entreprise={e}
            bureau={bureau}
            vide="Aucun bon à décaisser. Un bon arrive ici dès son approbation."
          />
          {attend > 0 && <p className="doux">{pluriel(attend, "bon")} en attente d’approbation.</p>}
        </section>
        {grand ? <ASuivre etat={etat} sauf={["demandes"]} /> : <Modules etat={etat} vue={vue} sauf={["caisse"]} />}
      </div>
    </>
  );
}

export function AccueilEmploye({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const miennes = bureau.demandes;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      <div className="colonnes">
        <div className="colonne">
          <MonTravail etat={etat} />
          <MonAvance bureau={bureau} entreprise={e} />
          <Modules etat={etat} vue={vue} sauf={["demandes"]} />
        </div>
        <section className="carte pile">
          <TitreCarte dessin="billet" titre="Mes bons de caisse" />
          <a className="bouton" href="#demandes-nouvelle">
            Demander un bon de caisse
          </a>
          <ListeDemandes
            demandes={[...miennes.filter(enCours), ...miennes.filter((d) => !enCours(d))].slice(0, 20)}
            entreprise={e}
            bureau={bureau}
            vide="Vos bons de caisse s’afficheront ici."
          />
        </section>
      </div>
    </>
  );
}

export function AccueilGardien({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <SurPlace visites={bureau.visites} />
      <Arrivee entreprise={e} />
      <Modules etat={etat} vue={vue} />
    </>
  );
}

/** Les chiffres montrés sur l'accueil commun, sous le nom de chaque module. */
export function resumesEntreprise(etat: Etat): Record<string, string> {
  const b = etat.bureau;
  const communs = { ...resumesRegistres(etat), ...resumesNegoce(etat), ...alertes(etat) };
  if (!b) return communs;
  const ouvertes = b.demandes.filter(enCours).length;
  const presents = b.visites.filter((v) => v.depart === null).length;
  return {
    ...communs,
    demandes: ouvertes > 0 ? `${ouvertes} en cours` : "Aucun en cours",
    caisse: departNote(b) ? formaterF(somme(b.soldes)) : "Caisses et banques",
    avances: b.avances.length > 0 ? pluriel(b.avances.length, "personne") : "Aucune en cours",
    visiteurs: `${presents} sur place`,
  };
}

/** Pour chaque module tenu en registres : ce qui est en cours. */
function resumesRegistres({ fiches }: Etat): Record<string, string> {
  const resumes: Record<string, string> = {};
  for (const module of MODULES_REGISTRES) {
    const siennes = fiches.filter((f) => registreDe(f.registre)!.module === module && !statutDe(f)?.clos);
    if (siennes.length > 0)
      resumes[module] = registreDe(siennes[0]!.registre)!.encaissement ? `${siennes.length} en cours` : pluriel(siennes.length, "fiche");
  }
  return resumes;
}
