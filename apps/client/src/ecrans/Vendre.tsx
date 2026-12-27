import { useState } from "react";

import { billetsPour, formaterF, MOYENS, totalLignes, type Corps, type Ligne, type Moyen } from "@fiessou/noyau";

import { noter } from "../magasin.ts";
import { Erreur, useAction, type PropsEcran } from "../outils.tsx";

type Paiement = Corps<"vente">["paiement"];

export function Vendre({ etat }: PropsEcran) {
  const [lignes, definirLignes] = useState<Ligne[]>([]);
  const [saisie, definirSaisie] = useState(0);
  const [clavier, definirClavier] = useState(etat.articles.length === 0);
  const [etape, definirEtape] = useState<"choix" | "paiement" | "credit" | "finie">("choix");
  const [refus, definirRefus] = useState<{ message: string; paiement: Paiement } | null>(null);
  const [finie, definirFinie] = useState<{ total: number; especes: boolean } | null>(null);
  const { enCours, erreur, lancer } = useAction();

  const panier: Ligne[] = saisie > 0 ? [...lignes, { articleId: null, nom: "Vente", prix: saisie, quantite: 1 }] : lignes;
  const total = totalLignes(panier);
  const quantite = (id: string) => lignes.find((l) => l.articleId === id)?.quantite ?? 0;

  const ajuster = (id: string, ecart: number) => {
    const a = etat.articles.find((x) => x.id === id)!;
    const n = quantite(id) + ecart;
    const autres = lignes.filter((l) => l.articleId !== id);
    definirLignes(n > 0 ? [...autres, { articleId: id, nom: a.nom, prix: a.prix, quantite: n }] : autres);
  };

  const payer = (paiement: Paiement, forcer = false) =>
    lancer(async () => {
      try {
        await noter("vente", { lignes: panier, total, paiement }, { forcer });
      } catch (e) {
        if ((e as Error).name !== "StockInsuffisant") throw e;
        definirRefus({ message: (e as Error).message, paiement });
        return;
      }
      definirRefus(null);
      definirFinie({ total, especes: paiement.genre === "comptant" && paiement.moyen === "especes" });
      definirEtape("finie");
    });

  const recommencer = () => {
    definirLignes([]);
    definirSaisie(0);
    definirFinie(null);
    definirEtape("choix");
  };

  if (etape === "finie" && finie) return <Finie {...finie} suivante={recommencer} />;

  if (etape === "paiement" || etape === "credit") {
    return (
      <>
        <div className="serre">
          <h1>{etape === "credit" ? "Qui vous doit cet argent ?" : "Comment le client paie ?"}</h1>
          <p className="total">{formaterF(total)}</p>
        </div>
        {refus && (
          <div className="message" role="alert">
            <p>{refus.message}</p>
            {etat.profil?.entreprise?.depassement === "avertir" && (
              <button className="bouton creux" disabled={enCours} onClick={() => void payer(refus.paiement, true)}>
                Vendre quand même
              </button>
            )}
          </div>
        )}
        <Erreur texte={erreur} />
        {etape === "paiement" ? (
          <div className="choix">
            {(Object.keys(MOYENS) as Moyen[]).map((m) => (
              <button key={m} className={m === "especes" ? "plein" : ""} disabled={enCours} onClick={() => void payer({ genre: "comptant", moyen: m })}>
                {MOYENS[m]}
              </button>
            ))}
            <button onClick={() => definirEtape("credit")}>À crédit</button>
          </div>
        ) : (
          <form
            className="pile"
            onSubmit={(e) => {
              e.preventDefault();
              void payer({ genre: "credit", client: String(new FormData(e.currentTarget).get("client")).trim() });
            }}
          >
            <label className="champ">
              Nom du client
              <input name="client" list="clients" required pattern=".*\S.*" maxLength={160} autoComplete="off" autoFocus />
            </label>
            <datalist id="clients">
              {etat.dettes.map((d) => (
                <option key={d.client} value={d.client} />
              ))}
            </datalist>
            <button className="bouton large" disabled={enCours}>
              Noter le crédit
            </button>
          </form>
        )}
        <button
          className="lien"
          onClick={() => {
            definirRefus(null);
            definirEtape("choix");
          }}
        >
          Modifier la vente
        </button>
      </>
    );
  }

  return (
    <>
      <h1>{clavier ? "Quel montant ?" : "Que vendez-vous ?"}</h1>
      {!clavier && (
        <ul className="articles">
          {etat.articles.map((a) => {
            const n = quantite(a.id);
            return (
              <li key={a.id} className="serre">
                <button className={n > 0 ? "pris" : ""} onClick={() => ajuster(a.id, 1)}>
                  <strong>{n > 0 ? `${n} × ${a.nom}` : a.nom}</strong>
                  <span>{formaterF(a.prix)}</span>
                  {a.suivi && <span className="doux">{a.disponible - n > 0 ? `${a.disponible - n} à vendre ici` : "Stock fini ici"}</span>}
                </button>
                {n > 0 && (
                  <button className="lien" style={{ minHeight: 44, border: 0, background: "none", padding: 0 }} onClick={() => ajuster(a.id, -1)}>
                    Enlever un
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {clavier && (
        <>
          <p className="total" aria-live="polite">
            {formaterF(saisie)}
          </p>
          <div className="pave">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0"].map((t) => (
              <button key={t} onClick={() => definirSaisie((v) => (v < 10_000_000 ? Number(`${v}${t}`) : v))}>
                {t}
              </button>
            ))}
            <button aria-label="Effacer un chiffre" onClick={() => definirSaisie((v) => Math.floor(v / 10))}>
              ⌫
            </button>
          </div>
        </>
      )}
      {etat.articles.length > 0 && (
        <button className="lien" onClick={() => definirClavier(!clavier)}>
          {clavier ? "Choisir dans mes articles" : "Taper un montant"}
        </button>
      )}
      <div className="colle">
        <button className="bouton large" disabled={total === 0} onClick={() => definirEtape("paiement")}>
          {total > 0 ? `Encaisser ${formaterF(total)}` : "Encaisser"}
        </button>
      </div>
    </>
  );
}

function Finie({ total, especes, suivante }: { total: number; especes: boolean; suivante: () => void }) {
  const [donne, definirDonne] = useState<number | null>(null);
  return (
    <>
      <div className="message bien" role="status">
        <h1>Vente notée</h1>
        <p>{formaterF(total)}</p>
      </div>
      {especes && (
        <section className="pile">
          <h2>{donne === null ? "Le client donne combien ?" : `À rendre : ${formaterF(donne - total)}`}</h2>
          <div className="choix">
            {billetsPour(total).map((b) => (
              <button key={b} aria-pressed={donne === b} onClick={() => definirDonne(b)}>
                {formaterF(b)}
              </button>
            ))}
          </div>
        </section>
      )}
      <button className="bouton large" onClick={suivante}>
        Vente suivante
      </button>
      <a href="#">Retour à l’accueil</a>
    </>
  );
}
