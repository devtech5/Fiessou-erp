import { TOUS, VENTE, type Ecrans } from "../ecran.ts";
import { ecranRegistre } from "../entreprise/Registre.tsx";
import { Bilan } from "./Accueil.tsx";
import { FicheChauffeur, FormulaireChauffeur, ListeDesChauffeurs } from "./Chauffeurs.tsx";
import { FicheLocation, FormulaireLocation, ListeDesLocations } from "./Locations.tsx";
import { FicheTrajet, FormulaireTrajet, ListeDesTrajets } from "./Trajets.tsx";
import "./transport.css";

const TRAJET = { liste: ListeDesTrajets, formulaire: FormulaireTrajet, fiche: FicheTrajet };

export const ECRANS_TRANSPORT: Ecrans = {
  courses: { ecran: ecranRegistre("courses", { courses: TRAJET }), roles: TOUS },
  livraisons: { ecran: ecranRegistre("livraisons", { livraisons: TRAJET }), roles: TOUS },
  locations: {
    ecran: ecranRegistre("locations", {
      locations: { liste: ListeDesLocations, formulaire: FormulaireLocation, fiche: FicheLocation },
    }),
    roles: VENTE,
  },
  chauffeurs: {
    ecran: ecranRegistre("chauffeurs", {
      chauffeurs: { liste: ListeDesChauffeurs, formulaire: FormulaireChauffeur, fiche: FicheChauffeur },
    }),
    roles: VENTE,
  },
  bilan: { ecran: Bilan, roles: VENTE, module: "chauffeurs" },
};
