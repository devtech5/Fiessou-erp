import { alerteDe, formaterF, modulesPour, registreDe, statutDe, type Bureau, type Etat } from "@fiessou/noyau";

import { ListeModules } from "../../ecrans/Modules.tsx";
import type { PropsEcran } from "../../outils.tsx";
import { resumesNegoce } from "../negoce/resumes.ts";
import { departNote } from "./Caisse.tsx";
import { aujourdhui, enCours, peutDecider, peutPayer, pluriel, somme } from "./commun.tsx";
import { ListeDemandes } from "./Demandes.tsx";
import { MonTravail } from "./Planning.tsx";
import { MODULES_REGISTRES } from "./Registre.tsx";
import { Arrivee, MonAvance, SurPlace, VisiteurAttend } from "./Visiteurs.tsx";

const nonLus = (etat: Etat) => etat.conversations.reduce((s, c) => s + c.nonLus.length, 0);

export const Bonjour = ({ etat, vue }: PropsEcran) => {
  const { moi } = etat.entreprise!;
  return (
    <div className="serre">
      <h1>Bonjour {(moi?.nom ?? vue.compte!.nom).split(" ")[0]}</h1>
      {moi && <p className="doux">{[moi.poste, moi.service].filter(Boolean).join(", ")}</p>}
      {nonLus(etat) > 0 && (
        <p className="message">
          {nonLus(etat) === 1 ? "Un collègue vous a écrit." : `${nonLus(etat)} messages à lire.`}{" "}
          <a href="#messagerie">Ouvrir la messagerie</a>
        </p>
      )}
    </div>
  );
};

const PasOuvert = () => (
  <p>Rien n’est ouvert pour vous dans cette entreprise en ce moment. Demandez à votre responsable de vérifier votre accès.</p>
);

function Argent({ bureau }: { bureau: Bureau }) {
  return (
    <section className="caisse">
      <span>Trésorerie disponible</span>
      {departNote(bureau) ? (
        <>
          <b>{formaterF(somme(bureau.soldes))}</b>
          <ul>
            {bureau.soldes
              .filter((s) => s.montant !== 0)
              .map((s) => (
                <li key={s.moyen}>
                  {s.nom} <b>{formaterF(s.montant)}</b>
                </li>
              ))}
          </ul>
          <a href="#caisse">Voir la trésorerie</a>
        </>
      ) : (
        <a href="#caisse">Saisir les soldes de départ</a>
      )}
    </section>
  );
}

/** Les autres modules, rangés par groupe quand ils sont nombreux. */
const Modules = ({ etat, sauf }: { etat: Etat; sauf: string[] }) => (
  <ListeModules modules={modulesPour(etat.entreprise!).filter((m) => !sauf.includes(m.cle))} resume={resumesEntreprise(etat)} />
);

/** Le directeur voit d'abord ce qui attend sa décision, puis où est l'argent. */
export function AccueilDirection({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const aValider = bureau.demandes.filter((d) => peutDecider(e, d));
  const aPayer = bureau.demandes.filter((d) => peutPayer(e, d));
  const presents = bureau.visites.filter((v) => v.depart === null).length;
  const avances = bureau.avances.reduce((s, a) => s + a.reste, 0);
  const grande = modulesPour(e).some((m) => m.cle === "visiteurs");
  const services = bureau.parService.some((s) => s.nom !== "Sans service") ? bureau.parService : [];
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      {e.equipe.length === 0 && e.role === "proprietaire" && (
        <p className="message">
          Commencez par ajouter votre personnel et ouvrir ses accès. <a href="#personnel">Ajouter une personne</a>
        </p>
      )}
      <Argent bureau={bureau} />
      <nav className="nombres" aria-label="En bref">
        <a href="#demandes" className={aValider.length > 0 ? "attend" : ""}>
          <b>{aValider.length}</b>
          <span className="doux">bons à approuver</span>
        </a>
        <a href="#demandes">
          <b>{formaterF(somme(aPayer))}</b>
          <span className="doux">à décaisser</span>
        </a>
        <a href="#comptes">
          <b>{formaterF(bureau.depenseMois)}</b>
          <span className="doux">dépenses du mois</span>
        </a>
        {grande ? (
          <a href="#visiteurs">
            <b>{presents}</b>
            <span className="doux">{presents > 1 ? "visiteurs" : "visiteur"} sur place</span>
          </a>
        ) : (
          <a href="#avances">
            <b>{formaterF(avances)}</b>
            <span className="doux">avances en cours</span>
          </a>
        )}
      </nav>
      <section className="pile">
        <h2>Bons à approuver</h2>
        <ListeDemandes demandes={aValider} entreprise={e} bureau={bureau} vide="Aucun bon à approuver." />
      </section>
      {services.length > 0 && (
        <section className="pile">
          <h2>Dépenses du mois par service</h2>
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
      {/* Sur grand écran, le menu de gauche les montre déjà. */}
      <section className="pile petit-ecran">
        <h2>Modules</h2>
        <Modules etat={etat} sauf={[]} />
      </section>
    </>
  );
}

export function AccueilComptable({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const aPayer = bureau.demandes.filter((d) => d.statut === "validee");
  const attend = bureau.demandes.filter((d) => d.statut === "attente").length;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      <Argent bureau={bureau} />
      <section className="pile">
        <h2>À décaisser{aPayer.length > 0 && ` : ${formaterF(somme(aPayer))}`}</h2>
        <ListeDemandes
          demandes={aPayer}
          entreprise={e}
          bureau={bureau}
          vide="Aucun bon à décaisser. Un bon arrive ici dès son approbation."
        />
        {attend > 0 && <p className="doux">{pluriel(attend, "bon")} en attente d’approbation.</p>}
      </section>
      <Modules etat={etat} sauf={["caisse"]} />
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
      <a className="bouton large" href="#demandes-nouvelle">
        Demander un bon de caisse
      </a>
      <MonTravail etat={etat} />
      <MonAvance bureau={bureau} entreprise={e} />
      <section className="pile">
        <h2>Mes bons de caisse</h2>
        <ListeDemandes
          demandes={[...miennes.filter(enCours), ...miennes.filter((d) => !enCours(d))].slice(0, 20)}
          entreprise={e}
          bureau={bureau}
          vide="Vos bons de caisse s’afficheront ici."
        />
      </section>
      <section className="pile petit-ecran">
        <h2>Modules</h2>
        <Modules etat={etat} sauf={["demandes"]} />
      </section>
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
      <Modules etat={etat} sauf={[]} />
    </>
  );
}

/** Les chiffres montrés sur l'accueil commun, sous le nom de chaque module. */
export function resumesEntreprise(etat: Etat): Record<string, string> {
  const b = etat.bureau;
  if (!b) return { ...resumesRegistres(etat), ...resumesNegoce(etat) };
  const ouvertes = b.demandes.filter(enCours).length;
  const presents = b.visites.filter((v) => v.depart === null).length;
  return {
    ...resumesRegistres(etat),
    ...resumesNegoce(etat),
    ...(nonLus(etat) > 0 ? { messagerie: `${nonLus(etat)} à lire` } : {}),
    demandes: ouvertes > 0 ? `${ouvertes} en cours` : "Aucun en cours",
    caisse: departNote(b) ? formaterF(somme(b.soldes)) : "Caisses et banques",
    avances: b.avances.length > 0 ? pluriel(b.avances.length, "personne") : "Aucune en cours",
    visiteurs: `${presents} sur place`,
  };
}

/** Pour chaque module tenu en registres : ce qui presse, sinon ce qui est en cours. */
function resumesRegistres({ fiches }: Etat): Record<string, string> {
  const resumes: Record<string, string> = {};
  for (const module of MODULES_REGISTRES) {
    const siennes = fiches.filter((f) => registreDe(f.registre)!.module === module && !statutDe(f)?.clos);
    const pressees = siennes.filter((f) => alerteDe(f, aujourdhui()) !== null).length;
    if (pressees > 0) resumes[module] = `${pluriel(pressees, "échéance")} à surveiller`;
    else if (siennes.length > 0)
      resumes[module] = registreDe(siennes[0]!.registre)!.encaissement ? `${siennes.length} en cours` : pluriel(siennes.length, "fiche");
  }
  return resumes;
}
