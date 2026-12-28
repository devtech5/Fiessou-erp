import { useState } from "react";

import { formaterF, modulesPour, nomDeFiche, parGroupe, registreDe, type Entreprise, type Etat } from "@fiessou/noyau";

import { habitudes } from "../habitudes.ts";
import { DESSINS, Icone, IconeModule, type Trait } from "../icones.tsx";
import { alertes } from "../metiers/entreprise/alertes.ts";
import { adresseDe } from "../metiers/entreprise/Registre.tsx";
import { sansAccent } from "../outils.tsx";
import { TitreCarte } from "./Page.tsx";

/** Assez de modules pour les ranger par familles : l'accueil ne les répète pas, le menu les montre. */
export const nombreux = (e: Entreprise) => parGroupe(modulesPour(e))[0]?.groupe != null;

export const Ligne = ({ cle, adresse, nom, texte, presse = false }: { cle: string; adresse: string; nom: string; texte?: string; presse?: boolean }) => (
  <a href={adresse} className={presse ? "presse" : ""}>
    <IconeModule cle={cle} />
    <span>
      <strong>{nom}</strong>
      {texte && <span className="doux">{texte}</span>}
    </span>
    <Icone nom="chevron" />
  </a>
);

/** Ce qui attend quelqu'un, module par module. */
export function LignesASuivre({ etat, sauf = [] }: { etat: Etat; sauf?: string[] }) {
  const textes = alertes(etat);
  const suivis = modulesPour(etat.entreprise!).filter((m) => textes[m.cle] && !sauf.includes(m.cle));
  const [tout, definirTout] = useState(false);
  const montres = tout ? suivis : suivis.slice(0, 5);
  if (suivis.length === 0) return <p className="doux">Rien ne presse. Les échéances proches et les messages s’afficheront ici.</p>;
  return (
    <>
      <div className="lignes">
        {montres.map((m) => (
          <Ligne key={m.cle} cle={m.cle} adresse={`#${m.cle}`} nom={m.nom} texte={textes[m.cle]} presse />
        ))}
      </div>
      {suivis.length > montres.length && (
        <button className="lien" onClick={() => definirTout(true)}>
          Voir les {suivis.length - montres.length} autres
        </button>
      )}
    </>
  );
}

export const ASuivre = (props: { etat: Etat; sauf?: string[] }) => (
  <section className="carte">
    <TitreCarte dessin="horloge" titre="À suivre" />
    <LignesASuivre {...props} />
  </section>
);

/** Des gestes ou des modules à portée de pouce. */
export const Raccourcis = ({ liste, nom }: { liste: { nom: string; adresse: string; dessin: Trait }[]; nom: string }) => (
  <nav className="raccourcis" aria-label={nom}>
    {liste.map((r) => (
      <a key={r.adresse} href={`#${r.adresse}`}>
        <span>
          <Icone nom={r.dessin} />
        </span>
        {r.nom}
      </a>
    ))}
  </nav>
);

/** Les modules que cette personne ouvre le plus. */
export const Habitudes = ({ etat, compteId }: { etat: Etat; compteId: string }) => (
  <section className="carte">
    <TitreCarte dessin="courbe" titre="Vos habitudes" />
    <Raccourcis
      nom="Vos habitudes"
      liste={habitudes(etat.entreprise!.id, compteId, modulesPour(etat.entreprise!))
        .slice(0, 4)
        .map((m) => ({ nom: m.nom, adresse: m.cle, dessin: DESSINS[m.cle] ?? "dossier" }))}
    />
  </section>
);

export const Essentiel = ({ etat, compteId }: { etat: Etat; compteId: string }) => (
  <div className="cote-a-cote">
    <ASuivre etat={etat} />
    <Habitudes etat={etat} compteId={compteId} />
  </div>
);

interface Trouve {
  id: string;
  cle: string;
  adresse: string;
  nom: string;
  texte: string;
}

function trouver(etat: Etat, texte: string): Trouve[] {
  const mots = sansAccent(texte).split(/\s+/).filter(Boolean);
  const numero = texte.replace(/\s/g, "");
  const va = (...champs: (string | null | undefined)[]) => {
    const lu = sansAccent(champs.filter(Boolean).join(" "));
    return mots.every((m) => lu.includes(m));
  };
  const modules = modulesPour(etat.entreprise!);
  const ouvre = new Map(modules.map((m) => [m.cle, m.nom]));
  return [
    ...modules
      .filter((m) => va(m.nom, m.definition))
      // Le mot cherché dans le nom passe avant le même mot dans l'explication.
      .sort((a, b) => Number(va(b.nom)) - Number(va(a.nom)))
      .map((m) => ({ id: m.cle, cle: m.cle, adresse: `#${m.cle}`, nom: m.nom, texte: m.definition }))
      .slice(0, 4),
    ...(ouvre.has("clients") ? etat.clients : [])
      .filter((c) => va(c.nom) || (/^\+?\d{4,}$/.test(numero) && c.telephone?.includes(numero)))
      .map((c) => ({ id: c.id, cle: "clients", adresse: `#clients-${c.id}`, nom: c.nom, texte: c.du > 0 ? `Client, doit ${formaterF(c.du)}` : "Client" }))
      .slice(0, 4),
    ...(ouvre.has("factures") ? etat.pieces : [])
      .filter((p) => va(p.numero, p.client.nom))
      .map((p) => ({ id: p.id, cle: "factures", adresse: `#piece-${p.id}`, nom: p.numero ?? "Sans numéro", texte: p.client.nom }))
      .slice(0, 4),
    ...etat.fiches
      .filter((f) => ouvre.has(registreDe(f.registre)!.module) && va(f.numero, nomDeFiche(f)))
      .map((f) => {
        const { module } = registreDe(f.registre)!;
        return { id: f.id, cle: module, adresse: adresseDe(f), nom: nomDeFiche(f), texte: [ouvre.get(module), f.numero].filter(Boolean).join(", ") };
      })
      .slice(0, 6),
  ];
}

/** Un seul champ pour retrouver un module, un client ou un document, même hors ligne. */
export function Recherche({ etat }: { etat: Etat }) {
  const [texte, definir] = useState("");
  const trouves = texte.trim().length > 1 ? trouver(etat, texte.trim()) : null;
  return (
    <form
      role="search"
      className="recherche"
      onSubmit={(e) => {
        e.preventDefault();
        if (trouves?.[0]) location.hash = trouves[0].adresse;
      }}
      onKeyDown={(e) => e.key === "Escape" && definir("")}
    >
      <label>
        <Icone nom="loupe" />
        <span className="muet">Chercher un module, un client, un document</span>
        <input
          type="search"
          placeholder="Module, client, document"
          value={texte}
          onChange={(e) => definir(e.target.value)}
          autoComplete="off"
          enterKeyHint="go"
        />
      </label>
      {trouves && (
        <div className="trouves" role="status">
          {trouves.length === 0 && <p className="doux">Rien ne porte ce nom.</p>}
          <div className="lignes">
            {trouves.map((t) => (
              <Ligne key={`${t.cle} ${t.id}`} {...t} />
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
