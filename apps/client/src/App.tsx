import { useEffect, useState } from "react";

import { modulesPour, peutEntrer, type Role } from "@fiessou/noyau";

import { Acces } from "./ecrans/Acces.tsx";
import { Activites } from "./ecrans/Activites.tsx";
import { Articles } from "./ecrans/Articles.tsx";
import { Clients } from "./ecrans/Clients.tsx";
import { Comptes } from "./ecrans/Comptes.tsx";
import { Depense, Jour } from "./ecrans/Jour.tsx";
import { Activite, MonCompte, Parametres, Synchro } from "./ecrans/Parametres.tsx";
import { Personnel } from "./ecrans/Personnel.tsx";
import { BoutonsTicket } from "./ecrans/Ticket.tsx";
import { Vendre } from "./ecrans/Vendre.tsx";
import { NouveauCode, Verrou } from "./ecrans/Verrou.tsx";
import { useVue, type Vue } from "./magasin.ts";
import type { PropsEcran } from "./outils.tsx";
import { codePropose, noterCodePropose } from "./verrou.ts";

const TOUS: Role[] = ["proprietaire", "gerant", "vendeur"];
const GESTION: Role[] = ["proprietaire", "gerant"];
const PATRON: Role[] = ["proprietaire"];
/** Chaque écran dit qui peut l'ouvrir. Le serveur vérifie de nouveau ce que chacun note. */
const ECRANS: Record<string, { ecran: (p: PropsEcran) => React.ReactNode; roles: Role[]; module?: string }> = {
  vendre: { ecran: Vendre, roles: TOUS },
  depense: { ecran: Depense, roles: GESTION },
  clients: { ecran: Clients, roles: TOUS },
  articles: { ecran: Articles, roles: GESTION },
  comptes: { ecran: Comptes, roles: GESTION },
  personnel: { ecran: Personnel, roles: PATRON },
  parametres: { ecran: Parametres, roles: TOUS },
  activite: { ecran: Activite, roles: PATRON, module: "parametres" },
  synchro: { ecran: Synchro, roles: TOUS, module: "parametres" },
  compte: { ecran: MonCompte, roles: TOUS, module: "parametres" },
};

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

export function App() {
  const vue = useVue();
  const ecran = useEcran();
  const [, redessiner] = useState(0);
  const { compte, etat } = vue;

  if (vue.phase !== "pret") return <Attente phase={vue.phase} />;
  if (!compte || !peutEntrer(compte)) return <Acces compte={compte} />;
  if (vue.verrouille) return <Verrou compte={compte} />;
  if (!vue.courante || ecran === "activites") {
    return (
      <Cadre vue={vue} titre={compte.nom}>
        <Activites vue={vue} />
      </Cadre>
    );
  }
  if (!etat?.entreprise) return <Attente phase="ouverture" />;
  if (!codePropose()) {
    const fini = () => {
      noterCodePropose();
      redessiner((n) => n + 1);
    };
    return (
      <Cadre vue={vue} titre={etat.entreprise.nom}>
        <NouveauCode fini={fini} />
        <button className="lien" onClick={fini}>
          Plus tard
        </button>
      </Cadre>
    );
  }

  const { role, nom } = etat.entreprise;
  const ticket = /^ticket-(.+)$/.exec(ecran)?.[1];
  const choisi = ECRANS[ecran]?.roles.includes(role) ? ECRANS[ecran] : null;
  const Ecran = choisi?.ecran ?? Jour;
  return (
    <Cadre vue={vue} titre={nom} role={role} actif={choisi ? (choisi.module ?? ecran) : ""} attente={etat.attente}>
      {vue.sessionFinie && !["parametres", "synchro", "compte"].includes(ecran) && (
        <p className="message">
          Vos ventes sont gardées ici. <a href="#synchro">Connectez-vous de nouveau pour les envoyer</a>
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
        <Ecran key={vue.courante} etat={etat} vue={vue} />
      )}
    </Cadre>
  );
}

/** En-tête, barre de connexion, et sur grand écran la liste des modules à gauche. */
function Cadre({
  vue,
  titre,
  role,
  actif,
  attente = 0,
  children,
}: {
  vue: Vue;
  titre: string;
  role?: Role;
  actif?: string;
  attente?: number;
  children: React.ReactNode;
}) {
  const barre = texteBarre(vue);
  return (
    <div className={`${barre ? "avec-barre" : ""} ${role ? "avec-cote" : ""}`}>
      <header className="entete">
        <div>
          <a className="logo" href="#" aria-label="Accueil">
            <Logo />
          </a>
          {role ? (
            <a className="titre" href="#activites" aria-label={`${titre}, changer d’activité`}>
              <strong>{titre}</strong>
            </a>
          ) : (
            <strong>{titre}</strong>
          )}
          {attente > 0 && (
            <a className="reglages" href="#synchro">
              {attente} à envoyer
            </a>
          )}
        </div>
      </header>
      {role && (
        <nav className="cote" aria-label="Menu">
          <a href="#" aria-current={actif === "" ? "page" : undefined}>
            Accueil
          </a>
          {modulesPour(role).map((m) => (
            <a key={m.cle} href={`#${m.cle}`} aria-current={actif === m.cle ? "page" : undefined}>
              {m.nom}
            </a>
          ))}
        </nav>
      )}
      <main className="pile">{children}</main>
      <div role="status">{barre && <p className={vue.enLigne ? "barre verte" : "barre"}>{barre}</p>}</div>
    </div>
  );
}

function texteBarre(vue: Vue) {
  if (vue.enLigne === false) return "Aucune connexion Internet";
  return vue.retour ? "De nouveau en ligne" : null;
}

const PHASES = {
  ouverture: "Ouverture…",
  "autre-onglet": "Fiessou est déjà ouvert dans un autre onglet. Fermez-le pour continuer ici.",
  impossible: "Ce navigateur ne peut pas garder vos ventes. Mettez-le à jour, ou quittez la navigation privée.",
  pret: "Ouverture…",
};
function Attente({ phase }: { phase: Vue["phase"] }) {
  return (
    <main className="pile">
      <h1>Fiessou</h1>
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
