import { useEffect, useState } from "react";

import { POSTES, type LigneCommande, type Poste } from "@fiessou/noyau";

import { noter } from "../../magasin.ts";
import { Erreur, grouper, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { useRythmeCuisine } from "./rythme.ts";
import { Onglets } from "./TableVue.tsx";

const TOUT = "Tout";
/** Minutes d'attente avant qu'un bon passe en retard, repris de Fiessou v2 : une boisson attend moins qu'un plat. */
const RETARD: Record<Poste, number> = { cuisine: 20, bar: 10 };

/** Les bons à préparer, du plus ancien au plus récent. À laisser ouvert sur une tablette. */
export function Cuisine({ etat }: PropsEcran) {
  const { lignes, tables } = etat.restaurant!;
  const [poste, definirPoste] = useState(() => localStorage.getItem("fiessou-poste") ?? TOUT);
  const { enCours, erreur, lancer } = useAction();
  useRythmeCuisine();
  useEcranAllume();
  const [maintenant, definirMaintenant] = useState(Date.now);
  useEffect(() => {
    const m = setInterval(() => definirMaintenant(Date.now()), 20_000);
    return () => clearInterval(m);
  }, []);

  const bons = grouper(lignes, (l) => l.bonId).filter(([, ls]) => poste === TOUT || POSTES[ls[0]!.poste] === poste);
  const aFaire = bons.filter(([, ls]) => ls[0]!.etat === "prepare");
  const prets = bons.filter(([, ls]) => ls[0]!.etat === "pret");
  const pour = (l: LigneCommande) =>
    l.tableId ? `Table ${tables.find((t) => t.id === l.tableId)?.nom ?? "?"}` : `À emporter, ${l.client}`;
  const changer = (bonId: string, e: "prepare" | "pret" | "servi") => void lancer(() => noter("bon.etat", { bonId, etat: e }));
  return (
    <>
      <h1>{aFaire.length === 0 ? "Rien à préparer" : `${aFaire.length} bon${aFaire.length > 1 ? "s" : ""} à préparer`}</h1>
      <Onglets
        noms={[TOUT, ...(Object.keys(POSTES) as Poste[]).map((p) => POSTES[p])]}
        actif={poste}
        choisir={(p) => {
          localStorage.setItem("fiessou-poste", p);
          definirPoste(p);
        }}
        titre="Poste"
      />
      <Erreur texte={erreur} />
      <div className="bons">
        {aFaire.map(([bonId, ls]) => {
          const minutes = Math.max(0, Math.floor((maintenant - ls[0]!.le) / 60_000));
          return (
            <section key={bonId} className={`bon prepare ${minutes >= RETARD[ls[0]!.poste] ? "tard" : ""}`}>
              <div className="entre">
                <h2>{pour(ls[0]!)}</h2>
                <span>{minutes === 0 ? "À l’instant" : `${minutes} min`}</span>
              </div>
              <ul>
                {ls.map((l) => (
                  <li key={l.id}>
                    <span className="pousse">
                      <b>{l.quantite}</b> × {l.nom}
                      {l.note && <strong className="bloc precision">{l.note}</strong>}
                    </span>
                  </li>
                ))}
              </ul>
              <button className="bouton large" disabled={enCours} onClick={() => changer(bonId, "pret")}>
                C’est prêt
              </button>
            </section>
          );
        })}
      </div>
      {prets.length > 0 && (
        <section className="pile">
          <h2>Prêts, à servir</h2>
          <ul className="liste">
            {prets.map(([bonId, ls]) => (
              <li key={bonId}>
                <div className="pousse">
                  {pour(ls[0]!)}
                  <p className="doux">
                    {ls.map((l) => `${l.quantite} × ${l.nom}`).join(", ")}, commandé à {heure(ls[0]!.le)}
                  </p>
                </div>
                <button className="lien" disabled={enCours} onClick={() => changer(bonId, "prepare")}>
                  Pas encore prêt
                </button>
                <button className="bouton creux" disabled={enCours} onClick={() => changer(bonId, "servi")}>
                  Servi
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** L'écran de la cuisine ne s'éteint pas, si l'appareil le permet. */
function useEcranAllume() {
  useEffect(() => {
    let verrou: WakeLockSentinel | null = null;
    let fini = false;
    const demander = async () => {
      if (document.visibilityState !== "visible") return;
      verrou = (await navigator.wakeLock?.request("screen").catch(() => null)) ?? null;
      if (fini) void verrou?.release();
    };
    void demander();
    document.addEventListener("visibilitychange", demander);
    return () => {
      fini = true;
      document.removeEventListener("visibilitychange", demander);
      void verrou?.release();
    };
  }, []);
}
