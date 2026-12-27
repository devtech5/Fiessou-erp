import { useEffect, useState } from "react";

import { compteVerifie } from "@fiessou/noyau";

import { Acces } from "./ecrans/Acces.tsx";
import { Activites } from "./ecrans/Activites.tsx";
import { Articles } from "./ecrans/Articles.tsx";
import { Credits, Depense, Jour } from "./ecrans/Jour.tsx";
import { Personnel } from "./ecrans/Personnel.tsx";
import { Reglages } from "./ecrans/Reglages.tsx";
import { BoutonsTicket } from "./ecrans/Ticket.tsx";
import { Vendre } from "./ecrans/Vendre.tsx";
import { useVue, type Vue } from "./magasin.ts";

const ECRANS = { vendre: Vendre, depense: Depense, credits: Credits, articles: Articles, reglages: Reglages } as const;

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
  const { compte, etat } = vue;
  const barre = compte ? texteBarre(vue) : null;

  if (vue.phase !== "pret") return <Attente phase={vue.phase} />;
  if (!compte || !compteVerifie(compte)) return <Acces compte={compte} />;
  if (ecran === "personnel" && compte.entreprises.length > 0) return <Personnel compte={compte} courante={vue.courante} />;
  if (!vue.courante || ecran === "activites") return <Activites compte={compte} />;
  if (!etat) return <Attente phase="ouverture" />;

  const ticket = /^ticket-(.+)$/.exec(ecran)?.[1];
  const Ecran = ECRANS[ecran as keyof typeof ECRANS] ?? Jour;
  return (
    <div className={barre ? "avec-barre" : ""}>
      <header className="entete">
        <div>
          <a href="#" aria-label="Accueil">
            <Logo />
          </a>
          <a href="#activites" aria-label="Changer d’activité">
            <strong>{etat.entreprise?.nom}</strong>
          </a>
          <a className="reglages" href="#reglages">
            {etat.attente > 0 ? `${etat.attente} à envoyer` : "Réglages"}
          </a>
        </div>
      </header>
      <main className="pile">
        {vue.sessionFinie && ecran !== "reglages" && (
          <p className="message">
            Vos ventes sont gardées ici. <a href="#reglages">Connectez-vous de nouveau pour les envoyer</a>
          </p>
        )}
        {ticket ? (
          <>
            <h1>Ticket</h1>
            <BoutonsTicket id={ticket} entreprise={etat.entreprise!} />
            <a href="#">Retour à l’accueil</a>
          </>
        ) : (
          <Ecran etat={etat} vue={vue} />
        )}
      </main>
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
