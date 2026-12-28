import { useState } from "react";

import { COUPURES, formaterF, nouvelId, totalCoupures, type Cloture as Z, type Entreprise } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { date, entier, Erreur, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { Champ, Feuille, Lignes, pluriel } from "../entreprise/commun.tsx";

const ecartDe = (z: Pick<Z, "compte" | "attendu">) => z.compte - z.attendu;
const texteEcart = (n: number) => (n === 0 ? "Caisse juste" : n > 0 ? `${formaterF(n)} en trop` : `${formaterF(-n)} manquants`);

export function Cloture({ etat, argument }: PropsEcran) {
  const { ouverte, clotures } = etat.caisse;
  const z = clotures.find((c) => c.id === argument);
  if (z) return <Ticket z={z} entreprise={etat.entreprise!} />;
  if (argument === "compter" && ouverte) return <Compter etat={etat} />;
  return (
    <>
      <h1>Clôture de caisse</h1>
      {ouverte ? (
        <>
          <section className="caisse">
            <span>
              Caisse ouverte le {date(ouverte.le)} à {heure(ouverte.le)}
            </span>
            <b>{pluriel(ouverte.ventes, "vente")}</b>
            <ul>
              <li>
                Fond de caisse <b>{formaterF(ouverte.fond)}</b>
              </li>
              {ouverte.encaisse.map((e) => (
                <li key={e.nom}>
                  {e.nom} <b>{formaterF(e.montant)}</b>
                </li>
              ))}
            </ul>
          </section>
          <a className="bouton large" href="#cloture-compter">
            Compter et clôturer
          </a>
        </>
      ) : (
        <Ouvrir />
      )}
      {clotures.length > 0 && (
        <section className="pile">
          <h2>Clôtures passées</h2>
          <ul className="liste">
            {clotures.map((c) => (
              <li key={c.id}>
                <div className="pousse">
                  <a href={`#cloture-${c.id}`}>
                    {c.numero ?? "Clôture"}, le {date(c.le)}
                  </a>
                  <p className="doux">{[c.auteur, pluriel(c.ventes, "vente")].filter(Boolean).join(", ")}</p>
                </div>
                <div className="serre droite">
                  <b>{formaterF(c.compte)}</b>
                  <span className={`etat ${ecartDe(c) === 0 ? "payee" : "attente"}`}>{texteEcart(ecartDe(c))}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function Ouvrir() {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const fond = entier(new FormData(e.currentTarget).get("fond"));
        void lancer(() => noter("caisse.ouverte", { sessionId: nouvelId(), fond }));
      }}
    >
      <p>Comptez la monnaie laissée dans la caisse avant la première vente.</p>
      <Champ className="montant" titre="Fond de caisse en F" name="fond" inputMode="numeric" required />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Ouvrir la caisse
      </button>
    </form>
  );
}

/** Le montant attendu ne s'affiche qu'après le comptage : on compte ce qu'on voit, pas ce qu'on espère. */
function Compter({ etat }: { etat: PropsEcran["etat"] }) {
  const o = etat.caisse.ouverte!;
  const [nombres, definirNombres] = useState<Record<number, number>>({});
  const [compte, definirCompte] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const coupures = COUPURES.map((valeur) => ({ valeur, nombre: nombres[valeur] ?? 0 })).filter((c) => c.nombre > 0);
  const total = totalCoupures(coupures);
  const ecart = total - o.attendu;
  if (compte)
    return (
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const note = String(new FormData(e.currentTarget).get("note"));
          void lancer(async () => {
            const { id: sessionId, fond, attendu, encaisse, ventes } = o;
            await noter("caisse.cloturee", { sessionId, fond, attendu, encaisse, ventes, compte: total, coupures, note });
            location.hash = `cloture-${sessionId}`;
          });
        }}
      >
        <h1>Résultat du comptage</h1>
        <ul className="somme carte">
          <li>
            Espèces comptées <b>{formaterF(total)}</b>
          </li>
          <li>
            Espèces attendues <b>{formaterF(o.attendu)}</b>
          </li>
          <li className="total">
            Écart <b>{texteEcart(ecart)}</b>
          </li>
        </ul>
        <Champ titre={ecart === 0 ? "Observation (facultatif)" : "Explication de l’écart"} name="note" maxLength={300} required={ecart !== 0} />
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={enCours}>
          Clôturer la caisse
        </button>
        <button type="button" className="lien" onClick={() => definirCompte(false)}>
          Recompter
        </button>
      </form>
    );
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        definirCompte(true);
      }}
    >
      <h1>Compter les espèces</h1>
      <p>Indiquez combien il y a de chaque billet et de chaque pièce, fond de caisse compris.</p>
      <div className="quantites">
        {COUPURES.map((v) => (
          <Champ
            key={v}
            titre={formaterF(v)}
            inputMode="numeric"
            value={nombres[v] || ""}
            onChange={(e) => definirNombres({ ...nombres, [v]: entier(e.target.value) })}
          />
        ))}
      </div>
      <section className="caisse">
        <span>Total compté</span>
        <b>{formaterF(total)}</b>
      </section>
      <button className="bouton large">J’ai tout compté</button>
      <a className="retour" href="#cloture">Annuler</a>
    </form>
  );
}

function Ticket({ z, entreprise }: { z: Z; entreprise: Entreprise }) {
  const lignes = [
    ["Caissier", z.auteur],
    ["Ouverture", z.ouverteLe && `${date(z.ouverteLe)} à ${heure(z.ouverteLe)}`],
    ["Clôture", `${date(z.le)} à ${heure(z.le)}`],
    ["Nombre de ventes", String(z.ventes)],
    ...z.encaisse.map((e) => [`Encaissé, ${e.nom}`, formaterF(e.montant)] as const),
    ["Fond de caisse", formaterF(z.fond)],
    ["Espèces attendues", formaterF(z.attendu)],
    ["Espèces comptées", formaterF(z.compte)],
    ["Écart", texteEcart(ecartDe(z))],
    ["Observation", z.note],
  ] as const;
  return (
    <>
      <h1>Clôture {z.numero}</h1>
      <ul className="somme carte">
        {lignes
          .filter(([, v]) => v)
          .map(([nom, v]) => (
            <li key={nom}>
              <span className="doux">{nom}</span> <b>{v}</b>
            </li>
          ))}
      </ul>
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer la clôture
      </button>
      <a className="retour" href="#cloture">Retour à la caisse</a>
      <Feuille entreprise={entreprise} titre={`Clôture de caisse ${z.numero ?? ""}`}>
        <Lignes lignes={lignes} />
        <table>
          <thead>
            <tr>
              <th>Billets et pièces</th>
              <th>Nombre</th>
              <th>Montant</th>
            </tr>
          </thead>
          <tbody>
            {z.coupures.map((c) => (
              <tr key={c.valeur}>
                <td>{formaterF(c.valeur)}</td>
                <td>{c.nombre}</td>
                <td>{formaterF(c.valeur * c.nombre)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="visas">
          <div>Le caissier</div>
          <div>La direction</div>
        </div>
      </Feuille>
    </>
  );
}
