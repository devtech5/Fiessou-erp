import { useState } from "react";

import type { Compte } from "@fiessou/noyau";

import { Logo } from "../App.tsx";
import { deverrouiller } from "../magasin.ts";
import { Erreur, useAction } from "../outils.tsx";
import { choisirCode, codeBloque, oublierVerrou, verifierCode } from "../verrou.ts";
import { Connexion } from "./Acces.tsx";

export function Verrou({ compte }: { compte: Compte }) {
  const [oubli, definirOubli] = useState(codeBloque);
  const { enCours, erreur, lancer } = useAction();
  return (
    <>
      <header className="entete">
        <div>
          <Logo />
          <strong>{compte.nom}</strong>
        </div>
      </header>
      <main className="pile">
        {oubli ? (
          <>
            {codeBloque() && <p className="message">Trop d’erreurs. Connectez-vous de nouveau, puis choisissez un autre code.</p>}
            <Connexion
              reussi={() => {
                oublierVerrou();
                deverrouiller();
              }}
            />
            {!codeBloque() && (
              <button className="lien" onClick={() => definirOubli(false)}>
                Retour
              </button>
            )}
          </>
        ) : (
          <form
            className="pile"
            onSubmit={(e) => {
              e.preventDefault();
              const formulaire = e.currentTarget;
              const code = String(new FormData(formulaire).get("code"));
              void lancer(async () => {
                if (await verifierCode(code)) return deverrouiller();
                formulaire.reset();
                if (codeBloque()) definirOubli(true);
                else throw new Error("Ce n’est pas le bon code.");
              });
            }}
          >
            <h1>Tapez votre code</h1>
            <ChampCourt nom="code" titre="Code à 4 chiffres" />
            <Erreur texte={erreur} />
            <button className="bouton large" disabled={enCours}>
              Ouvrir
            </button>
            <button type="button" className="lien" onClick={() => definirOubli(true)}>
              Code oublié
            </button>
          </form>
        )}
      </main>
    </>
  );
}

const ChampCourt = ({ nom, titre }: { nom: string; titre: string }) => (
  <label className="champ">
    {titre}
    <input
      className="montant court"
      name={nom}
      type="password"
      inputMode="numeric"
      pattern="[0-9]{4}"
      maxLength={4}
      required
      autoComplete="off"
      autoFocus={nom === "code"}
    />
  </label>
);

export function NouveauCode({ fini }: { fini: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          if (f.get("code") !== f.get("encore")) throw new Error("Les deux codes sont différents. Retapez-les.");
          await choisirCode(String(f.get("code")));
          fini();
        });
      }}
    >
      <div className="serre">
        <h1>Choisissez un code court</h1>
        <p className="doux">
          Il ferme Fiessou quand vous posez votre téléphone, même sans Internet. Il est demandé après 5 minutes sans toucher l’écran.
        </p>
      </div>
      <ChampCourt nom="code" titre="Code à 4 chiffres" />
      <ChampCourt nom="encore" titre="Tapez-le encore une fois" />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Garder ce code
      </button>
    </form>
  );
}
