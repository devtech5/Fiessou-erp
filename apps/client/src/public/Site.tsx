import "../style.css";
import "./public.css";

import { lazy, Suspense, useEffect, useSyncExternalStore } from "react";

import { partieDe, type Partie } from "./adresses.ts";
import { Arrivee } from "./Arrivee.tsx";

const Pro = lazy(() => import("./Pro.tsx").then((m) => ({ default: m.Pro })));
const Annuaire = lazy(() => import("../annuaire/Annuaire.tsx").then((m) => ({ default: m.Annuaire })));

/** Ce que montrent l'onglet et les moteurs de recherche. */
const TITRES: Record<Partie, [titre: string, resume: string]> = {
  arrivee: ["Fiessou, l’annuaire et la gestion des entreprises", "Trouvez une entreprise, un service ou un produit, ou gérez votre entreprise avec Fiessou."],
  pro: ["Fiessou Pro, la solution digitale des entreprises", "Employés, ventes, facturation, comptabilité, inventaire, achats et point de vente au même endroit."],
  annuaire: ["Fiessou, l’annuaire des entreprises", "Trouvez une entreprise, un service ou un produit par ville et par secteur."],
};

const abonner = (prevenir: () => void) => {
  addEventListener("popstate", prevenir);
  return () => removeEventListener("popstate", prevenir);
};

/** Le site ouvert à tous. Il ne démarre ni le stockage ni la synchronisation de l'application. */
export function Site() {
  const partie = useSyncExternalStore(abonner, () => partieDe(location.pathname)) ?? "arrivee";
  useEffect(() => {
    const [titre, resume] = TITRES[partie];
    document.title = titre;
    document.querySelector('meta[name="description"]')?.setAttribute("content", resume);
  }, [partie]);
  return <Suspense fallback={null}>{partie === "pro" ? <Pro /> : partie === "annuaire" ? <Annuaire /> : <Arrivee />}</Suspense>;
}
