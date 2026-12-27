import { formaterF, modulesPour, type Bureau, type Etat } from "@fiessou/noyau";

import type { PropsEcran } from "../../outils.tsx";
import { departNote } from "./Caisse.tsx";
import { enCours, peutDecider, peutPayer, pluriel, somme } from "./commun.tsx";
import { ListeDemandes } from "./Demandes.tsx";
import { Arrivee, MonAvance, SurPlace, VisiteurAttend } from "./Visiteurs.tsx";

const Bonjour = ({ etat, vue }: PropsEcran) => {
  const { moi } = etat.entreprise!;
  return (
    <div className="serre">
      <h1>Bonjour {(moi?.nom ?? vue.compte!.nom).split(" ")[0]}</h1>
      {moi && <p className="doux">{[moi.poste, moi.service].filter(Boolean).join(", ")}</p>}
    </div>
  );
};

const PasOuvert = () => (
  <p>Rien n’est ouvert pour vous dans cette activité en ce moment. Demandez à votre patron de vérifier votre accès.</p>
);

function Argent({ bureau }: { bureau: Bureau }) {
  return (
    <section className="caisse">
      <span>Argent disponible</span>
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
          <a href="#caisse">Voir la caisse et la banque</a>
        </>
      ) : (
        <a href="#caisse">Dites combien vous avez aujourd’hui pour commencer</a>
      )}
    </section>
  );
}

/** Les autres services, en plus petit : l'essentiel est au-dessus. */
const Modules = ({ etat, sauf }: { etat: Etat; sauf: string[] }) => (
  <nav className="gros" aria-label="Modules">
    {modulesPour(etat.entreprise!)
      .filter((m) => !sauf.includes(m.cle))
      .map((m) => (
        <a key={m.cle} href={`#${m.cle}`} className="module">
          <strong>{m.nom}</strong>
        </a>
      ))}
  </nav>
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
          <span className="doux">à valider</span>
        </a>
        <a href="#demandes">
          <b>{formaterF(somme(aPayer))}</b>
          <span className="doux">validé, à payer</span>
        </a>
        <a href="#comptes">
          <b>{formaterF(bureau.depenseMois)}</b>
          <span className="doux">dépensé ce mois-ci</span>
        </a>
        {grande ? (
          <a href="#visiteurs">
            <b>{presents}</b>
            <span className="doux">{presents > 1 ? "visiteurs" : "visiteur"} sur place</span>
          </a>
        ) : (
          <a href="#avances">
            <b>{formaterF(avances)}</b>
            <span className="doux">d’avances en cours</span>
          </a>
        )}
      </nav>
      <section className="pile">
        <h2>À valider</h2>
        <ListeDemandes demandes={aValider} entreprise={e} bureau={bureau} vide="Rien n’attend votre décision." />
      </section>
      {services.length > 0 && (
        <section className="pile">
          <h2>Demandes payées ce mois-ci, par service</h2>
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
        <h2>Les services</h2>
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
        <h2>À payer{aPayer.length > 0 && ` : ${formaterF(somme(aPayer))}`}</h2>
        <ListeDemandes
          demandes={aPayer}
          entreprise={e}
          bureau={bureau}
          vide="Rien à payer. Une demande arrive ici dès que la direction la valide."
        />
        {attend > 0 && <p className="doux">{pluriel(attend, "demande")} chez la direction.</p>}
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
        Demander de l’argent
      </a>
      <MonAvance bureau={bureau} entreprise={e} />
      <section className="pile">
        <h2>Mes demandes</h2>
        <ListeDemandes
          demandes={[...miennes.filter(enCours), ...miennes.filter((d) => !enCours(d))].slice(0, 20)}
          entreprise={e}
          bureau={bureau}
          vide="Vos demandes et leur réponse s’afficheront ici."
        />
      </section>
      <a href="#parametres">Paramètres et déconnexion</a>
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
export function resumesEntreprise(b: Bureau): Record<string, string> {
  const ouvertes = b.demandes.filter(enCours).length;
  const presents = b.visites.filter((v) => v.depart === null).length;
  return {
    demandes: ouvertes > 0 ? `${ouvertes} en cours` : "Rien en attente",
    caisse: departNote(b) ? formaterF(somme(b.soldes)) : "Où est l’argent",
    avances: b.avances.length > 0 ? pluriel(b.avances.length, "personne") : "Aucune en cours",
    visiteurs: `${presents} sur place`,
  };
}
