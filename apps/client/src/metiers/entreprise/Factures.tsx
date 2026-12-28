import { useEffect, useState } from "react";

import {
  ajouterJours,
  formaterF,
  jourDe,
  jourLong,
  MENTION_FACTURE,
  modulesPour,
  nomComplet,
  nouvelId,
  resteALivrer,
  totaliserPiece,
  TVA,
  type Article,
  type Client,
  type Entreprise,
  type Etat,
  type Ligne,
  type Moyen,
  type Piece,
} from "@fiessou/noyau";

import { noter, noterTout } from "../../magasin.ts";
import { lireTelephone, Moyens } from "../../ecrans/Clients.tsx";
import { ChercherDans, Indicateurs, Tableau, Tete } from "../../ecrans/Page.tsx";
import { date, entier, Erreur, sansAccent, useAction, type PropsEcran } from "../../outils.tsx";
import { aujourdhui, Champ, Feuille, Lignes, PasOuvert, pluriel } from "./commun.tsx";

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
    <span className={`etat ${enRetard(p) ? "retard" : classe}`}>{enRetard(p) ? "En retard" : p.genre === "devis" ? nom.replace("Annulée", "Annulé") : nom}</span>
  );
};

const totalDe = (pieces: Piece[]) => pieces.reduce((s, p) => s + p.total, 0);
const chercherPieces = (pieces: Piece[], recherche: string) => {
  const cherche = sansAccent(recherche.trim());
  return pieces.filter((p) => sansAccent([p.numero, p.client.nom, p.objet].join(" ")).includes(cherche));
};
const TableauPieces = ({ pieces }: { pieces: Piece[] }) => (
  <Tableau
    lignes={pieces.slice(0, 100)}
    cle={(p) => p.id}
    aller={(p) => `#piece-${p.id}`}
    colonnes={[
      { titre: "Client", rendu: (p) => p.client.nom },
      { titre: "Numéro", rendu: (p) => p.numero ?? "Sans numéro", genre: "court" },
      { titre: "Objet", rendu: (p) => p.objet },
      { titre: "Date", rendu: (p) => date(p.le), genre: "court" },
      { titre: "Montant", rendu: (p) => formaterF(p.total), genre: "montant" },
      { titre: "État", rendu: (p) => <EtatPiece p={p} />, genre: "etat" },
    ]}
  />
);

/** Les devis, avant qu'ils ne deviennent des factures. */
export function Ventes({ etat, argument }: PropsEcran) {
  const [recherche, definirRecherche] = useState("");
  if (!modulesPour(etat.entreprise!).some((m) => m.cle === "ventes")) return <PasOuvert />;
  if (argument === "nouveau") return <Nouvelle etat={etat} genre="devis" />;
  const devis = etat.pieces.filter((p) => p.genre === "devis");
  const attente = devis.filter((p) => p.statut === "attente");
  const acceptes = devis.filter((p) => p.statut === "accepte");
  const mois = aujourdhui().slice(0, 7);
  const factures = devis.filter((p) => p.statut === "facture" && jourDe(p.le).startsWith(mois));
  const trouves = chercherPieces(devis, recherche);
  return (
    <>
      <Tete titre="Ventes" sous="Du devis à l’accord du client">
        <a className="bouton" href="#ventes-nouveau">
          Nouveau devis
        </a>
      </Tete>
      <Indicateurs
        liste={[
          { nom: "En attente de réponse", valeur: attente.length, detail: formaterF(totalDe(attente)), ton: attente.length > 0 && "alerte" },
          { nom: "Acceptés, à facturer", valeur: acceptes.length, detail: formaterF(totalDe(acceptes)), ton: "bien" },
          { nom: "Devis du mois facturés", valeur: factures.length, detail: formaterF(totalDe(factures)) },
        ]}
      />
      {devis.length > 6 && <ChercherDans titre="Numéro, client ou objet" valeur={recherche} changer={definirRecherche} />}
      {trouves.length === 0 ? (
        <p className="doux">{recherche.trim() ? "Aucun devis ne correspond." : "Aucun devis."}</p>
      ) : (
        <TableauPieces pieces={trouves} />
      )}
    </>
  );
}

export function Factures({ etat, argument }: PropsEcran) {
  const separes = modulesPour(etat.entreprise!).some((m) => m.cle === "ventes");
  const [onglet, definirGenre] = useState<Piece["genre"]>(argument === "devis" ? "devis" : "facture");
  const genre = separes ? "facture" : onglet;
  const [recherche, definirRecherche] = useState("");
  const { entreprise: e, pieces } = etat;
  if (!e) return <PasOuvert />;
  if (argument === "nouveau") return <Nouvelle etat={etat} genre="devis" />;
  if (argument === "nouvelle") return <Nouvelle etat={etat} genre="facture" />;
  const siennes = pieces.filter((p) => p.genre === genre);
  const trouvees = chercherPieces(siennes, recherche);
  const dues = pieces.filter((p) => p.reste > 0);
  const tardives = pieces.filter(enRetard);
  const devis = pieces.filter((p) => p.genre === "devis" && (p.statut === "attente" || p.statut === "accepte"));
  const mois = aujourdhui().slice(0, 7);
  const recus = pieces.flatMap((p) => (p.statut === "annulee" ? [] : p.reglements)).filter((r) => jourDe(r.le).startsWith(mois));
  return (
    <>
      <Tete titre="Facturation" sous={separes ? "De la facture à l’encaissement" : "Du devis à l’encaissement, sur un seul écran"}>
        {!separes && (
          <a className="bouton creux" href="#factures-nouveau">
            Nouveau devis
          </a>
        )}
        <a className="bouton" href="#factures-nouvelle">
          Nouvelle facture
        </a>
      </Tete>
      <Indicateurs
        liste={[
          { nom: "À encaisser", valeur: formaterF(dues.reduce((s, p) => s + p.reste, 0)), detail: pluriel(dues.length, "facture") },
          {
            nom: "En retard",
            valeur: formaterF(tardives.reduce((s, p) => s + p.reste, 0)),
            detail: tardives.length > 0 ? `${tardives.length} à relancer` : "Aucun retard",
            ton: tardives.length > 0 && "danger",
          },
          { nom: "Devis en cours", valeur: devis.length, detail: formaterF(totalDe(devis)), ton: "alerte" },
          {
            nom: "Encaissé ce mois",
            valeur: formaterF(recus.reduce((s, r) => s + r.montant, 0)),
            detail: pluriel(recus.length, "règlement"),
            ton: "bien",
          },
        ]}
      />
      {(!separes || siennes.length > 6) && (
        <div className="entre">
          {!separes && (
            <div className="onglets" role="group" aria-label="Type de pièce">
              <button aria-pressed={genre === "facture"} onClick={() => definirGenre("facture")}>
                Factures
              </button>
              <button aria-pressed={genre === "devis"} onClick={() => definirGenre("devis")}>
                Devis
              </button>
            </div>
          )}
          {siennes.length > 6 && <ChercherDans titre="Numéro, client ou objet" valeur={recherche} changer={definirRecherche} />}
        </div>
      )}
      {trouvees.length === 0 ? (
        <p className="doux">{recherche.trim() ? "Aucune pièce ne correspond." : genre === "devis" ? "Aucun devis." : "Aucune facture."}</p>
      ) : (
        <TableauPieces pieces={trouvees} />
      )}
    </>
  );
}

function Retour({ etat, genre }: { etat: Etat; genre: Piece["genre"] }) {
  const auxVentes = genre === "devis" && modulesPour(etat.entreprise!).some((m) => m.cle === "ventes");
  return (
    <a className="retour" href={auxVentes ? "#ventes" : genre === "devis" ? "#factures-devis" : "#factures"}>
      {genre === "devis" ? "Retour aux devis" : "Retour aux factures"}
    </a>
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
  // Un vendeur ne reçoit que sa propre fiche de commercial : elle est alors choisie d'office.
  const commerciaux = etat.fiches.filter((f) => f.registre === "commerciaux");
  const moi = etat.entreprise!.moi?.id;
  const [commercial, definirCommercial] = useState(
    () => commerciaux.find((f) => moi && (f.valeurs.collaborateur as { id: string } | null)?.id === moi)?.id ?? "",
  );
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
                commercial: commercial ? { id: commercial, nom: String(commerciaux.find((c) => c.id === commercial)!.valeurs.nom) } : null,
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
      {commerciaux.length > 0 && (
        <label className="champ">
          Commercial (facultatif)
          <select value={commercial} onChange={(ev) => definirCommercial(ev.target.value)}>
            <option value="">Aucun</option>
            {commerciaux.map((f) => (
              <option key={f.id} value={f.id}>
                {String(f.valeurs.nom)}
              </option>
            ))}
          </select>
        </label>
      )}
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
      <Retour etat={etat} genre={genre} />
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
  // Une seule feuille à la fois : celle qu'on vient de demander.
  const [papier, definirPapier] = useState("piece");
  const [demandes, definirDemandes] = useState(0);
  useEffect(() => {
    if (demandes > 0) print();
  }, [demandes]);
  const imprimer = (lequel: string) => {
    definirPapier(lequel);
    definirDemandes((n) => n + 1);
  };
  const retour = <Retour etat={etat} genre={p?.genre ?? "facture"} />;
  if (!p || !e)
    return (
      <>
        <p>Cette pièce est introuvable sur cet appareil.</p>
        {retour}
      </>
    );
  const suite = etat.pieces.find((x) => x.origine === p.id && x.statut !== "annulee");
  const totaux = totaliserPiece(p.lignes, p.remise, p.tva);
  const decrits = p.lignes.filter((l) => etat.articles.find((a) => a.id === l.articleId)?.detail?.caracteristiques);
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
          {p.commercial && p.commercial.nom !== p.auteur && `, commercial ${p.commercial.nom}`}
          {p.echeance && `. ${p.genre === "devis" ? "Valable jusqu’au" : "Échéance le"} ${jourLong(p.echeance)}`}
        </p>
        {p.statut === "annulee" && (
          <p>
            {p.avoir && `Avoir ${p.avoir}. `}Motif : {p.raison || "non précisé"}
          </p>
        )}
      </div>
      <div className="cote-a-cote">
        <div className="pile">
          <Tableau
            lignes={p.lignes.map((l, i) => ({ ...l, i }))}
            cle={(l) => String(l.i)}
            colonnes={[
              { titre: "Désignation", rendu: (l) => l.nom },
              { titre: "Quantité", rendu: (l) => `${l.quantite} × ${formaterF(l.prix)}` },
              { titre: "Montant", rendu: (l) => formaterF(l.prix * l.quantite), genre: "montant" },
            ]}
          />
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
        </div>
        <section className="carte pile">
          <h2>Suite à donner</h2>
          <Gestes p={p} entreprise={e} />
          {p.genre === "facture" && p.statut !== "annulee" && <Livraisons p={p} imprimer={imprimer} />}
          {suite && <a href={`#piece-${suite.id}`}>Voir la facture {suite.numero}</a>}
          <button className="bouton creux" onClick={() => imprimer("piece")}>
            Imprimer {p.genre === "devis" ? "le devis" : "la facture"}
          </button>
          {p.genre === "devis" && decrits.length > 0 && (
            <button className="bouton creux" onClick={() => imprimer("offre")}>
              Imprimer l’offre technique
            </button>
          )}
        </section>
      </div>
      {retour}
      {papier === "piece" ? (
        <Imprimee p={p} entreprise={e} client={etat.clients.find((c) => c.id === p.client.id)} />
      ) : papier === "offre" ? (
        <OffreTechnique p={p} entreprise={e} articles={etat.articles} />
      ) : (
        <BonDeLivraison p={p} entreprise={e} livraisonId={papier} />
      )}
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
        commercial: p.commercial,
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

/** Une facture se livre en une ou plusieurs fois. Elle a déjà sorti la marchandise du stock. */
function Livraisons({ p, imprimer }: { p: Piece; imprimer: (id: string) => void }) {
  const [ouvert, definirOuvert] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const reste = resteALivrer(p.lignes, p.livraisons);
  const complet = reste.every((n) => n === 0);
  return (
    <section className="pile">
      {p.livraisons.length > 0 && <h2>{complet ? "Livraisons, tout est livré" : "Livraisons"}</h2>}
      {p.livraisons.length > 0 && (
        <ul className="liste">
          {p.livraisons.map((b) => (
            <li key={b.id}>
              <div className="pousse">
                {b.numero ?? "Bon de livraison"}
                <p className="doux">
                  Le {date(b.le)}
                  {b.receveur && `, reçu par ${b.receveur}`}. {b.lignes.map((l) => `${l.quantite} × ${l.nom}`).join(", ")}
                </p>
              </div>
              <button className="lien" onClick={() => imprimer(b.id)}>
                Imprimer
              </button>
            </li>
          ))}
        </ul>
      )}
      {!complet && !ouvert && (
        <button className="bouton creux large" onClick={() => definirOuvert(true)}>
          Établir un bon de livraison
        </button>
      )}
      {ouvert && (
        <form
          className="carte pile"
          onSubmit={(ev) => {
            ev.preventDefault();
            const f = new FormData(ev.currentTarget);
            void lancer(async () => {
              const lignes = p.lignes
                .map((l, rang) => ({ rang, nom: l.nom, quantite: entier(f.get(`ligne-${rang}`)) }))
                .filter((l) => l.quantite > 0);
              if (lignes.length === 0) throw new Error("Indiquez au moins une quantité livrée.");
              const trop = lignes.find((l) => l.quantite > reste[l.rang]!);
              if (trop) throw new Error(`Il reste ${reste[trop.rang]} à livrer pour ${trop.nom}.`);
              await noter("piece.livree", { pieceId: p.id, client: p.client, lignes, receveur: String(f.get("receveur")) });
              definirOuvert(false);
            });
          }}
        >
          <h2>Bon de livraison</h2>
          {p.lignes.map(
            (l, rang) =>
              reste[rang]! > 0 && (
                <Champ
                  key={rang}
                  titre={`${l.nom}, reste ${reste[rang]}`}
                  name={`ligne-${rang}`}
                  inputMode="numeric"
                  defaultValue={reste[rang]}
                />
              ),
          )}
          <Champ titre="Reçu par (facultatif)" name="receveur" maxLength={300} />
          <Erreur texte={erreur} />
          <button className="bouton" disabled={enCours}>
            Enregistrer la livraison
          </button>
          <button type="button" className="lien" onClick={() => definirOuvert(false)}>
            Annuler
          </button>
        </form>
      )}
    </section>
  );
}

function BonDeLivraison({ p, entreprise, livraisonId }: { p: Piece; entreprise: Entreprise; livraisonId: string }) {
  const b = p.livraisons.find((x) => x.id === livraisonId);
  if (!b) return null;
  // Ce qu'il restait à livrer juste après ce bon.
  const reste = resteALivrer(p.lignes, p.livraisons.slice(0, p.livraisons.indexOf(b) + 1));
  return (
    <Feuille entreprise={entreprise} titre={`Bon de livraison ${b.numero ?? ""}`}>
      <Lignes
        lignes={[
          ["Client", p.client.nom],
          ["Facture", p.numero],
          ["Date", new Date(b.le).toLocaleDateString("fr-FR", { dateStyle: "long" })],
          ["Reçu par", b.receveur],
        ]}
      />
      <table>
        <thead>
          <tr>
            <th>Désignation</th>
            <th>Commandé</th>
            <th>Livré</th>
            <th>Reste à livrer</th>
          </tr>
        </thead>
        <tbody>
          {b.lignes.map((l) => (
            <tr key={l.rang}>
              <td>{l.nom}</td>
              <td>{p.lignes[l.rang]?.quantite}</td>
              <td>{l.quantite}</td>
              <td>{reste[l.rang]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>Marchandise reçue en bon état, sauf réserves écrites ci-dessous.</p>
      <div className="visas">
        <div>Le client, nom et signature</div>
        <div>Le livreur</div>
      </div>
    </Feuille>
  );
}

/** Ce que l'on propose, décrit : le papier que demandent les cliniques et les appels d'offres. */
function OffreTechnique({ p, entreprise, articles }: { p: Piece; entreprise: Entreprise; articles: readonly Article[] }) {
  return (
    <Feuille entreprise={entreprise} titre="Offre technique">
      <Lignes
        lignes={[
          ["Client", p.client.nom],
          ["Objet", p.objet],
          ["Devis", p.numero],
          ["Date", new Date(p.le).toLocaleDateString("fr-FR", { dateStyle: "long" })],
        ]}
      />
      <table className="technique">
        <thead>
          <tr>
            <th>Désignation</th>
            <th>Caractéristiques techniques</th>
            <th>Quantité</th>
          </tr>
        </thead>
        <tbody>
          {p.lignes.map((l, i) => {
            const d = articles.find((a) => a.id === l.articleId)?.detail;
            return (
              <tr key={i}>
                <td>
                  {l.nom}
                  {d && [d.marque && `Marque : ${d.marque}`, d.reference && `Référence : ${d.reference}`].map((x) => x && <div key={x}>{x}</div>)}
                </td>
                <td className="texte-long">{d?.caracteristiques}</td>
                <td>{l.quantite}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="visas">
        <div>Le client</div>
        <div>{entreprise.nom}</div>
      </div>
    </Feuille>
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
