import { useEffect, useState } from "react";

import { api, SessionFinie, type MessageEssai, type Personnage } from "../api.ts";
import { fermerEssai, ouvrirEssai } from "../demo.ts";
import { actualiserCompte, quitterPersonnage, useVue } from "../magasin.ts";
import { Icone } from "../icones.tsx";
import { Erreur, grouper, useAction } from "../outils.tsx";
import { Formulaire, RetourAuSite } from "./Acces.tsx";
import { Facade } from "./Enseigne.tsx";

/** L'entrée de la démonstration : un code, puis la personne dont on prend la place. */
export function Demo() {
  /** Null : le code n'a pas encore été donné. */
  const [personnages, definirPersonnages] = useState<Personnage[] | null | undefined>();
  const [aZero, definirAZero] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const lire = async () => {
    try {
      definirPersonnages(await api.demo.personnages());
    } catch (e) {
      if (!(e instanceof SessionFinie)) throw e;
      definirPersonnages(null);
    }
  };
  useEffect(() => void lancer(lire), []);
  return (
    <div className={personnages ? "connexion vaste" : "connexion"}>
      <Facade enseigne={null} />
      <main className="pile">
        {personnages === null && (
          <Formulaire
            titre="Démonstration de Fiessou"
            aide="Les entreprises et les personnes que vous allez voir sont inventées."
            bouton="Entrer"
            action={async (champ) => {
              await api.demo.code(champ("code"));
              await lire();
            }}
          >
            <label className="champ">
              Code de la démonstration
              <input name="code" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
            </label>
          </Formulaire>
        )}
        {personnages === null && <RetourAuSite />}
        <Erreur texte={erreur} />
        {personnages === undefined && erreur && (
          <button className="bouton" onClick={() => void lancer(lire)}>
            Réessayer
          </button>
        )}
        {personnages && (
          <>
            <div className="serre">
              <h1>Qui êtes-vous ?</h1>
              <p className="doux">Chaque personne voit un écran différent, selon son rôle. Tout est inventé : essayez librement.</p>
            </div>
            {grouper(personnages, (p) => p.entreprise).map(([entreprise, liste]) => (
              <section key={entreprise} className="pile">
                <h2>{entreprise}</h2>
                <div className="choix">
                  {liste.map((p) => (
                    <button
                      key={p.cle}
                      disabled={enCours}
                      onClick={() =>
                        void lancer(async () => {
                          await api.demo.entrer(p.cle);
                          await actualiserCompte();
                        })
                      }
                    >
                      {p.role}
                      <span className="doux">{p.nom}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
            <section className="pile">
              <h2>Nouveau client</h2>
              <p className="doux serre">
                Essayez l’inscription, le double facteur, l’achat et l’activation d’une licence. Rien n’est envoyé ni payé : les codes
                s’affichent en haut de l’écran. Inventez l’e-mail et le numéro, car ces comptes s’effacent chaque nuit.
              </p>
              <button
                className="bouton large"
                disabled={enCours}
                onClick={() =>
                  void lancer(async () => {
                    await api.demo.essayer();
                    ouvrirEssai();
                  })
                }
              >
                Essayer l’inscription
              </button>
            </section>
            {aZero ? (
              <div className="message">
                <p>Tout ce qui a été saisi dans la démonstration sera effacé, sur tous les appareils.</p>
                <button
                  className="bouton creux"
                  disabled={enCours}
                  onClick={() =>
                    void lancer(async () => {
                      await api.demo.remettreAZero();
                      await lire();
                      definirAZero(false);
                    })
                  }
                >
                  {enCours ? "Un instant…" : "Oui, remettre à zéro"}
                </button>
                <button className="lien" onClick={() => definirAZero(false)}>
                  Non, garder
                </button>
              </div>
            ) : (
              <button className="lien" onClick={() => definirAZero(true)}>
                Remettre les exemples à zéro
              </button>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/** Dans l'en-tête : changer de personne sans chercher la déconnexion. */
export function ChangerDePersonnage({ classe = "personnage" }: { classe?: string }) {
  const { sessionFinie } = useVue();
  const { enCours, lancer } = useAction();
  // Après une remise à zéro, cette session n'existe plus : on revient au choix.
  useEffect(() => {
    if (sessionFinie) void quitterPersonnage();
  }, [sessionFinie]);
  return (
    <button className={classe} disabled={enCours} onClick={() => void lancer(quitterPersonnage)}>
      {classe === "entree" && <Icone nom="echange" />}
      Changer de rôle
    </button>
  );
}

/** Pendant l'essai : les messages que le visiteur aurait reçus, et la sortie. */
export function BandeauEssai() {
  const [messages, definirMessages] = useState<MessageEssai[]>([]);
  const { enCours, lancer } = useAction();
  useEffect(() => {
    const lire = async () => {
      if (document.hidden) return;
      try {
        definirMessages(await api.demo.messages());
      } catch (e) {
        // La démonstration a redémarré : le code d'entrée est redemandé.
        if (e instanceof SessionFinie) fermerEssai();
      }
    };
    void lire();
    const rythme = setInterval(() => void lire(), 2000);
    return () => clearInterval(rythme);
  }, []);
  const [dernier, ...avant] = messages;
  return (
    <aside className="essai" aria-live="polite">
      <div>
        <strong>Essai, rien n’est envoyé</strong>
        <button
          className="lien"
          disabled={enCours}
          onClick={() =>
            void lancer(async () => {
              await quitterPersonnage();
              fermerEssai();
            })
          }
        >
          Quitter l’essai
        </button>
      </div>
      {dernier && <Recu message={dernier} />}
      {avant.length > 0 && (
        <details>
          <summary>Messages précédents</summary>
          {avant.map((m) => (
            <Recu key={m.id} message={m} />
          ))}
        </details>
      )}
    </aside>
  );
}

const Recu = ({ message }: { message: MessageEssai }) => (
  <p>
    <b>{message.pour}</b>
    <br />
    {message.texte}
  </p>
);
