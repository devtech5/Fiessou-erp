import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { renderSVG } from "uqr";

import { SANS_MARQUE, type Enseigne } from "@fiessou/noyau";

import { Logo } from "../App.tsx";
import { habiller, lienInvitation, preparerLogo } from "../marque.ts";
import { regler } from "../magasin.ts";
import { bouger } from "../mouvement.tsx";
import { Erreur, useAction, type PropsEcran } from "../outils.tsx";

/** Où était le logo sur l'écran qu'on vient de quitter. */
let quitte: { place: DOMRect; a: number } | null = null;

/** Le logo de l'écran de connexion rejoint l'en-tête : on est entré chez soi. */
function glisser(logo: HTMLElement | null) {
  if (!logo) return;
  const ici = logo.getBoundingClientRect();
  if (quitte && Date.now() - quitte.a < 1500 && ici.width > 0 && quitte.place.width > ici.width) {
    const { left, top, width } = quitte.place;
    logo.style.transformOrigin = "0 0";
    bouger(logo, { transform: `translate(${left - ici.left}px, ${top - ici.top}px) scale(${width / ici.width})` }, { duration: 480 });
  }
  quitte = null;
  return () => {
    quitte = { place: logo.getBoundingClientRect(), a: Date.now() };
  };
}

/** Le logo de l'entreprise, à défaut sa première lettre, à défaut le logo de Fiessou. */
export function Embleme({ enseigne }: { enseigne: Pick<Enseigne, "nom" | "logo" | "couleur"> | null }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => glisser(ref.current), []);
  if (enseigne?.logo) return <img ref={ref as React.RefObject<HTMLImageElement>} className="embleme" src={enseigne.logo} alt="" />;
  if (enseigne?.couleur)
    return (
      <span ref={ref} className="embleme" aria-hidden="true">
        {enseigne.nom.slice(0, 1).toUpperCase()}
      </span>
    );
  return <Logo />;
}

/** Le haut des écrans de connexion : le client est déjà chez lui. */
export function Facade({ enseigne }: { enseigne: Enseigne | null }) {
  if (!enseigne)
    return (
      <header className="entete">
        <div>
          <Logo />
          <strong>Fiessou</strong>
        </div>
      </header>
    );
  return (
    <header className="entete facade">
      <div>
        <Embleme enseigne={enseigne} />
        <strong>{enseigne.nom}</strong>
        {enseigne.slogan && <p>{enseigne.slogan}</p>}
      </div>
    </header>
  );
}
export const Signature = () => <p className="signature">Propulsé par Fiessou</p>;

const PROPOSITIONS = ["#0e5e6b", "#1d4ed8", "#0f766e", "#15803d", "#b91c1c", "#be185d", "#7c3aed", "#b45309", "#1f2937"];

export function MaMarque({ etat, enseigne }: PropsEcran) {
  const e = etat.entreprise!;
  const marque = { ...SANS_MARQUE, ...e.marque };
  const [couleur, definirCouleur] = useState(marque.couleur);
  const [accent, definirAccent] = useState(marque.accent);
  const [slogan, definirSlogan] = useState(marque.slogan ?? "");
  /** `undefined` : le logo ne change pas. */
  const [logo, definirLogo] = useState<string | null | undefined>();
  const [duLogo, definirDuLogo] = useState<string[]>([]);
  const [garde, definirGarde] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const image = logo === undefined ? (enseigne?.logo ?? null) : logo;

  // Tout l'écran montre le choix avant qu'il soit enregistré, et revient en arrière si l'on quitte.
  const actuelle = useRef({ nom: e.nom, couleur: marque.couleur, accent: marque.accent });
  actuelle.current = { nom: e.nom, couleur: marque.couleur, accent: marque.accent };
  useEffect(() => habiller({ nom: e.nom, couleur, accent }), [couleur, accent, e.nom, garde]);
  useEffect(() => () => habiller(actuelle.current), []);

  const changer = (faire: () => void) => {
    definirGarde(false);
    faire();
  };
  return (
    <>
      <form
        className="pile"
        onSubmit={(ev) => {
          ev.preventDefault();
          void lancer(async () => {
            await regler({ slogan, couleur, accent, ...(logo === undefined ? {} : { logo }) });
            definirLogo(undefined);
            definirGarde(true);
          });
        }}
      >
        <div className="serre">
          <h1>Identité visuelle</h1>
          <p className="doux">Vous et votre personnel les verrez partout, dès l’écran de connexion.</p>
        </div>
        <div className="vitrine">
          <Embleme enseigne={{ nom: e.nom, logo: image, couleur }} />
          <strong>{e.nom}</strong>
          {slogan && <p>{slogan}</p>}
        </div>
        <div className="rang">
          <label className="bouton creux">
            {image ? "Changer le logo" : "Ajouter mon logo"}
            <input
              className="cache"
              type="file"
              accept="image/*"
              onChange={(ev) => {
                const fichier = ev.target.files?.[0];
                ev.target.value = "";
                if (!fichier) return;
                void lancer(async () => {
                  const { image: nouvelle, couleurs } = await preparerLogo(fichier);
                  changer(() => {
                    definirLogo(nouvelle);
                    definirDuLogo(couleurs);
                    if (couleurs[0]) definirCouleur(couleurs[0]);
                    definirAccent(couleurs[1] ?? null);
                  });
                });
              }}
            />
          </label>
          {image && (
            <button type="button" className="lien" onClick={() => changer(() => definirLogo(null))}>
              Enlever le logo
            </button>
          )}
        </div>
        <label className="champ">
          Slogan (facultatif)
          <input value={slogan} maxLength={80} onChange={(ev) => changer(() => definirSlogan(ev.target.value))} autoComplete="off" />
        </label>
        <Nuancier
          titre="Couleur principale"
          choix={[...new Set([...duLogo, ...PROPOSITIONS])]}
          valeur={couleur}
          definir={(c) => changer(() => definirCouleur(c))}
        />
        <Nuancier
          titre="Seconde couleur, pour le grand bouton"
          choix={[...new Set([...duLogo, "#f28c28", "#facc15", "#22c55e", "#38bdf8", "#f472b6", "#1f2937"])]}
          valeur={accent}
          definir={(c) => changer(() => definirAccent(c))}
        />
        {duLogo.length > 0 && <p className="doux">Les premières couleurs viennent de votre logo.</p>}
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={enCours}>
          Enregistrer
        </button>
        {garde && <p role="status">C’est enregistré. Vos autres appareils changeront aussi, dès qu’ils auront Internet.</p>}
        {couleur && (
          <button
            type="button"
            className="lien"
            onClick={() =>
              changer(() => {
                definirCouleur(null);
                definirAccent(null);
              })
            }
          >
            Revenir aux couleurs de Fiessou
          </button>
        )}
      </form>
      <Invitation id={e.id} nom={e.nom} />
      <a href="#parametres">Retour aux paramètres</a>
    </>
  );
}

function Nuancier({
  titre,
  choix,
  valeur,
  definir,
}: {
  titre: string;
  choix: string[];
  valeur: string | null;
  definir: (c: string) => void;
}) {
  return (
    <fieldset>
      <legend>
        <h2>{titre}</h2>
      </legend>
      <div className="nuancier">
        {choix.map((c, i) => (
          <button
            key={c}
            type="button"
            style={{ background: c }}
            aria-label={`Couleur ${i + 1}`}
            aria-pressed={valeur === c}
            onClick={() => definir(c)}
          />
        ))}
        <label className="option">
          <input type="color" value={valeur ?? "#0e5e6b"} onChange={(ev) => definir(ev.target.value)} />
          Une autre
        </label>
      </div>
    </fieldset>
  );
}

/** Le lien ouvre l'écran de connexion aux couleurs de la maison. Il ne donne aucun accès à lui seul. */
function Invitation({ id, nom }: { id: string; nom: string }) {
  const [copie, definirCopie] = useState(false);
  const lien = lienInvitation(id);
  const envoyer = async () => {
    const text = `${nom} vous invite. Ouvrez ce lien et entrez avec votre numéro de téléphone : ${lien}`;
    if (navigator.share) return navigator.share({ text }).catch(() => undefined);
    await navigator.clipboard.writeText(text);
    definirCopie(true);
  };
  return (
    <section className="carte pile">
      <div className="serre">
        <h2>Inviter mon personnel</h2>
        <p className="doux">
          Le téléphone s’ouvre directement à vos couleurs. Seules les personnes inscrites dans <a href="#personnel">votre personnel</a>{" "}
          pourront entrer.
        </p>
      </div>
      <div
        className="qr"
        role="img"
        aria-label="Code QR du lien d’invitation"
        dangerouslySetInnerHTML={{ __html: renderSVG(lien, { border: 2 }) }}
      />
      <button className="bouton creux" onClick={() => void envoyer()}>
        {"share" in navigator ? "Envoyer le lien" : "Copier le lien"}
      </button>
      {copie && <p role="status">Le lien est copié. Collez-le dans un message.</p>}
    </section>
  );
}
