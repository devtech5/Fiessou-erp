import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { dessinerPlan, FORMES, nouvelId, type Forme, type TableSalle, type Zone } from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { hauteurSalle, Onglets, sallesDe, TAILLES_TABLE, TableVue } from "./TableVue.tsx";

const enregistrer = (tables: TableSalle[], retire = false) =>
  noterTout(tables.map(({ id, ...t }) => ({ type: "table.enregistree" as const, corps: { tableId: id, ...t, retire } })));

export function Plan({ etat }: PropsEcran) {
  const { tables, lignes } = etat.restaurant!;
  const [refaire, definirRefaire] = useState(false);
  if (tables.length === 0 || refaire)
    return <Questions anciennes={tables} occupee={lignes.some((l) => l.tableId)} fini={() => definirRefaire(false)} />;
  return <Dessin tables={tables} occupees={new Set(lignes.map((l) => l.tableId))} refaire={() => definirRefaire(true)} />;
}

function Questions({ anciennes, occupee, fini }: { anciennes: TableSalle[]; occupee: boolean; fini: () => void }) {
  const [zones, definirZones] = useState([nouvelId()]);
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile etroit"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          if (occupee) throw new Error("Des tables ont une commande en cours. Encaissez-les avant de refaire le plan.");
          const lues: Zone[] = zones.map((z) => ({
            nom: String(f.get(`nom-${z}`)).trim(),
            tables: entier(f.get(`tables-${z}`)),
            places: entier(f.get(`places-${z}`)),
          }));
          for (const z of lues) {
            if (z.tables < 1 || z.tables > 40) throw new Error(`${z.nom} : donnez entre 1 et 40 tables.`);
            if (z.places < 1 || z.places > 30) throw new Error(`${z.nom} : donnez entre 1 et 30 chaises par table.`);
          }
          if (new Set(lues.map((z) => z.nom)).size < lues.length) throw new Error("Deux endroits portent le même nom.");
          if (anciennes.length > 0) await enregistrer(anciennes, true);
          await enregistrer(dessinerPlan(lues).map((t) => ({ id: nouvelId(), ...t })));
          fini();
        });
      }}
    >
      <div className="serre">
        <h1>Décrivez votre salle</h1>
        <p className="doux">Nous dessinons le plan. Vous pourrez ensuite déplacer chaque table et changer ses chaises.</p>
      </div>
      {zones.map((z, i) => (
        <fieldset key={z} className="carte pile">
          <legend>
            <h2>{i === 0 ? "Où sont vos tables ?" : "Un autre endroit"}</h2>
          </legend>
          <label className="champ">
            Nom de cet endroit
            <input
              name={`nom-${z}`}
              required
              pattern=".*\S.*"
              maxLength={40}
              defaultValue={i === 0 ? "Salle" : i === 1 ? "Terrasse" : ""}
            />
          </label>
          <div className="deux">
            <label className="champ">
              Combien de tables ?
              <input name={`tables-${z}`} required inputMode="numeric" autoComplete="off" />
            </label>
            <label className="champ">
              Chaises par table ?
              <input name={`places-${z}`} required inputMode="numeric" autoComplete="off" defaultValue={4} />
            </label>
          </div>
          {zones.length > 1 && (
            <button type="button" className="lien" onClick={() => definirZones(zones.filter((x) => x !== z))}>
              Enlever cet endroit
            </button>
          )}
        </fieldset>
      ))}
      {zones.length < 5 && (
        <button type="button" className="bouton creux" onClick={() => definirZones([...zones, nouvelId()])}>
          Ajouter une terrasse, un étage…
        </button>
      )}
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Dessiner le plan
      </button>
      {anciennes.length > 0 && (
        <button type="button" className="lien" onClick={fini}>
          Garder le plan actuel
        </button>
      )}
    </form>
  );
}

const PAS = 20;
const caler = (v: number) => Math.round(v / PAS) * PAS;
function borner(t: TableSalle, x: number, y: number) {
  const [l, h] = TAILLES_TABLE[t.forme];
  return { ...t, x: Math.min(1000 - l / 2, Math.max(l / 2, caler(x))), y: Math.min(3800, Math.max(h / 2, caler(y))) };
}

function Dessin({ tables, occupees, refaire }: { tables: TableSalle[]; occupees: Set<string | null>; refaire: () => void }) {
  const salles = sallesDe(tables);
  const [voulue, definirSalle] = useState(salles[0]!);
  const salle = salles.includes(voulue) ? voulue : salles[0]!;
  const [choisie, definirChoisie] = useState<string | null>(null);
  /** La table qu'on déplace, tant que le doigt n'est pas levé. */
  const [tiree, definirTiree] = useState<TableSalle | null>(null);
  const sol = useRef<HTMLDivElement>(null);
  const { erreur, lancer } = useAction();
  const ici = tables.filter((t) => t.salle === salle).map((t) => (t.id === tiree?.id ? tiree : t));
  const hauteur = hauteurSalle(ici) + 200;
  const table = tables.find((t) => t.id === choisie && t.salle === salle);
  const garder = (t: TableSalle) => void lancer(() => enregistrer([t]));

  const tirer = (t: TableSalle) => (e: PointerEvent<HTMLButtonElement>) => {
    const cadre = sol.current!.getBoundingClientRect();
    const echelle = 1000 / cadre.width;
    const [dx, dy] = [e.clientX, e.clientY];
    const bouton = e.currentTarget;
    bouton.setPointerCapture(e.pointerId);
    let derniere = t;
    const bouger = (m: globalThis.PointerEvent) => {
      derniere = borner(t, t.x + (m.clientX - dx) * echelle, t.y + (m.clientY - dy) * echelle);
      definirTiree(derniere);
    };
    const lacher = () => {
      bouton.removeEventListener("pointermove", bouger);
      bouton.removeEventListener("pointerup", lacher);
      bouton.removeEventListener("pointercancel", lacher);
      const bouge = derniere.x !== t.x || derniere.y !== t.y;
      // Glisser déplace, toucher ouvre les réglages.
      definirChoisie((avant) => (bouge && avant !== t.id ? null : t.id));
      void lancer(async () => {
        if (bouge) await enregistrer([derniere]);
        definirTiree(null);
      });
    };
    bouton.addEventListener("pointermove", bouger);
    bouton.addEventListener("pointerup", lacher);
    bouton.addEventListener("pointercancel", lacher);
  };
  const auClavier = (t: TableSalle) => (e: KeyboardEvent) => {
    const pas: Record<string, [number, number]> = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] };
    const [x, y] = pas[e.key] ?? [0, 0];
    if (x === 0 && y === 0) return;
    e.preventDefault();
    garder(borner(t, t.x + x, t.y + y));
  };
  const ajouter = () => {
    const numeros = tables.map((t) => Number(t.nom)).filter(Number.isFinite);
    const id = nouvelId();
    const bas = Math.max(0, ...ici.map((t) => t.y));
    garder(
      borner(
        { id, nom: String(Math.max(0, ...numeros) + 1), salle, places: 4, forme: "carree", x: 0, y: 0 },
        500,
        bas === 0 ? 170 : bas + 260,
      ),
    );
    definirChoisie(id);
  };

  return (
    <>
      <div className="entre">
        <div className="serre">
          <h1>Le plan de la salle</h1>
          <p className="doux">Glissez une table pour la déplacer. Touchez-la pour la changer.</p>
        </div>
        <a className="bouton" href="#salle">
          C’est bon
        </a>
      </div>
      <Onglets noms={salles} actif={salle} choisir={definirSalle} titre="Salles" />
      <Erreur texte={erreur} />
      <div className="salle edition" ref={sol} style={{ aspectRatio: `1000 / ${hauteur}` }}>
        {ici.map((t) => (
          <TableVue
            key={t.id}
            table={t}
            hauteur={hauteur}
            aria-pressed={t.id === choisie}
            onPointerDown={tirer(t)}
            onKeyDown={auClavier(t)}
            onClick={(e) => e.detail === 0 && definirChoisie(t.id)}
          />
        ))}
      </div>
      {table && (
        <Reglage
          key={table.id}
          table={table}
          occupee={occupees.has(table.id)}
          garder={garder}
          retirer={() => void lancer(() => enregistrer([table], true))}
          fermer={() => definirChoisie(null)}
        />
      )}
      <div className="rang">
        <button className="bouton creux pousse" onClick={ajouter}>
          Ajouter une table
        </button>
        <button className="bouton creux pousse" onClick={refaire}>
          Recommencer le plan
        </button>
      </div>
    </>
  );
}

function Reglage({
  table,
  occupee,
  garder,
  retirer,
  fermer,
}: {
  table: TableSalle;
  occupee: boolean;
  garder: (t: TableSalle) => void;
  retirer: () => void;
  fermer: () => void;
}) {
  return (
    <section className="carte pile reglage">
      <div className="entre">
        <h2>Table {table.nom}</h2>
        <button className="lien" onClick={fermer}>
          Fermer
        </button>
      </div>
      <div className="deux">
        <label className="champ">
          Nom ou numéro
          <input
            defaultValue={table.nom}
            maxLength={20}
            onBlur={(e) => {
              const nom = e.target.value.trim();
              if (nom && nom !== table.nom) garder({ ...table, nom });
            }}
          />
        </label>
        <div className="champ">
          <span id="chaises">Chaises</span>
          <div className="compteur" role="group" aria-labelledby="chaises">
            <button
              aria-label="Une chaise de moins"
              disabled={table.places <= 1}
              onClick={() => garder({ ...table, places: table.places - 1 })}
            >
              −
            </button>
            <output>{table.places}</output>
            <button
              aria-label="Une chaise de plus"
              disabled={table.places >= 30}
              onClick={() => garder({ ...table, places: table.places + 1 })}
            >
              +
            </button>
          </div>
        </div>
      </div>
      <div className="onglets" role="group" aria-label="Forme">
        {(Object.keys(FORMES) as Forme[]).map((forme) => (
          <button key={forme} aria-pressed={table.forme === forme} onClick={() => garder(borner({ ...table, forme }, table.x, table.y))}>
            {FORMES[forme]}
          </button>
        ))}
      </div>
      {occupee ? (
        <p className="doux">Cette table a une commande en cours : elle ne peut pas être enlevée.</p>
      ) : (
        <button className="lien" onClick={retirer}>
          Enlever cette table
        </button>
      )}
    </section>
  );
}
