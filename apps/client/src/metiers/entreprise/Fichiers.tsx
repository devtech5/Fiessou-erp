import { nomDeFiche, registreDe, tailleLisible, TYPES_FICHIER, type Fichier } from "@fiessou/noyau";

import { adresseFichier, deposerFichier } from "../../magasin.ts";
import { date, type PropsEcran } from "../../outils.tsx";
import { estOuvert } from "./champs.tsx";
import { PasOuvert } from "./commun.tsx";
import { adresseDe, ecranRegistre } from "./Registre.tsx";

const ACCEPTES = Object.keys(TYPES_FICHIER)
  .map((x) => `.${x}`)
  .join(",");

export const LienFichier = ({ fichier: f }: { fichier: Fichier }) => (
  <a className="fichier" href={adresseFichier(f.id)} target="_blank" rel="noreferrer">
    <b>{f.nom}</b>
    <span className="doux">{tailleLisible(f.taille)}</span>
  </a>
);

/** Envoie le fichier dès qu'il est choisi, puis le remet à qui l'a demandé. */
export function BoutonFichier({
  texte,
  occupe,
  lancer,
  recu,
}: {
  texte: string;
  occupe: boolean;
  lancer: (action: () => Promise<unknown>) => Promise<void>;
  recu: (f: Fichier) => unknown;
}) {
  return (
    <label className="bouton creux">
      {occupe ? "Envoi…" : texte}
      <input
        className="cache"
        type="file"
        accept={ACCEPTES}
        disabled={occupe}
        onChange={(ev) => {
          const choisi = ev.target.files?.[0];
          ev.target.value = "";
          if (choisi) void lancer(async () => recu(await deposerFichier(choisi)));
        }}
      />
    </label>
  );
}

const Documents = ecranRegistre("fichiers");

/** Les documents suivis, et tout ce qui a été joint ailleurs, retrouvé au même endroit. */
export function Fichiers(props: PropsEcran) {
  const { etat, argument = "fichiers" } = props;
  const e = etat.entreprise!;
  const joints = etat.fiches
    .filter((f) => estOuvert(e, f))
    .flatMap((f) => f.fichiers.map((x) => ({ ...x, fiche: f })))
    .sort((a, b) => (b.le ?? 0) - (a.le ?? 0));
  if (argument !== "fichiers" && argument !== "joints" && !argument.startsWith("liste")) return <Documents {...props} />;
  if (!estOuvert(e, { registre: "dossiers" })) return <PasOuvert />;
  const onglets = (
    <nav className="pastilles" aria-label="Fichiers">
      <a href="#fichiers" aria-current={argument === "joints" ? undefined : "page"}>
        Documents suivis
      </a>
      <a href="#fichiers-joints" aria-current={argument === "joints" ? "page" : undefined}>
        Pièces jointes ({joints.length})
      </a>
    </nav>
  );
  if (argument !== "joints")
    return (
      <>
        {onglets}
        <Documents {...props} />
      </>
    );
  return (
    <>
      {onglets}
      <h1>Pièces jointes</h1>
      {joints.length === 0 && <p className="doux">Les fichiers joints à vos fiches s’afficheront ici.</p>}
      <ul className="liste">
        {joints.map((x) => (
          <li key={x.id} className="serre">
            <LienFichier fichier={x} />
            <p className="doux">
              {registreDe(x.fiche.registre)!.nom}, <a href={adresseDe(x.fiche)}>{nomDeFiche(x.fiche)}</a>
              {x.le && `, le ${date(x.le)}`}
              {x.auteur && ` par ${x.auteur}`}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
