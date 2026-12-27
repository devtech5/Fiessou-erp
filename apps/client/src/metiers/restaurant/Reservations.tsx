import { useState } from "react";

import { enConflit, enRetard, jourDe, nouvelId, tablesLibres, type EtatRestaurant, type Reservation } from "@fiessou/noyau";

import { lireTelephone } from "../../ecrans/Clients.tsx";
import { noter } from "../../magasin.ts";
import { Erreur, grouper, heure, useAction, type PropsEcran } from "../../outils.tsx";

const JOUR = 86_400_000;
function nomDuJour(instant: number) {
  if (jourDe(instant) === jourDe(Date.now())) return "Aujourd’hui";
  if (jourDe(instant) === jourDe(Date.now() + JOUR)) return "Demain";
  const nom = new Date(instant).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}
const personnes = (n: number) => `${n} personne${n > 1 ? "s" : ""}`;

export function Reservations({ etat }: PropsEcran) {
  const { reservations, tables } = etat.restaurant!;
  const [choix, definirChoix] = useState<string | null>(null);
  const { enCours, erreur, lancer } = useAction();
  const choisie = reservations.find((r) => r.id === choix) ?? null;
  if (choix === "nouvelle" || choisie) return <Fiche key={choix} reservation={choisie} etat={etat} fermer={() => definirChoix(null)} />;

  const nomTable = (id: string | null) => tables.find((t) => t.id === id)?.nom;
  const venue = (r: Reservation, e: Reservation["etat"]) => lancer(() => noter("reservation.etat", { reservationId: r.id, etat: e }));
  return (
    <>
      <h1>Réservations</h1>
      <button className="bouton large" onClick={() => definirChoix("nouvelle")}>
        Noter une réservation
      </button>
      <Erreur texte={erreur} />
      {reservations.length === 0 && (
        <p className="doux">Quand un client appelle pour réserver, notez-le ici. Sa table s’affichera sur le plan.</p>
      )}
      {grouper(reservations, (r) => nomDuJour(r.debut)).map(([jour, liste]) => (
        <section key={jour} className="pile">
          <h2>{jour}</h2>
          <ul className="liste">
            {liste.map((r) => (
              <li key={r.id}>
                <b>{heure(r.debut)}</b>
                <div className="pousse">
                  {r.nom}
                  <p className="doux">
                    {personnes(r.personnes)}, {nomTable(r.tableId) ? `table ${nomTable(r.tableId)}` : "table à choisir"}
                    {r.note && `, ${r.note}`}
                  </p>
                  {enRetard(r, Date.now()) && <strong className="precision">En retard</strong>}
                  {enConflit(r, reservations) && <strong className="precision bloc">Cette table est promise deux fois</strong>}
                </div>
                {r.etat === "attendue" ? (
                  <>
                    <button className="lien" aria-label={`Modifier la réservation de ${r.nom}`} onClick={() => definirChoix(r.id)}>
                      Modifier
                    </button>
                    {jour === "Aujourd’hui" && (
                      <button
                        className="bouton"
                        disabled={enCours}
                        onClick={() =>
                          void venue(r, "arrivee").then(() => {
                            if (nomTable(r.tableId)) location.hash = `table-${r.tableId}`;
                          })
                        }
                      >
                        Arrivé
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <span className="doux">{r.etat === "arrivee" ? "Arrivé" : "Pas venu"}</span>
                    <button className="lien" disabled={enCours} onClick={() => void venue(r, "attendue")}>
                      Remettre en attente
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

function Fiche({ reservation, etat, fermer }: { reservation: Reservation | null; etat: PropsEcran["etat"]; fermer: () => void }) {
  const resto: EtatRestaurant = etat.restaurant!;
  const [nom, definirNom] = useState(reservation?.nom ?? "");
  const [telephone, definirTelephone] = useState(reservation?.telephone ?? "");
  const [combien, definirCombien] = useState(reservation?.personnes ?? 2);
  const [jour, definirJour] = useState(jourDe(reservation?.debut ?? Date.now()));
  const [heureVoulue, definirHeure] = useState(reservation ? heure(reservation.debut) : "");
  const [tableId, definirTable] = useState(reservation?.tableId ?? null);
  const { enCours, erreur, lancer } = useAction();
  const debut = jour && heureVoulue ? new Date(`${jour}T${heureVoulue}`).getTime() : null;
  const libres = debut ? tablesLibres(resto, { debut, personnes: combien, sauf: reservation?.id }) : [];
  // Changer l'heure ou le nombre peut rendre la table choisie indisponible.
  const table = libres.find((t) => t.id === tableId) ?? null;
  const date = debut && `${nomDuJour(debut).toLowerCase()} à ${heure(debut)}`;
  const confirmation = `Bonjour ${nom}, ${etat.entreprise!.nom} vous attend ${date}, pour ${personnes(combien)}. À bientôt.`;
  const finir = (e: Reservation["etat"]) =>
    lancer(async () => {
      await noter("reservation.etat", { reservationId: reservation!.id, etat: e });
      fermer();
    });
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void lancer(async () => {
          if (!debut) throw new Error("Donnez le jour et l’heure.");
          if (!reservation && debut < Date.now() - 3_600_000) throw new Error("Cette heure est déjà passée.");
          await noter("reservation.enregistree", {
            reservationId: reservation?.id ?? nouvelId(),
            nom,
            telephone: lireTelephone(telephone),
            personnes: combien,
            debut,
            tableId: table?.id ?? null,
            note: String(f.get("note")),
          });
          fermer();
        });
      }}
    >
      <h1>{reservation ? `Réservation de ${reservation.nom}` : "Nouvelle réservation"}</h1>
      <label className="champ">
        Nom du client
        <input
          required
          pattern=".*\S.*"
          maxLength={80}
          list="clients"
          autoComplete="off"
          value={nom}
          onChange={(e) => {
            definirNom(e.target.value);
            // Un client déjà connu n'a pas à redonner son numéro.
            const connu = etat.clients.find((c) => c.nom === e.target.value);
            if (connu?.telephone) definirTelephone(connu.telephone);
          }}
        />
        <datalist id="clients">
          {etat.clients.map((c) => (
            <option key={c.id} value={c.nom} />
          ))}
        </datalist>
      </label>
      <label className="champ">
        Son numéro (facultatif)
        <input type="tel" value={telephone} onChange={(e) => definirTelephone(e.target.value)} autoComplete="off" />
      </label>
      <div className="champ">
        <span id="combien">Combien de personnes ?</span>
        <div className="compteur" role="group" aria-labelledby="combien">
          <button type="button" aria-label="Une personne de moins" disabled={combien <= 1} onClick={() => definirCombien(combien - 1)}>
            −
          </button>
          <output>{combien}</output>
          <button type="button" aria-label="Une personne de plus" disabled={combien >= 200} onClick={() => definirCombien(combien + 1)}>
            +
          </button>
        </div>
      </div>
      <div className="deux">
        <label className="champ">
          Jour
          <input
            type="date"
            required
            min={reservation ? undefined : jourDe(Date.now())}
            value={jour}
            onChange={(e) => definirJour(e.target.value)}
          />
        </label>
        <label className="champ">
          Heure
          <input type="time" required value={heureVoulue} onChange={(e) => definirHeure(e.target.value)} />
        </label>
      </div>
      {debut !== null && (
        <fieldset>
          <legend>
            <h2>Quelle table ?</h2>
          </legend>
          {libres.length === 0 && (
            <p className="doux">
              Aucune table libre n’a assez de chaises à cette heure. Vous pouvez noter la réservation et rapprocher des tables.
            </p>
          )}
          <div className="pastilles larges">
            {libres.map((t) => (
              <button key={t.id} type="button" aria-pressed={table?.id === t.id} onClick={() => definirTable(t.id)}>
                Table {t.nom}
                <span className="bloc petit">
                  {t.salle}, {t.places} places
                </span>
              </button>
            ))}
            <button type="button" aria-pressed={!table} onClick={() => definirTable(null)}>
              Choisir plus tard
            </button>
          </div>
        </fieldset>
      )}
      <label className="champ">
        Précision (facultatif)
        <input
          name="note"
          maxLength={200}
          defaultValue={reservation?.note}
          placeholder="Anniversaire, près de la fenêtre…"
          autoComplete="off"
        />
      </label>
      <Erreur texte={erreur} />
      <button className="bouton large" disabled={enCours}>
        Enregistrer
      </button>
      {reservation && (
        <>
          {reservation.telephone && debut && (
            <a
              className="bouton creux large"
              href={`https://wa.me/${reservation.telephone.slice(1)}?text=${encodeURIComponent(confirmation)}`}
              target="_blank"
              rel="noreferrer"
            >
              Confirmer par WhatsApp
            </a>
          )}
          <div className="rang">
            <button type="button" className="bouton creux pousse" disabled={enCours} onClick={() => void finir("absente")}>
              Il n’est pas venu
            </button>
            <button type="button" className="bouton creux pousse" disabled={enCours} onClick={() => void finir("annulee")}>
              Annuler la réservation
            </button>
          </div>
        </>
      )}
      <button type="button" className="lien" onClick={fermer}>
        Retour
      </button>
    </form>
  );
}
