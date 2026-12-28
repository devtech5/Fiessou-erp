import { useState } from "react";

import { nomComplet, nomDeFiche, statutDe, texteDe, registreDe, type Etat } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { ecranRegistre } from "../entreprise/Registre.tsx";
import { Champ, Choisir, pluriel } from "../entreprise/commun.tsx";
import { ChoixArticle } from "./ChoixArticle.tsx";

const FicheDepot = ecranRegistre("depots");
const PRINCIPAL = "principal";
const NOM_PRINCIPAL = "Magasin principal";

const depotsDe = (etat: Etat) => etat.fiches.filter((f) => f.registre === "depots" && !statutDe(f)?.clos);
/** Ce qu'il y a à cet endroit. Le magasin principal a tout ce qui n'est pas ailleurs. */
export function quantiteA(etat: Etat, articleId: string, lieu: string): number {
  const { contenu } = etat.depots;
  if (lieu !== PRINCIPAL) return contenu.find((c) => c.depotId === lieu && c.articleId === articleId)?.quantite ?? 0;
  const stock = etat.articles.find((a) => a.id === articleId)?.stock ?? 0;
  return stock - contenu.filter((c) => c.articleId === articleId).reduce((s, c) => s + c.quantite, 0);
}

export function Depots(props: PropsEcran) {
  const { etat, argument } = props;
  if (argument === "transfert") return <Transfert etat={etat} />;
  // Créer, modifier et ouvrir la fiche d'un dépôt : l'écran commun des registres.
  if (argument !== "depots" && argument !== "liste.depots")
    return (
      <>
        <FicheDepot {...props} />
        {depotsDe(etat).some((d) => d.id === argument) && <Contenu etat={etat} lieu={argument!} />}
      </>
    );
  const depots = depotsDe(etat);
  const nomDe = (id: string | null) => (id ? (etat.fiches.find((f) => f.id === id)?.valeurs.nom as string) ?? "Dépôt retiré" : NOM_PRINCIPAL);
  return (
    <>
      <h1>Dépôts</h1>
      <div className="deux">
        {depots.length > 0 && (
          <a className="bouton" href="#depots-transfert">
            Transférer
          </a>
        )}
        <a className={depots.length > 0 ? "bouton creux" : "bouton"} href="#depots-nouveau.depots">
          Nouveau dépôt
        </a>
      </div>
      <ul className="liste">
        {depots.map((d) => {
          const siens = etat.depots.contenu.filter((c) => c.depotId === d.id && c.quantite > 0);
          return (
            <li key={d.id}>
              <div className="pousse">
                <a href={`#depots-${d.id}`}>{nomDeFiche(d)}</a>
                <p className="doux">
                  {[texteDe(registreDe("depots")!.champs[1]!, d.valeurs), d.valeurs.adresse as string].filter(Boolean).join(", ")}
                </p>
              </div>
              <b>{siens.length === 0 ? "Vide" : pluriel(siens.length, "article")}</b>
            </li>
          );
        })}
      </ul>
      {depots.length === 0 && (
        <p className="doux">Tout votre stock est au magasin principal. Ajoutez un entrepôt ou un dépôt-vente pour suivre ce qui s’y trouve.</p>
      )}
      {depots.length > 0 && <Contenu etat={etat} lieu={PRINCIPAL} titre={NOM_PRINCIPAL} />}
      {etat.depots.transferts.length > 0 && (
        <section className="pile">
          <h2>Derniers transferts</h2>
          <ul className="liste">
            {etat.depots.transferts.slice(0, 30).map((t) => (
              <li key={t.id}>
                <div className="pousse">
                  {t.nom}
                  <p className="doux">
                    {nomDe(t.de)} vers {nomDe(t.vers)}, le {date(t.le)}
                    {t.note && `. ${t.note}`}
                  </p>
                </div>
                <b>{t.quantite}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Contenu({ etat, lieu, titre = "Stock à cet endroit" }: { etat: Etat; lieu: string; titre?: string }) {
  const lignes = etat.articles.map((a) => ({ a, n: quantiteA(etat, a.id, lieu) })).filter((l) => l.n !== 0 && l.a.suivi);
  const manque = lignes.some((l) => l.n < 0);
  return (
    <section className="pile">
      <h2>{titre}</h2>
      {manque && (
        <p className="message">
          Une quantité est négative : les ventes sortent du magasin principal. Transférez d’abord ce qui a été vendu depuis un autre dépôt.
        </p>
      )}
      {lignes.length === 0 ? (
        <p className="doux">Aucun article ici.</p>
      ) : (
        <ul className="liste">
          {lignes.map(({ a, n }) => (
            <li key={a.id}>
              <span className="pousse">{nomComplet(a)}</span>
              <b>{n}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Transfert({ etat }: { etat: Etat }) {
  const { enCours, erreur, lancer } = useAction();
  const lieux = { [PRINCIPAL]: NOM_PRINCIPAL, ...Object.fromEntries(depotsDe(etat).map((d) => [d.id, nomDeFiche(d)])) };
  const [articleId, definirArticle] = useState("");
  const [de, definirDe] = useState(PRINCIPAL);
  const reste = articleId ? quantiteA(etat, articleId, de) : 0;
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          const a = etat.articles.find((x) => x.id === articleId);
          const quantite = entier(f.get("quantite"));
          const vers = String(f.get("vers"));
          if (!a) throw new Error("Choisissez l’article.");
          if (vers === de) throw new Error("Choisissez deux endroits différents.");
          if (quantite === 0 || quantite > reste) throw new Error(`Il y en a ${Math.max(0, reste)} à cet endroit.`);
          const lieu = (id: string) => (id === PRINCIPAL ? null : id);
          await noter("depot.transfert", { articleId, nom: nomComplet(a), quantite, de: lieu(de), vers: lieu(vers), note: String(f.get("note")) });
          location.hash = "depots";
        });
      }}
    >
      <h1>Transférer un article</h1>
      <ChoixArticle articles={etat.articles.filter((a) => a.suivi)} valeur={articleId} choisir={definirArticle} />
      <Choisir titre="Depuis" nom="de" options={lieux} defaut={PRINCIPAL} changer={definirDe} />
      <Choisir titre="Vers" nom="vers" options={lieux} defaut={Object.keys(lieux)[1]} />
      <Champ titre={articleId ? `Quantité, sur ${Math.max(0, reste)} disponibles` : "Quantité"} name="quantite" inputMode="numeric" required />
      <Champ titre="Observation (facultatif)" name="note" maxLength={300} />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Transférer
      </button>
      <a className="retour" href="#depots">Annuler</a>
    </form>
  );
}
