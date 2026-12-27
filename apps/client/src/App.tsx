import { useEffect, useState } from "react";

import { modulesPour, peutEntrer, type Enseigne, type Entreprise, type Groupe } from "@fiessou/noyau";

import { DEMO } from "./demo.ts";
import { Acces } from "./ecrans/Acces.tsx";
import { Activites } from "./ecrans/Activites.tsx";
import { Articles } from "./ecrans/Articles.tsx";
import { Administration } from "./ecrans/Administration.tsx";
import { Clients } from "./ecrans/Clients.tsx";
import { Comptes } from "./ecrans/Comptes.tsx";
import { ChangerDePersonnage, Demo } from "./ecrans/Demo.tsx";
import { Embleme, MaMarque } from "./ecrans/Enseigne.tsx";
import { MenuComplet, MenuEtroit, Tiroir, useAppareil } from "./ecrans/Menu.tsx";
import { Definition } from "./ecrans/Modules.tsx";
import { Depense, Jour } from "./ecrans/Jour.tsx";
import { Activite, MonCompte, Parametres, Synchro } from "./ecrans/Parametres.tsx";
import { Installer, InvitationInstaller } from "./ecrans/Installer.tsx";
import { BandeauLicence, Licence } from "./ecrans/Licence.tsx";
import { Personnel } from "./ecrans/Personnel.tsx";
import { Proteger, Rappel, SecuriteDuCompte } from "./ecrans/Protection.tsx";
import { BoutonsTicket } from "./ecrans/Ticket.tsx";
import { Vendre } from "./ecrans/Vendre.tsx";
import { NouveauCode, Verrou } from "./ecrans/Verrou.tsx";
import { noterOuverture } from "./habitudes.ts";
import { DESSINS, Icone } from "./icones.tsx";
import { actualiserCompte, continuerEntree, useVue, type Vue } from "./magasin.ts";
import { useEnseigne } from "./marque.ts";
import { BUREAU, GESTION, PATRON, TOUS, VENTE, type Ecrans } from "./metiers/ecran.ts";
import { accueilPour, ECRANS_ENTREPRISE } from "./metiers/entreprise/index.ts";
import { ECRANS_MOBILE } from "./metiers/mobile/index.ts";
import { ECRANS_NEGOCE } from "./metiers/negoce/index.ts";
import { ECRANS_RESTAURANT } from "./metiers/restaurant/index.ts";
import { ECRANS_TRANSPORT } from "./metiers/transport/index.ts";
import { codePropose, noterCodePropose } from "./verrou.ts";

/** Chaque écran dit qui peut l'ouvrir. Le serveur vérifie de nouveau ce que chacun note. */
const ECRANS: Ecrans = {
  vendre: { ecran: Vendre, roles: VENTE },
  depense: { ecran: Depense, roles: BUREAU },
  clients: { ecran: Clients, roles: VENTE },
  articles: { ecran: Articles, roles: GESTION },
  comptes: { ecran: Comptes, roles: BUREAU },
  personnel: { ecran: Personnel, roles: PATRON },
  parametres: { ecran: Parametres, roles: TOUS },
  activite: { ecran: Activite, roles: PATRON, module: "parametres" },
  marque: { ecran: MaMarque, roles: PATRON, module: "parametres" },
  synchro: { ecran: Synchro, roles: TOUS, module: "parametres" },
  compte: { ecran: MonCompte, roles: TOUS, module: "parametres" },
  securite: { ecran: SecuriteDuCompte, roles: TOUS, module: "parametres" },
  installer: { ecran: Installer, roles: TOUS, module: "parametres" },
  licence: { ecran: Licence, roles: PATRON, module: "parametres" },
  // Les écrans de chaque métier.
  ...ECRANS_ENTREPRISE,
  ...ECRANS_RESTAURANT,
  ...ECRANS_MOBILE,
  ...ECRANS_TRANSPORT,
  // Après l'entreprise : le module Commercial y gagne le calcul du mois.
  ...ECRANS_NEGOCE,
};

const REPORTE = "fiessou-protection-reportee";

function useEcran() {
  const lire = () => location.hash.slice(1);
  const [ecran, definir] = useState(lire);
  useEffect(() => {
    const suivre = () => {
      definir(lire());
      scrollTo(0, 0);
    };
    addEventListener("hashchange", suivre);
    return () => removeEventListener("hashchange", suivre);
  }, []);
  return ecran;
}

/** Le module auquel appartient l'écran ouvert, s'il est dans le menu de cette personne. */
function moduleDe(ecran: string, entreprise?: Entreprise | null) {
  const cle = ecran.split("-", 1)[0]!;
  const module = ECRANS[cle]?.module ?? cle;
  return entreprise && modulesPour(entreprise).some((m) => m.cle === module) ? module : null;
}

export function App() {
  const vue = useVue();
  const ecran = useEcran();
  const [, redessiner] = useState(0);
  const { compte, etat } = vue;

  // Une même visite, même longue, compte une fois.
  const [entrepriseId, compteId, ouvert] = [etat?.entreprise?.id, compte?.id, moduleDe(ecran, etat?.entreprise)];
  useEffect(() => {
    if (entrepriseId && compteId && ouvert && !vue.verrouille) noterOuverture(entrepriseId, compteId, ouvert);
  }, [entrepriseId, compteId, ouvert, vue.verrouille]);

  const entre = vue.phase === "pret" && !!compte && peutEntrer(compte);
  // La liste des activités est chez Fiessou ; tout le reste est chez l'entreprise.
  const chezFiessou = entre && !vue.verrouille && (!vue.courante || ecran === "activites");
  const enseigne = useEnseigne(entre ? (etat?.entreprise ?? null) : null, chezFiessou);

  if (vue.phase !== "pret") return <Attente phase={vue.phase} nom={enseigne?.nom} />;
  if (DEMO && !compte) return <Demo />;
  if (vue.securite || !compte || !peutEntrer(compte)) return <Acces compte={compte} securite={vue.securite} />;
  if (vue.verrouille) return <Verrou enseigne={enseigne} />;
  if (vue.tropLoin)
    return (
      <Cadre vue={vue} titre={compte.nom} enseigne={enseigne}>
        <h1>Connectez cet appareil à Internet</h1>
        <p>
          Il n’a pas joint Fiessou depuis plus de 15 jours, ou son horloge a changé. Vérifiez la date et l’heure, puis retrouvez Internet.
          Votre travail est gardé ici.
        </p>
        <button className="bouton large" onClick={() => void actualiserCompte().catch(() => undefined)}>
          Réessayer
        </button>
      </Cadre>
    );
  // Proposé dès l'inscription, puis rappelé sur chaque écran.
  const orange = !DEMO && compte.niveau === "orange" && compte.email !== null;
  if (orange && !vue.sessionFinie && compte.entreprises.length === 0 && !sessionStorage.getItem(REPORTE)) {
    const fermer = async () => {
      sessionStorage.setItem(REPORTE, "oui");
      redessiner((n) => n + 1);
      await actualiserCompte().catch(() => undefined);
    };
    return (
      <Cadre vue={vue} titre={compte.nom}>
        <Proteger fini={fermer} plusTard={() => void fermer()} />
      </Cadre>
    );
  }
  if (compte.admin && ecran === "administration")
    return (
      <Cadre vue={vue} titre={compte.nom}>
        <Administration />
      </Cadre>
    );
  if (!vue.courante && ecran === "securite")
    return (
      <Cadre vue={vue} titre={compte.nom}>
        <SecuriteDuCompte />
      </Cadre>
    );
  if (!vue.courante || ecran === "activites") {
    return (
      <Cadre vue={vue} titre={compte.nom}>
        {orange && <Rappel />}
        <Activites vue={vue} />
      </Cadre>
    );
  }
  if (!etat?.entreprise) return <Attente phase="ouverture" nom={enseigne?.nom} />;
  if (!DEMO && !codePropose()) {
    const fini = () => {
      noterCodePropose();
      redessiner((n) => n + 1);
    };
    return (
      <Cadre vue={vue} titre={etat.entreprise.nom} enseigne={enseigne}>
        <NouveauCode fini={fini} />
        <button className="lien" onClick={fini}>
          Plus tard
        </button>
      </Cadre>
    );
  }

  const { role, nom } = etat.entreprise;
  const [cle, argument] = [ecran.split("-", 1)[0]!, ecran.slice(ecran.indexOf("-") + 1)];
  const ticket = /^ticket-(.+)$/.exec(ecran)?.[1];
  const choisi = ECRANS[cle]?.roles.includes(role) ? ECRANS[cle] : null;
  const Ecran = choisi?.ecran ?? accueilPour(etat.entreprise) ?? Jour;
  return (
    <Cadre
      vue={vue}
      titre={nom}
      entreprise={etat.entreprise}
      enseigne={enseigne}
      large={choisi?.large}
      actif={choisi ? (choisi.module ?? cle) : ""}
      attente={etat.attente}
    >
      {vue.sessionFinie && !["parametres", "synchro", "compte", "securite", "licence"].includes(ecran) && (
        <p className="message">
          Vos ventes sont gardées ici. <a href="#synchro">Connectez-vous de nouveau pour les envoyer</a>
        </p>
      )}
      {vue.aTerminer && (
        <div className="message">
          <p>Votre compte demande une vérification. Vos ventes sont gardées ici et partiront ensuite.</p>
          <button className="bouton creux" onClick={() => void continuerEntree().catch(() => undefined)}>
            Vérifier maintenant
          </button>
        </div>
      )}
      {orange && cle !== "securite" && cle !== "licence" && <Rappel />}
      {cle !== "licence" && <BandeauLicence entreprise={etat.entreprise} accueil={!choisi} />}
      {!choisi && !ticket && <InvitationInstaller />}
      {!!compte.appareilsEnAttente?.length && cle !== "personnel" && (
        <p className="message">
          <a href="#personnel">
            {compte.appareilsEnAttente.length > 1
              ? `${compte.appareilsEnAttente.length} téléphones du personnel attendent votre accord`
              : `${compte.appareilsEnAttente[0]!.personne} attend votre accord pour entrer`}
          </a>
        </p>
      )}
      {ticket ? (
        <>
          <h1>Ticket</h1>
          <BoutonsTicket id={ticket} entreprise={etat.entreprise} />
          <a href="#">Retour à l’accueil</a>
        </>
      ) : (
        // La clé remet l'écran à zéro quand on change d'activité.
        <Ecran key={`${vue.courante} ${ecran}`} etat={etat} vue={vue} argument={argument} enseigne={enseigne} />
      )}
    </Cadre>
  );
}

/** En-tête, barre de connexion, et le menu : en tiroir sur téléphone, étroit sur tablette, complet sur ordinateur. */
function Cadre({
  vue,
  titre,
  entreprise,
  enseigne = null,
  large = false,
  actif = "",
  attente = 0,
  children,
}: {
  vue: Vue;
  titre: string;
  /** Donnée une fois entré dans une activité : le menu apparaît. */
  entreprise?: Entreprise;
  enseigne?: Enseigne | null;
  large?: boolean;
  actif?: string;
  attente?: number;
  children: React.ReactNode;
}) {
  const barre = texteBarre(vue, attente);
  const appareil = useAppareil();
  const [tiroir, definirTiroir] = useState<{ ouverte?: Groupe } | null>(null);
  const accueil = !!entreprise && actif === "";
  const quai = accueil && appareil === "telephone";
  return (
    <div className={`${quai ? "avec-quai" : ""} ${barre ? "avec-barre" : ""} ${entreprise ? "avec-cote" : ""} ${accueil ? "accueil" : ""} ${large ? "large" : ""}`}>
      <header className="entete">
        <div>
          {entreprise && appareil === "telephone" && (
            <button className="ouvrir-menu" aria-label="Menu" aria-haspopup="dialog" onClick={() => definirTiroir({})}>
              <Icone nom="menu" />
            </button>
          )}
          <a className="logo" href="#" aria-label="Accueil">
            <Embleme enseigne={enseigne} />
          </a>
          {entreprise ? (
            <a className="titre" href="#activites" aria-label={`${titre}, changer d’activité`}>
              <strong>{titre}</strong>
            </a>
          ) : (
            <strong>{titre}</strong>
          )}
          {/* Hors ligne, l'étiquette du bas le dit déjà. */}
          {attente > 0 && !barre && (
            <a className="reglages" href="#synchro">
              {attente} à envoyer
            </a>
          )}
          {DEMO && <ChangerDePersonnage />}
        </div>
      </header>
      {entreprise && appareil === "ordinateur" && <MenuComplet entreprise={entreprise} actif={actif} />}
      {entreprise && appareil === "tablette" && (
        <MenuEtroit entreprise={entreprise} actif={actif} ouvrir={(ouverte) => definirTiroir({ ouverte })} />
      )}
      <main className="pile">
        {children}
        {entreprise && <Definition module={modulesPour(entreprise).find((m) => m.cle === actif)} />}
      </main>
      {quai && <Quai entreprise={entreprise} ouvrirMenu={() => definirTiroir({})} />}
      {entreprise && tiroir && (
        <Tiroir entreprise={entreprise} enseigne={enseigne} actif={actif} ouverte={tiroir.ouverte} fermer={() => definirTiroir(null)} />
      )}
      <div role="status">{barre && <p className={vue.enLigne ? "barre verte" : "barre"}>{barre}</p>}</div>
    </div>
  );
}

/** Le geste le plus fréquent de chacun, au milieu de la barre du bas. */
function gestePrincipal(e: Entreprise) {
  const modules = modulesPour(e);
  if (accueilPour(e) === null) return { nom: modules[0]!.nom, adresse: modules[0]!.cle, dessin: DESSINS[modules[0]!.cle]! };
  if (modules.some((m) => m.cle === "courses") && VENTE.includes(e.role)) return { nom: "Course", adresse: "courses-nouveau.courses", dessin: "plus" as const };
  return modules.some((m) => m.cle === "demandes") ? { nom: "Bon de caisse", adresse: "demandes-nouvelle", dessin: "plus" as const } : null;
}

/** Sur l'accueil du téléphone, le geste principal et le menu restent sous le pouce. */
function Quai({ entreprise, ouvrirMenu }: { entreprise: Entreprise; ouvrirMenu: () => void }) {
  const geste = gestePrincipal(entreprise);
  return (
    <nav className="quai" aria-label="Navigation">
      <a href="#" aria-current="page">
        <Icone nom="maison" />
        Accueil
      </a>
      {geste && (
        <a className="geste" href={`#${geste.adresse}`}>
          <Icone nom={geste.dessin} />
          {geste.nom}
        </a>
      )}
      <button aria-haspopup="dialog" onClick={ouvrirMenu}>
        <Icone nom="menu" />
        {/* Dans un restaurant, « Menu » est déjà la carte des plats. */}
        {modulesPour(entreprise).some((m) => m.cle === "carte") ? "Modules" : "Menu"}
      </button>
    </nav>
  );
}

function texteBarre(vue: Vue, attente: number) {
  if (vue.enLigne === false) return attente > 0 ? `Hors ligne, ${attente} à envoyer` : "Hors ligne";
  return vue.retour ? "De nouveau en ligne" : null;
}

const PHASES = {
  ouverture: "Ouverture…",
  "autre-onglet": "Fiessou est déjà ouvert dans un autre onglet. Fermez-le pour continuer ici.",
  impossible: "Ce navigateur ne peut pas garder vos ventes. Mettez-le à jour, ou quittez la navigation privée.",
  pret: "Ouverture…",
};
function Attente({ phase, nom = "Fiessou" }: { phase: Vue["phase"]; nom?: string }) {
  return (
    <main className="pile">
      <h1>{nom}</h1>
      <p>{PHASES[phase]}</p>
    </main>
  );
}

export const Logo = () => (
  <svg width="34" height="32" viewBox="0 0 34 32" aria-hidden="true">
    <path d="M2 3h30v9H2z" fill="#fff" />
    <path d="M2 12h7.5v5a3.75 3.75 0 0 1-7.5 0zM17 12h7.5v5a3.75 3.75 0 0 1-7.5 0z" fill="#fff" />
    <path d="M9.5 12H17v5a3.75 3.75 0 0 1-7.5 0zM24.5 12H32v5a3.75 3.75 0 0 1-7.5 0z" fill="#f28c28" />
    <path d="M5 22h24v8h-8v-6h-8v6H5z" fill="#fff" />
  </svg>
);
