import { useState } from "react";

import {
  ajouterJours,
  formaterF,
  jourLong,
  MENTION_FACTURE,
  nomComplet,
  nouvelId,
  totaliserPiece,
  TVA,
  type Client,
  type Entreprise,
  type Etat,
  type Ligne,
  type Moyen,
  type Piece,
} from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { lireTelephone, Moyens } from "../../ecrans/Clients.tsx";
import { date, entier, Erreur, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Feuille, Lignes, PasOuvert } from "./commun.tsx";

const STATUTS: Record<Piece["statut"], [nom: string, classe: string]> = {
  attente: ["En attente de réponse", "attente"],
  accepte: ["Accepté, à facturer", "attente"],
  refuse: ["Refusé", "refusee"],
  facture: ["Facturé", "payee"],
  due: ["À encaisser", "attente"],
  payee: ["Réglée", "payee"],
  annulee: ["Annulée", "annulee"],
};
const nomDe = (p: Pick<Piece, "genre">) => (p.genre === "devis" ? "Devis" : "Facture");
export const enRetard = (p: Piece) => p.statut === "due" && p.echeance !== null && p.echeance < aujourdhui();
const EtatPiece = ({ p }: { p: Piece }) => {
  const [nom, classe] = STATUTS[p.statut];
  return (
    <span className={`etat ${classe}`}>{enRetard(p) ? "En retard" : p.genre === "devis" ? nom.replace("Annulée", "Annulé") : nom}</span>
  );
};

export function Factures({ etat, argument }: PropsEcran) {
  const [genre, definirGenre] = useState<Piece["genre"]>(argument === "devis" ? "devis" : "facture");
  const { entreprise: e, pieces } = etat;
  if (!e) return <PasOuvert />;
  if (argument === "nouveau") return <Nouvelle etat={etat} genre="devis" />;
  if (argument === "nouvelle") return <Nouvelle etat={etat} genre="facture" />;
  const siennes = pieces.filter((p) => p.genre === genre);
  const du = pieces.reduce((s, p) => s + p.reste, 0);
  const retard = pieces.filter(enRetard).reduce((s, p) => s + p.reste, 0);
  return (
    <>
      <h1>Devis et factures</h1>
      <section className="caisse">
        <span>Factures à encaisser</span>
        <b>{formaterF(du)}</b>
        {retard > 0 && <span>dont {formaterF(retard)} en retard</span>}
      </section>
      <div className="deux">
        <a className="bouton" href="#factures-nouvelle">
          Nouvelle facture
        </a>
        <a className="bouton creux" href="#factures-nouveau">
          Nouveau devis
        </a>
      </div>
      <div className="onglets" role="group" aria-label="Type de pièce">
        <button aria-pressed={genre === "facture"} onClick={() => definirGenre("facture")}>
          Factures
        </button>
        <button aria-pressed={genre === "devis"} onClick={() => definirGenre("devis")}>
          Devis
        </button>
      </div>
      {siennes.length === 0 ? (
        <p className="doux">{genre === "devis" ? "Aucun devis." : "Aucune facture."}</p>
      ) : (
        <ul className="liste">
          {siennes.slice(0, 100).map((p) => (
            <li key={p.id}>
              <div className="pousse">
                <a href={`#piece-${p.id}`}>{p.client.nom}</a>
                <p className="doux">
                  {[p.numero, p.objet].filter(Boolean).join(", ")}
                  {(p.numero || p.objet) && ". "}Le {date(p.le)}
                </p>
              </div>
              <div className="serre droite">
                <b>{formaterF(p.total)}</b>
                <EtatPiece p={p} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

interface Saisie {
  articleId: string | null;
  nom: string;
  prix: number;
  quantite: number;
}
const VIDE: Saisie = { articleId: null, nom: "", prix: 0, quantite: 1 };

function Nouvelle({ etat, genre }: { etat: Etat; genre: Piece["genre"] }) {
  const { clients, articles } = etat;
  const [client, definirClient] = useState<Client | null>(null);
  const [nouveau, definirNouveau] = useState(clients.length === 0);
  const [lignes, definirLignes] = useState<Saisie[]>([VIDE]);
  const [remise, definirRemise] = useState(0);
  const [avecTva, definirAvecTva] = useState(true);
  const { enCours, erreur, lancer } = useAction();
  const tva = avecTva ? TVA : 0;
  const { brut, ht, taxe, total } = totaliserPiece(lignes, remise, tva);
  const changer = (i: number, partie: Partial<Saisie>) => definirLignes(lignes.map((l, j) => (i === j ? { ...l, ...partie } : l)));
  return (
    <form
      className="pile"
      onSubmit={(ev) => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        void lancer(async () => {
          const utiles: Ligne[] = lignes.filter((l) => l.nom.trim() && l.quantite > 0);
          if (utiles.length === 0 || utiles.length < lignes.filter((l) => l.nom.trim() || l.prix > 0).length)
            throw new Error("Donnez une désignation et une quantité à chaque ligne.");
          if (remise > brut) throw new Error("La remise dépasse le montant des lignes.");
          if (total === 0) throw new Error("Le total est à zéro.");
          const nom = String(f.get("client") ?? "").trim();
          if (nouveau ? !nom : !client) throw new Error("Choisissez le client.");
          const clientId = nouveau ? nouvelId() : client!.id;
          const pieceId = nouvelId();
          await noterTout([
            ...(nouveau
              ? [
                  {
                    type: "client.enregistre",
                    corps: { clientId, nom, telephone: lireTelephone(f.get("telephone")), retire: false },
                  } as const,
                ]
              : []),
            {
              type: "piece.emise",
              corps: {
                pieceId,
                genre,
                client: { id: clientId, nom: nouveau ? nom : client!.nom },
                objet: String(f.get("objet")),
                lignes: utiles,
                remise,
                tva,
                total: totaliserPiece(utiles, remise, tva).total,
                echeance: String(f.get("echeance")) || null,
              },
            },
          ]);
          location.hash = `piece-${pieceId}`;
        });
      }}
    >
      <h1>{genre === "devis" ? "Nouveau devis" : "Nouvelle facture"}</h1>
      {nouveau ? (
        <>
          <Champ titre="Nom du client" name="client" required pattern=".*\S.*" maxLength={160} />
          <Champ titre="Téléphone (facultatif)" name="telephone" type="tel" />
          {clients.length > 0 && (
            <button type="button" className="lien" onClick={() => definirNouveau(false)}>
              Choisir un client connu
            </button>
          )}
        </>
      ) : (
        <div className="serre">
          <label className="champ">
            Client
            <select
              value={client?.id ?? ""}
              required
              onChange={(ev) => definirClient(clients.find((c) => c.id === ev.target.value) ?? null)}
            >
              <option value="">Choisir un client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="lien" onClick={() => definirNouveau(true)}>
            Nouveau client
          </button>
        </div>
      )}
      <Champ titre="Objet (facultatif)" name="objet" maxLength={160} placeholder="Installation du réseau" />
      <section className="pile">
        <h2>Lignes</h2>
        {articles.length > 0 && (
          <datalist id="articles">
            {articles.map((a) => (
              <option key={a.id} value={nomComplet(a)} />
            ))}
          </datalist>
        )}
        {lignes.map((l, i) => (
          <fieldset key={i} className="carte pile">
            <Champ
              titre={`Désignation ${i + 1}`}
              list="articles"
              maxLength={160}
              value={l.nom}
              onChange={(ev) => {
                const nom = ev.target.value;
                // Un article connu apporte son prix et sortira du stock.
                const a = articles.find((x) => nomComplet(x) === nom);
                changer(i, a ? { nom, articleId: a.id, prix: a.prix } : { nom, articleId: null });
              }}
            />
            <div className="deux">
              <Champ
                titre="Quantité"
                inputMode="numeric"
                value={l.quantite || ""}
                onChange={(ev) => changer(i, { quantite: entier(ev.target.value) })}
              />
              <Champ
                titre="Prix unitaire HT, en F"
                inputMode="numeric"
                value={l.prix || ""}
                onChange={(ev) => changer(i, { prix: entier(ev.target.value) })}
              />
            </div>
            <div className="entre">
              <b>{formaterF(l.prix * l.quantite)}</b>
              {lignes.length > 1 && (
                <button type="button" className="lien" onClick={() => definirLignes(lignes.filter((_, j) => j !== i))}>
                  Retirer la ligne
                </button>
              )}
            </div>
          </fieldset>
        ))}
        <button type="button" className="bouton creux" onClick={() => definirLignes([...lignes, VIDE])}>
          Ajouter une ligne
        </button>
      </section>
      <Champ
        titre="Remise en F (facultatif)"
        inputMode="numeric"
        value={remise || ""}
        onChange={(ev) => definirRemise(entier(ev.target.value))}
      />
      <label className="option">
        <input type="checkbox" checked={avecTva} onChange={(ev) => definirAvecTva(ev.target.checked)} />
        TVA 18 %
      </label>
      <Champ
        titre={genre === "devis" ? "Valable jusqu’au" : "Échéance de paiement"}
        name="echeance"
        type="date"
        defaultValue={ajouterJours(aujourdhui(), 30)}
      />
      <section className="carte">
        <Totaux brut={brut} remise={remise} ht={ht} taxe={taxe} total={total} />
      </section>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        {genre === "devis" ? "Émettre le devis" : "Émettre la facture"}
      </button>
      <a href="#factures">Retour aux devis et factures</a>
    </form>
  );
}

const Totaux = ({ brut, remise, ht, taxe, total }: ReturnType<typeof totaliserPiece> & { remise: number }) => (
  <ul className="somme">
    {remise > 0 && (
      <>
        <li>
          Total des lignes <b>{formaterF(brut)}</b>
        </li>
        <li>
          Remise <b>− {formaterF(remise)}</b>
        </li>
      </>
    )}
    <li>
      Total HT <b>{formaterF(ht)}</b>
    </li>
    {taxe > 0 && (
      <li>
        TVA 18 % <b>{formaterF(taxe)}</b>
      </li>
    )}
    <li className="total">
      Total TTC <b>{formaterF(total)}</b>
    </li>
  </ul>
);

export function PieceSeule({ etat, argument }: PropsEcran) {
  const p = etat.pieces.find((x) => x.id === argument);
  const e = etat.entreprise;
  const retour = <a href="#factures">Retour aux devis et factures</a>;
  if (!p || !e)
    return (
      <>
        <p>Cette pièce est introuvable sur cet appareil.</p>
        {retour}
      </>
    );
  const suite = etat.pieces.find((x) => x.origine === p.id && x.statut !== "annulee");
  const totaux = totaliserPiece(p.lignes, p.remise, p.tva);
  return (
    <>
      <div className="serre">
        <h1>
          {nomDe(p)} {p.numero}
        </h1>
        <p>
          {p.client.nom}
          {p.objet && `, ${p.objet}`}
        </p>
        <p>
          <EtatPiece p={p} />
        </p>
        <p className="doux">
          Le {date(p.le)}
          {p.auteur && ` par ${p.auteur}`}
          {p.echeance && `. ${p.genre === "devis" ? "Valable jusqu’au" : "Échéance le"} ${jourLong(p.echeance)}`}
        </p>
        {p.statut === "annulee" && (
          <p>
            {p.avoir && `Avoir ${p.avoir}. `}Motif : {p.raison || "non précisé"}
          </p>
        )}
      </div>
      <ul className="liste">
        {p.lignes.map((l, i) => (
          <li key={i}>
            <div className="pousse">
              {l.nom}
              <p className="doux">
                {l.quantite} × {formaterF(l.prix)}
              </p>
            </div>
            <b>{formaterF(l.prix * l.quantite)}</b>
          </li>
        ))}
      </ul>
      <section className="carte">
        <Totaux {...totaux} remise={p.remise} />
      </section>
      {p.reglements.length > 0 && (
        <section className="pile">
          <h2>Règlements reçus</h2>
          <ul className="liste">
            {p.reglements.map((r, i) => (
              <li key={i}>
                <span className="pousse">
                  Le {date(r.le)}, {r.moyen}
                </span>
                <b>{formaterF(r.montant)}</b>
              </li>
            ))}
          </ul>
          {p.reste > 0 && <p>Reste à encaisser : {formaterF(p.reste)}.</p>}
        </section>
      )}
      <Gestes p={p} entreprise={e} />
      {suite && <a href={`#piece-${suite.id}`}>Voir la facture {suite.numero}</a>}
      <button className="bouton creux large" onClick={() => print()}>
        Imprimer {p.genre === "devis" ? "le devis" : "la facture"}
      </button>
      {retour}
      <Imprimee p={p} entreprise={e} client={etat.clients.find((c) => c.id === p.client.id)} />
    </>
  );
}

function Gestes({ p, entreprise: e }: { p: Piece; entreprise: Entreprise }) {
  const [ouvert, definirOuvert] = useState<"reglement" | "annulation" | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const lien = { pieceId: p.id, client: p.client };
  const annulable = e.role !== "vendeur" && !["annulee", "facture"].includes(p.statut) && p.regle === 0;
  const facturer = () =>
    void lancer(async () => {
      const pieceId = nouvelId();
      await noter("piece.emise", {
        pieceId,
        genre: "facture",
        client: p.client,
        objet: p.objet,
        lignes: p.lignes,
        remise: p.remise,
        tva: p.tva,
        total: p.total,
        echeance: ajouterJours(aujourdhui(), 30),
        origine: p.id,
      });
      location.hash = `piece-${pieceId}`;
    });
  return (
    <>
      <Erreur texte={erreur} />
      {p.statut === "attente" && (
        <div className="deux">
          <button
            className="bouton"
            disabled={enCours}
            onClick={() => void lancer(() => noter("piece.repondue", { ...lien, accord: true }))}
          >
            Devis accepté
          </button>
          <button
            className="bouton creux"
            disabled={enCours}
            onClick={() => void lancer(() => noter("piece.repondue", { ...lien, accord: false }))}
          >
            Devis refusé
          </button>
        </div>
      )}
      {p.statut === "accepte" && (
        <button className="bouton large" disabled={enCours} onClick={facturer}>
          Établir la facture
        </button>
      )}
      {p.statut === "due" && ouvert === null && (
        <button className="bouton large" onClick={() => definirOuvert("reglement")}>
          Encaisser un règlement
        </button>
      )}
      {p.statut === "due" && ouvert === "reglement" && (
        <form
          className="pile"
          onSubmit={(ev) => {
            ev.preventDefault();
            const montant = entier(new FormData(ev.currentTarget).get("montant"));
            const moyen = (ev.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as Moyen;
            void lancer(async () => {
              if (montant === 0) throw new Error("Indiquez le montant reçu.");
              await noter("piece.reglee", { ...lien, numero: p.numero, montant, moyen });
              definirOuvert(null);
            });
          }}
        >
          <Champ className="montant" titre="Montant reçu en F" name="montant" inputMode="numeric" defaultValue={p.reste} required />
          <h2>Mode de règlement</h2>
          <Moyens occupe={enCours} choix={["especes", "wave", "orange", "mtn", "moov", "banque"]} />
          <button type="button" className="lien" onClick={() => definirOuvert(null)}>
            Annuler
          </button>
        </form>
      )}
      {annulable && ouvert === null && (
        <button className="lien" onClick={() => definirOuvert("annulation")}>
          {p.genre === "devis" ? "Annuler ce devis" : "Annuler par un avoir"}
        </button>
      )}
      {annulable && ouvert === "annulation" && (
        <form
          className="pile"
          onSubmit={(ev) => {
            ev.preventDefault();
            const raison = String(new FormData(ev.currentTarget).get("raison"));
            void lancer(async () => {
              await noter("piece.annulee", { ...lien, genre: p.genre, total: p.total, lignes: p.lignes, raison });
              definirOuvert(null);
            });
          }}
        >
          <Champ titre="Motif de l’annulation" name="raison" required pattern=".*\S.*" maxLength={300} />
          <button className="bouton" disabled={enCours}>
            {p.genre === "devis" ? "Annuler le devis" : "Établir l’avoir"}
          </button>
          <button type="button" className="lien" onClick={() => definirOuvert(null)}>
            Retour
          </button>
        </form>
      )}
    </>
  );
}

function Imprimee({ p, entreprise, client }: { p: Piece; entreprise: Entreprise; client: Client | undefined }) {
  const { brut, ht, taxe, total } = totaliserPiece(p.lignes, p.remise, p.tva);
  return (
    <Feuille entreprise={entreprise} titre={`${nomDe(p)} ${p.numero ?? ""}`}>
      <Lignes
        lignes={[
          ["Client", p.client.nom],
          ["Téléphone", client?.telephone],
          ["Objet", p.objet],
          ["Date", new Date(p.le).toLocaleDateString("fr-FR", { dateStyle: "long" })],
          [p.genre === "devis" ? "Valable jusqu’au" : "Échéance", p.echeance && jourLong(p.echeance)],
          ["Annulée", p.statut === "annulee" ? `Avoir ${p.avoir ?? ""}` : null],
        ]}
      />
      <table>
        <thead>
          <tr>
            <th>Désignation</th>
            <th>Quantité</th>
            <th>Prix unitaire HT</th>
            <th>Montant HT</th>
          </tr>
        </thead>
        <tbody>
          {p.lignes.map((l, i) => (
            <tr key={i}>
              <td>{l.nom}</td>
              <td>{l.quantite}</td>
              <td>{formaterF(l.prix)}</td>
              <td>{formaterF(l.prix * l.quantite)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Lignes
        lignes={[
          ["Total des lignes", p.remise > 0 && formaterF(brut)],
          ["Remise", p.remise > 0 && `− ${formaterF(p.remise)}`],
          ["Total HT", formaterF(ht)],
          ["TVA 18 %", taxe > 0 && formaterF(taxe)],
          ["Total TTC", <strong key="t">{formaterF(total)}</strong>],
          ["Déjà réglé", p.regle > 0 && formaterF(p.regle)],
          ["Reste à payer", p.regle > 0 && formaterF(p.reste)],
        ]}
      />
      {p.genre === "facture" && <p>{MENTION_FACTURE}</p>}
      <div className="visas">
        <div>Le client</div>
        <div>{entreprise.nom}</div>
      </div>
    </Feuille>
  );
}
