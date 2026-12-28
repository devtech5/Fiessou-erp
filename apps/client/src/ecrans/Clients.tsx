import { useEffect, useState, type FormEvent } from "react";

import { formaterF, MOYENS, MOYENS_COMPTOIR, normaliserTelephone, nouvelId, type Client, type Ecriture, type Moyen } from "@fiessou/noyau";

import { lireJournal, noter } from "../magasin.ts";
import { date, entier, Erreur, initiales, sansAccent, telephoneLisible, useAction, type PropsEcran } from "../outils.tsx";
import { ChercherDans, Indicateurs, Tableau, Tete } from "./Page.tsx";

const chercher = (clients: Client[], texte: string) => {
  const mots = sansAccent(texte.trim());
  return clients.filter((c) => sansAccent(c.nom).includes(mots) || c.telephone?.includes(mots.replace(/\s/g, "")));
};

export function lireTelephone(saisie: FormDataEntryValue | null) {
  const texte = String(saisie ?? "").trim();
  if (!texte) return null;
  const numero = normaliserTelephone(texte);
  if (!numero) throw new Error("Donnez un numéro mobile à 10 chiffres, ou laissez vide.");
  return numero;
}

export function Clients({ etat, argument }: PropsEcran) {
  // La recherche de l'accueil ouvre directement une fiche.
  const [choix, definirChoix] = useState<string | null>(argument ?? null);
  const [recherche, definirRecherche] = useState("");
  const client = etat.clients.find((c) => c.id === choix);
  const fermer = () => definirChoix(null);
  if (choix === "nouveau") return <Formulaire client={null} fermer={fermer} />;
  if (client) return <Fiche key={client.id} client={client} entreprise={etat.entreprise!.nom} fermer={fermer} />;

  const du = etat.clients.reduce((s, c) => s + c.du, 0);
  const doivent = etat.clients.filter((c) => c.du > 0).length;
  // Ceux qui doivent de l'argent d'abord, depuis le plus longtemps.
  const ranges = chercher(etat.clients, recherche).sort((a, b) => (a.depuis ?? Infinity) - (b.depuis ?? Infinity) || 0);
  return (
    <>
      <Tete titre="Clients" sous="Fiches, achats et créances">
        <button className="bouton" onClick={() => definirChoix("nouveau")}>
          Ajouter un client
        </button>
      </Tete>
      {etat.clients.length > 0 && (
        <Indicateurs
          liste={[
            { nom: "Clients", valeur: etat.clients.length },
            {
              nom: "Créances en cours",
              valeur: formaterF(du),
              detail: doivent > 0 ? `${doivent} ${doivent > 1 ? "clients doivent" : "client doit"}` : "Rien à recouvrer",
              ton: du > 0 ? "alerte" : "bien",
            },
          ]}
        />
      )}
      {etat.clients.length > 6 && <ChercherDans titre="Nom ou téléphone" valeur={recherche} changer={definirRecherche} />}
      {etat.clients.length === 0 ? (
        <p className="doux">Ajoutez ici les clients qui achètent souvent, ou à crédit.</p>
      ) : ranges.length === 0 ? (
        <p className="doux">Aucun client ne porte ce nom.</p>
      ) : (
        <Tableau
          lignes={ranges}
          cle={(c) => c.id}
          aller={(c) => () => definirChoix(c.id)}
          colonnes={[
            { titre: "Client", rendu: (c) => c.nom },
            { titre: "Téléphone", rendu: (c) => c.telephone && telephoneLisible(c.telephone), genre: "court" },
            { titre: "Créance", rendu: (c) => c.depuis && `Depuis le ${date(c.depuis)}` },
            { titre: "Doit", rendu: (c) => c.du > 0 && formaterF(c.du), genre: "montant" },
          ]}
        />
      )}
    </>
  );
}

function Fiche({ client, entreprise, fermer }: { client: Client; entreprise: string; fermer: () => void }) {
  const [modifie, definirModifie] = useState(false);
  const [historique, definirHistorique] = useState<Ecriture[]>([]);
  useEffect(() => {
    let present = true;
    void lireJournal({ clientId: client.id }).then((j) => present && definirHistorique(j));
    return () => void (present = false);
  }, [client]);
  if (modifie) return <Formulaire client={client} fermer={() => definirModifie(false)} />;

  const rappel = `Bonjour ${client.nom}, petit rappel de ${entreprise} : il reste ${formaterF(client.du)} à payer. Merci.`;
  const achats = historique.filter((e) => e.genre === "vente" || e.genre === "credit");
  return (
    <>
      <button className="retour" onClick={fermer}>
        Retour
      </button>
      <div className="tete-page">
        <div className="rang">
          <span className="rond carre" aria-hidden="true">
            {initiales(client.nom)}
          </span>
          <div>
            <h1>{client.nom}</h1>
            <p className="doux">{client.telephone ? telephoneLisible(client.telephone) : "Sans numéro"}</p>
          </div>
        </div>
        <div className="gestes-page">
          <button className="bouton creux" onClick={() => definirModifie(true)}>
            Modifier
          </button>
          {client.telephone && (
            <a className="bouton creux" href={`tel:${client.telephone}`}>
              Appeler
            </a>
          )}
          {client.telephone && client.du > 0 && (
            <a className="bouton creux" href={`https://wa.me/${client.telephone.slice(1)}?text=${encodeURIComponent(rappel)}`} target="_blank" rel="noreferrer">
              Relancer sur WhatsApp
            </a>
          )}
        </div>
      </div>
      <Indicateurs
        liste={[
          {
            nom: "Doit",
            valeur: formaterF(client.du),
            detail: client.depuis ? `Depuis le ${date(client.depuis)}` : "À jour",
            ton: client.du > 0 ? "danger" : "bien",
          },
          { nom: "Achats", valeur: formaterF(achats.reduce((s, e) => s + e.montant, 0)), detail: `${achats.length} au total` },
        ]}
      />
      <div className="cote-a-cote">
        <section className="pile">
          <h2>Historique des achats</h2>
          {historique.length === 0 ? (
            <p className="doux">Aucun achat à son nom.</p>
          ) : (
            <Tableau
              lignes={historique.slice(0, 50)}
              cle={(e) => e.id}
              colonnes={[
                { titre: "Opération", rendu: (e) => e.libelle },
                { titre: "Date", rendu: (e) => date(e.le), genre: "court" },
                { titre: "Règlement", rendu: (e) => (e.genre === "credit" ? "à crédit" : e.moyen) },
                { titre: "Montant", rendu: (e) => formaterF(e.montant), genre: "montant" },
              ]}
            />
          )}
        </section>
        {client.du > 0 && (
          <section className="carte">
            <Paiement key={client.du} client={client} />
          </section>
        )}
      </div>
    </>
  );
}

function Paiement({ client }: { client: Client }) {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const moyen = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as Moyen;
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (montant === 0 || montant > client.du) throw new Error(`Tapez un montant entre 1 F et ${formaterF(client.du)}.`);
          await noter("credit.regle", { client: { id: client.id, nom: client.nom }, montant, moyen });
        });
      }}
    >
      <h2>Nouveau règlement</h2>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" defaultValue={client.du} required />
      </label>
      <Erreur texte={erreur} />
      <Moyens occupe={enCours} />
    </form>
  );
}

/** Un bouton par moyen de paiement : choisir enregistre. */
export const Moyens = ({ occupe, choix = MOYENS_COMPTOIR }: { occupe: boolean; choix?: Moyen[] }) => (
  <div className="choix">
    {choix.map((m) => (
      <button key={m} value={m} className={m === "especes" ? "plein" : ""} disabled={occupe}>
        {MOYENS[m]}
      </button>
    ))}
  </div>
);

function Formulaire({ client, fermer }: { client: Client | null; fermer: () => void }) {
  const { enCours, erreur, lancer } = useAction();
  const enregistrer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const retire = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "retirer";
    void lancer(async () => {
      await noter("client.enregistre", {
        clientId: client?.id ?? nouvelId(),
        nom: String(f.get("nom")),
        telephone: lireTelephone(f.get("telephone")),
        retire,
      });
      fermer();
    });
  };
  return (
    <form className="pile" onSubmit={enregistrer}>
      <button type="button" className="retour" onClick={fermer}>
        Retour
      </button>
      <h1>{client?.nom ?? "Nouveau client"}</h1>
      <ChampsClient client={client} />
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      {client && client.du === 0 && (
        <button className="lien" value="retirer" disabled={enCours}>
          Retirer ce client
        </button>
      )}
    </form>
  );
}

const ChampsClient = ({ client }: { client: Client | null }) => (
  <>
    <label className="champ">
      Nom du client
      <input name="nom" required pattern=".*\S.*" maxLength={160} defaultValue={client?.nom} autoComplete="off" />
    </label>
    <label className="champ">
      Téléphone (facultatif)
      <input name="telephone" type="tel" inputMode="tel" defaultValue={client?.telephone ?? ""} autoComplete="off" />
    </label>
  </>
);

/** Pendant une vente à crédit : on touche un client connu, ou on l'ajoute sans quitter la vente. */
export function ChoixClient({
  clients,
  occupe,
  choisir,
}: {
  clients: Client[];
  occupe: boolean;
  choisir: (client: { id: string; nom: string }) => void;
}) {
  const [nouveau, definirNouveau] = useState(clients.length === 0);
  const [recherche, definirRecherche] = useState("");
  const { enCours, erreur, lancer } = useAction();
  if (nouveau) {
    return (
      <form
        className="pile"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void lancer(async () => {
            const [id, nom, telephone] = [nouvelId(), String(f.get("nom")).trim(), lireTelephone(f.get("telephone"))];
            await noter("client.enregistre", { clientId: id, nom, telephone, retire: false });
            definirNouveau(false);
            choisir({ id, nom });
          });
        }}
      >
        <ChampsClient client={null} />
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={occupe || enCours}>
          Enregistrer le crédit
        </button>
        {clients.length > 0 && (
          <button type="button" className="lien" onClick={() => definirNouveau(false)}>
            Choisir un client connu
          </button>
        )}
      </form>
    );
  }
  return (
    <>
      <button className="bouton creux large" onClick={() => definirNouveau(true)}>
        Nouveau client
      </button>
      {clients.length > 6 && (
        <ChercherDans titre="Nom ou téléphone" valeur={recherche} changer={definirRecherche} />
      )}
      <div className="choix un">
        {chercher(clients, recherche).map((c) => (
          <button key={c.id} disabled={occupe} onClick={() => choisir({ id: c.id, nom: c.nom })}>
            {c.nom}
            {c.du > 0 && <span className="doux">Solde dû : {formaterF(c.du)}</span>}
          </button>
        ))}
      </div>
    </>
  );
}
