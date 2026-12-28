import { Bascule } from "../public/Bascule.tsx";
import { Lien } from "../public/Lien.tsx";

/** En attendant l'annuaire, préparé à part. */
export const Annuaire = () => (
  <div className="pub-attente">
    <Bascule cote="public" />
    <main>
      <h1>L’annuaire des entreprises arrive bientôt</h1>
      <p>Vous pourrez y trouver une entreprise, un service ou un produit, sans créer de compte.</p>
      <Lien className="bouton" href="/">
        Retour à l’accueil
      </Lien>
    </main>
  </div>
);
