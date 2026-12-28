import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { formaterF, nouvelId, reservationProche, type EtatBon, type LigneCommande, type Plat, type Poste } from "@fiessou/noyau";

import { Encaisser } from "../../ecrans/Encaisser.tsx";
import { Papier } from "../../ecrans/Ticket.tsx";
import { Compte } from "../../ecrans/Vendre.tsx";
import { noter, noterTout } from "../../magasin.ts";
import { Erreur, grouper, heure, useAction, type PropsEcran } from "../../outils.tsx";
import { parRubrique } from "./Carte.tsx";
import { Photo } from "./Photo.tsx";
import { useRythmeCuisine } from "./rythme.ts";
import { Onglets } from "./TableVue.tsx";

const ETATS_BON: Record<EtatBon, string> = { prepare: "En préparation", pret: "Prêt à servir", servi: "Servi" };
const total = (lignes: Pick<LigneCommande, "prix" | "quantite">[]) => lignes.reduce((s, l) => s + l.prix * l.quantite, 0);

/** Une table, ou une commande à emporter : on commande, on suit, on encaisse. */
export function Commande({ etat, argument }: PropsEcran) {
  const { tables, lignes, plats, reservations } = etat.restaurant!;
  const surTable = location.hash.startsWith("#table-");
  const table = surTable ? tables.find((t) => t.id === argument) : undefined;
  const siennes = lignes.filter((l) => (surTable ? l.tableId === argument : l.commandeId === argument));
  const [etape, definirEtape] = useState<"suivi" | "menu" | "addition" | "deplacer">(siennes.length === 0 ? "menu" : "suivi");
  const [nom, definirNom] = useState("");
  const [aPayer, definirAPayer] = useState<LigneCommande[] | null>(null);
  const [payee, definirPayee] = useState(false);
  useRythmeCuisine();

  // L'écran de paiement garde ses lignes : elles quittent la table dès que la vente est notée.
  const reste = siennes.some((l) => !l.soldee);
  return (
    <>
      {aPayer && (
        <div className={payee ? "etroit pile" : undefined}>
          <Encaisser
            etat={etat}
            lignes={aPayer.map(({ articleId, nom, prix, quantite }) => ({ articleId, nom, prix, quantite }))}
            regle={aPayer.map((l) => l.id)}
            dejaServi
            retour={() => definirAPayer(null)}
            texteRetour="Retour à l’addition"
            payee={() => definirPayee(true)}
            suite={() => {
              if (!reste) return void (location.hash = "salle");
              definirAPayer(null);
              definirPayee(false);
            }}
            texteSuite={reste ? "Encaisser le reste" : "Retour à la salle"}
          />
        </div>
      )}
      {!payee && contenu()}
    </>
  );

  function contenu() {
    if (surTable && !table)
      return (
        <>
          <h1>Cette table n’est plus sur le plan</h1>
          <a className="retour" href="#salle">Retour à la salle</a>
        </>
      );

    const attendu = table && siennes.length === 0 ? reservationProche(table.id, reservations, Date.now()) : undefined;
    const client = siennes[0]?.client ?? nom;
    const titre = table ? `Table ${table.nom}` : client || "À emporter";
    const dues = siennes.filter((l) => !l.soldee);
    const commandeId = siennes[0]?.commandeId ?? (surTable ? null : argument!);

    if (etape === "menu")
      return (
        <Menu
          titre={titre}
          avis={
            attendu && (
              <div className="message">
                <p>
                  Réservée à {heure(attendu.debut)} par {attendu.nom}, {attendu.personnes} personne{attendu.personnes > 1 ? "s" : ""}.
                </p>
                <button
                  className="bouton creux"
                  onClick={() => void noter("reservation.etat", { reservationId: attendu.id, etat: "arrivee" })}
                >
                  {attendu.nom} est là
                </button>
              </div>
            )
          }
          plats={plats}
          nom={surTable || siennes.length > 0 ? null : [nom, definirNom]}
          envoyer={async (choisis) => {
            const id = commandeId ?? nouvelId();
            const postes = [...new Set(choisis.map((c) => c.plat.poste))];
            await noterTout(
              postes.map((poste: Poste) => ({
                type: "commande.bon" as const,
                corps: {
                  bonId: nouvelId(),
                  commandeId: id,
                  tableId: table?.id ?? null,
                  nom: table ? null : client,
                  poste,
                  lignes: choisis
                    .filter((c) => c.plat.poste === poste)
                    .map((c) => ({
                      ligneId: nouvelId(),
                      articleId: c.plat.id,
                      nom: c.plat.nom,
                      prix: c.plat.prix,
                      quantite: c.quantite,
                      note: c.note,
                    })),
                },
              })),
            );
            definirEtape("suivi");
          }}
          annuler={() => (siennes.length > 0 ? definirEtape("suivi") : (location.hash = "salle"))}
        />
      );
    if (etape === "addition")
      return (
        <Addition
          titre={titre}
          lignes={dues}
          etat={etat}
          places={table?.places ?? 1}
          payer={definirAPayer}
          retour={() => definirEtape("suivi")}
        />
      );
    if (etape === "deplacer" && table) {
      const libres = tables.filter((t) => !lignes.some((l) => l.tableId === t.id));
      return (
        <div className="etroit pile">
          <h1>Transférer la commande</h1>
          <div className="choix">
            {libres.map((t) => (
              <button
                key={t.id}
                onClick={async () => {
                  await noterTout(
                    [...new Set(siennes.map((l) => l.commandeId))].map((c) => ({
                      type: "commande.deplacee" as const,
                      corps: { commandeId: c, tableId: t.id },
                    })),
                  );
                  location.hash = `table-${t.id}`;
                }}
              >
                Table {t.nom}
                <span className="doux">
                  {t.salle}, {t.places} places
                </span>
              </button>
            ))}
          </div>
          {libres.length === 0 && <p>Aucune table n’est libre.</p>}
          <button className="retour" onClick={() => definirEtape("suivi")}>
            Retour
          </button>
        </div>
      );
    }
    return (
      <Suivi
        titre={titre}
        detail={table ? `${table.salle}, ${table.places} places` : "À emporter"}
        lignes={siennes}
        gestion={etat.entreprise!.role !== "vendeur"}
        commander={() => definirEtape("menu")}
        addition={() => definirEtape("addition")}
        deplacer={table ? () => definirEtape("deplacer") : undefined}
      />
    );
  }
}

function Suivi({
  titre,
  detail,
  lignes,
  gestion,
  commander,
  addition,
  deplacer,
}: {
  titre: string;
  detail: string;
  lignes: LigneCommande[];
  gestion: boolean;
  commander: () => void;
  addition: () => void;
  deplacer?: () => void;
}) {
  const [aAnnuler, definirAAnnuler] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const dues = lignes.filter((l) => !l.soldee);
  const bons = grouper(lignes, (l) => l.bonId);
  return (
    <div className="etroit pile">
      <a className="retour" href="#salle">Retour à la salle</a>
      <div className="entre">
        <div className="serre">
          <h1>{titre}</h1>
          <p className="doux">{detail}</p>
        </div>
        <p className="total petit">{formaterF(total(dues))}</p>
      </div>
      <Erreur texte={erreur} />
      {bons.map(([bonId, ls]) => {
        const { etat, le, poste, auteur } = ls[0]!;
        return (
          <section key={bonId} className={`bon ${etat}`}>
            <div className="entre">
              <strong>{ETATS_BON[etat]}</strong>
              <span className="doux">
                {heure(le)}, {poste === "bar" ? "bar" : "cuisine"}
                {auteur && `, ${auteur}`}
              </span>
            </div>
            <ul>
              {ls.map((l) => (
                <li key={l.id}>
                  <span className="pousse">
                    {l.quantite} × {l.nom}
                    {l.note && <span className="doux bloc">{l.note}</span>}
                  </span>
                  <b>{l.soldee ? "Payé" : formaterF(l.prix * l.quantite)}</b>
                  {gestion && !l.soldee && aAnnuler !== l.id && (
                    <button className="lien" aria-label={`Annuler ${l.nom}`} onClick={() => definirAAnnuler(l.id)}>
                      Annuler
                    </button>
                  )}
                  {aAnnuler === l.id && (
                    <div className="message pleine">
                      <p>Motif de l’annulation</p>
                      <div className="rang">
                        {["Erreur de commande", "Le client a changé d’avis", "Plat épuisé"].map((motif) => (
                          <button
                            key={motif}
                            className="bouton creux"
                            disabled={enCours}
                            onClick={() => void lancer(() => noter("ligne.annulee", { ligneId: l.id, motif }))}
                          >
                            {motif}
                          </button>
                        ))}
                      </div>
                      <button className="lien" onClick={() => definirAAnnuler(null)}>
                        Garder ce plat
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {etat === "pret" && (
              <button className="bouton" disabled={enCours} onClick={() => void lancer(() => noter("bon.etat", { bonId, etat: "servi" }))}>
                Marquer servi
              </button>
            )}
          </section>
        );
      })}
      {lignes.length === 0 && <p>Aucune commande en cours.</p>}
      <button className="bouton creux large" onClick={commander}>
        {lignes.length === 0 ? "Prendre la commande" : "Ajouter à la commande"}
      </button>
      {dues.length > 0 && (
        <button className="bouton large" onClick={addition}>
          Faire l’addition
        </button>
      )}
      {deplacer && dues.length > 0 && (
        <button className="lien" onClick={deplacer}>
          Transférer la table
        </button>
      )}
    </div>
  );
}

interface Choix {
  plat: Plat;
  quantite: number;
  note: string;
}

function Menu({
  titre,
  avis,
  plats,
  nom,
  envoyer,
  annuler,
}: {
  titre: string;
  avis?: ReactNode;
  plats: Plat[];
  /** À demander pour une commande à emporter. */
  nom: [string, (n: string) => void] | null;
  envoyer: (choix: Choix[]) => Promise<void>;
  annuler: () => void;
}) {
  const rubriques = parRubrique(plats);
  const [rubrique, definirRubrique] = useState("Tout");
  const [choix, definirChoix] = useState<Choix[]>([]);
  const [relire, definirRelire] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  const n = (id: string) => choix.find((c) => c.plat.id === id)?.quantite ?? 0;
  const ajuster = (plat: Plat, ecart: number) =>
    definirChoix((avant) => {
      const deja = avant.find((c) => c.plat.id === plat.id);
      if (!deja) return ecart > 0 ? [...avant, { plat, quantite: 1, note: "" }] : avant;
      return avant.map((c) => (c === deja ? { ...c, quantite: c.quantite + ecart } : c)).filter((c) => c.quantite > 0);
    });
  const nombre = choix.reduce((s, c) => s + c.quantite, 0);

  if (relire && nombre > 0)
    return (
      <form
        className="etroit pile"
        onSubmit={(e) => {
          e.preventDefault();
          void lancer(() => envoyer(choix));
        }}
      >
        <h1>{titre} : vérifiez la commande</h1>
        {nom && (
          <label className="champ">
            Nom du client
            <input required pattern=".*\S.*" maxLength={80} value={nom[0]} onChange={(e) => nom[1](e.target.value)} autoComplete="off" />
          </label>
        )}
        <ul className="liste">
          {choix.map((c) => (
            <li key={c.plat.id}>
              <span className="pousse">
                {c.plat.nom}
                <span className="doux bloc">{formaterF(c.plat.prix * c.quantite)}</span>
              </span>
              <div className="compteur" role="group" aria-label={`Quantité de ${c.plat.nom}`}>
                <button type="button" aria-label="Un de moins" onClick={() => ajuster(c.plat, -1)}>
                  −
                </button>
                <output>{c.quantite}</output>
                <button type="button" aria-label="Un de plus" onClick={() => ajuster(c.plat, 1)}>
                  +
                </button>
              </div>
              <input
                aria-label={`Précision pour ${c.plat.nom}`}
                placeholder="Précision : sans piment, bien cuit…"
                maxLength={120}
                value={c.note}
                onChange={(e) => definirChoix(choix.map((x) => (x === c ? { ...x, note: e.target.value } : x)))}
              />
            </li>
          ))}
        </ul>
        <Erreur texte={erreur} />
        <button className="bouton large" disabled={enCours}>
          Envoyer la commande, {formaterF(total(choix.map((c) => ({ prix: c.plat.prix, quantite: c.quantite }))))}
        </button>
        <button type="button" className="lien" onClick={() => definirRelire(false)}>
          Ajouter autre chose
        </button>
      </form>
    );
  return (
    <>
      <div className="entre">
        <h1>{titre}</h1>
        <button className="retour" onClick={annuler}>
          Retour
        </button>
      </div>
      {avis}
      {plats.length === 0 && (
        <p>
          Le menu est vide. <a href="#carte">Ajoutez d’abord vos plats</a>.
        </p>
      )}
      <Onglets
        noms={rubriques.length > 1 ? ["Tout", ...rubriques.map(([r]) => r)] : []}
        actif={rubrique}
        choisir={definirRubrique}
        titre="Parties du menu"
      />
      <ul className="plats a-choisir">
        {rubriques
          .filter(([r]) => rubrique === "Tout" || r === rubrique)
          .flatMap(([, liste]) => liste)
          .map((p) => (
            <li key={p.id} className={n(p.id) > 0 ? "pris" : p.epuise ? "epuise" : ""}>
              <button disabled={p.epuise} onClick={() => ajuster(p, 1)}>
                <Photo plat={p} />
                <strong>{p.nom}</strong>
                <span>{p.epuise ? "Épuisé" : formaterF(p.prix)}</span>
              </button>
              {n(p.id) > 0 && <Compte n={n(p.id)} nom={p.nom} enlever={() => ajuster(p, -1)} />}
            </li>
          ))}
      </ul>
      <div className="colle">
        <button className="bouton large" disabled={nombre === 0} onClick={() => definirRelire(true)}>
          {nombre === 0 ? "Choisissez les plats" : `Relire la commande (${nombre})`}
        </button>
      </div>
    </>
  );
}

function Addition({
  titre,
  lignes,
  etat,
  places,
  payer,
  retour,
}: {
  titre: string;
  lignes: LigneCommande[];
  etat: PropsEcran["etat"];
  places: number;
  payer: (l: LigneCommande[]) => void;
  retour: () => void;
}) {
  const [sans, definirSans] = useState<string[]>([]);
  const [personnes, definirPersonnes] = useState(Math.min(places, 4));
  const choisies = lignes.filter((l) => !sans.includes(l.id));
  const somme = total(choisies);
  return (
    <div className="etroit pile">
      <div className="serre">
        <h1>Addition, {titre}</h1>
        <p className="doux">Addition séparée : décochez ce que cette personne ne règle pas.</p>
      </div>
      <ul className="liste">
        {lignes.map((l) => (
          <li key={l.id}>
            <label className="option pousse">
              <input
                type="checkbox"
                checked={!sans.includes(l.id)}
                onChange={(e) => definirSans(e.target.checked ? sans.filter((x) => x !== l.id) : [...sans, l.id])}
              />
              {l.quantite} × {l.nom}
            </label>
            <b>{formaterF(l.prix * l.quantite)}</b>
          </li>
        ))}
      </ul>
      <p className="total">{formaterF(somme)}</p>
      <div className="entre">
        <div className="compteur" role="group" aria-label="Nombre de personnes">
          <button aria-label="Une personne de moins" disabled={personnes <= 1} onClick={() => definirPersonnes(personnes - 1)}>
            −
          </button>
          <output>{personnes}</output>
          <button aria-label="Une personne de plus" onClick={() => definirPersonnes(personnes + 1)}>
            +
          </button>
        </div>
        <p>
          {personnes > 1
            ? `À ${personnes}, cela fait ${formaterF(Math.ceil(somme / personnes))} chacun${somme % personnes ? " environ" : ""}.`
            : "Une seule personne paie."}
        </p>
      </div>
      <button className="bouton large" disabled={choisies.length === 0} onClick={() => payer(choisies)}>
        Encaisser {formaterF(somme)}
      </button>
      <button className="bouton creux large" disabled={choisies.length === 0} onClick={() => print()}>
        Imprimer l’addition
      </button>
      <button className="retour" onClick={retour}>
        Retour à la commande
      </button>
      {createPortal(
        <Papier titre={`Addition, ${titre}`} entreprise={etat.entreprise!} lignes={choisies} total={somme} faiteLe={Date.now()} />,
        document.body,
      )}
    </div>
  );
}
