import { ajouterJours, joursEntre, jourSemaine } from "../calendrier.ts";
import { nomDeFiche, statutDe, type Fiche, type Valeurs } from "./registres.ts";
import { CATEGORIES_VEHICULE } from "./vehicules.ts";

/**
 * Courses, livraisons et locations, reprises de Tobi Drive.
 *
 * Tout se tient en fiches (voir `registres-liste.ts`). Ici, seulement les
 * calculs : prix d'une course, prix d'une location, disponibilités.
 */

export type Usage = "courses" | "livraisons";
/** L'aller-retour compte deux trajets, moins 10 %. */
const REMISE_RETOUR = 10;
/** Un chauffeur attendu à deux endroits à moins d'une heure d'écart est signalé. */
export const DUREE_COURSE = 3_600_000;

const nombre = (v: Valeurs[string] | undefined) => (typeof v === "number" ? v : 0);
const idDe = (v: Valeurs[string] | undefined) => (v && typeof v === "object" && "id" in v ? v.id : null);
const nomDe = (v: Valeurs[string] | undefined) => (v && typeof v === "object" && "nom" in v ? v.nom : null);
const simple = (t: unknown) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export interface Trajet {
  usage: Usage;
  categorie: string;
  depart: string;
  arrivee: string;
  jour: string;
  heure: string;
  /** En kilomètres, pour un aller. */
  distance: number;
  allerRetour: boolean;
  passagers: number;
  /** Les suppléments choisis, avec leur nombre. */
  supplements: { id: string; nombre: number }[];
}
export interface Devis {
  lignes: { nom: string; montant: number }[];
  total: number;
}

/** Le forfait de ce trajet, dans un sens ou dans l'autre. */
export const forfaitPour = (t: Pick<Trajet, "usage" | "categorie" | "depart" | "arrivee">, fiches: readonly Fiche[]) => {
  const [a, b] = [simple(t.depart), simple(t.arrivee)];
  return fiches.find((f) => {
    if (f.registre !== "forfaits" || f.valeurs.usage !== t.usage || f.valeurs.categorie !== t.categorie) return false;
    const [d, r] = [simple(f.valeurs.depart), simple(f.valeurs.arrivee)];
    return (a === d && b === r) || (a === r && b === d);
  });
};

/** Une plage de 22:00 à 06:00 passe minuit ; ses jours sont ceux de l'heure de départ. */
export function majorationVaut(v: Valeurs, jour: string, heure: string): boolean {
  const n = jourSemaine(jour);
  if (v.jours === "semaine" && n > 5) return false;
  if (v.jours === "weekend" && n < 6) return false;
  if (v.jours === "dimanche" && n !== 7) return false;
  const debut = (v.debut as string) || "00:00";
  const fin = (v.fin as string) || "24:00";
  return debut <= fin ? heure >= debut && heure < fin : heure >= debut || heure < fin;
}

/**
 * Le prix proposé, ligne par ligne. Null s'il manque un tarif : on tape alors
 * le prix convenu. Un forfait remplace le kilomètre et ses majorations.
 */
export function chiffrer(t: Trajet, fiches: readonly Fiche[]): Devis | null {
  const lignes: Devis["lignes"] = [];
  const forfait = forfaitPour(t, fiches);
  if (forfait) lignes.push({ nom: `Forfait ${nomDeFiche(forfait)}`, montant: nombre(forfait.valeurs.prix) });
  else {
    // Les fiches arrivent de la plus récente à la plus ancienne : le dernier prix saisi vaut.
    const tarif = fiches.find((f) => f.registre === "prix_km" && f.valeurs.usage === t.usage && f.valeurs.categorie === t.categorie);
    if (!tarif || t.distance <= 0) return null;
    const base = t.distance * nombre(tarif.valeurs.prix);
    lignes.push({ nom: `${t.distance} km`, montant: base });
    for (const m of fiches.filter((f) => f.registre === "majorations" && t.heure && majorationVaut(f.valeurs, t.jour, t.heure))) {
      const valeur = nombre(m.valeurs.valeur);
      lignes.push({ nom: nomDeFiche(m), montant: m.valeurs.mode === "pourcent" ? Math.round((base * valeur) / 100) : valeur });
    }
  }
  for (const { id, nombre: combien } of t.supplements) {
    const s = fiches.find((f) => f.id === id);
    if (!s || combien <= 0) continue;
    const fois = s.valeurs.mode === "passager" ? Math.max(1, t.passagers) : combien;
    lignes.push({ nom: fois > 1 ? `${fois} × ${nomDeFiche(s)}` : nomDeFiche(s), montant: fois * nombre(s.valeurs.prix) });
  }
  const aller = lignes.reduce((s, l) => s + l.montant, 0);
  if (!t.allerRetour) return { lignes, total: aller };
  const total = Math.round((aller * 2 * (100 - REMISE_RETOUR)) / 100);
  return { lignes: [...lignes, { nom: `Retour, moins ${REMISE_RETOUR} % sur le tout`, montant: total - aller }], total };
}

/** L'instant prévu, à l'heure de l'appareil. */
export const prevueLe = (f: Pick<Fiche, "valeurs">) => new Date(`${f.valeurs.date}T${f.valeurs.heure || "00:00"}`).getTime();
export const estTrajet = (f: Pick<Fiche, "registre">) => f.registre === "courses" || f.registre === "livraisons";
export const chauffeurDe = (f: Pick<Fiche, "valeurs">) => idDe(f.valeurs.chauffeur);
export const enChemin = (f: Fiche) => estTrajet(f) && !statutDe(f)?.clos && f.statut !== "a_faire";

/** L'autre trajet promis au même chauffeur à la même heure. On prévient, le bureau tranche. */
export const trajetVoisin = (chauffeurId: string, quand: number, fiches: readonly Fiche[], sauf?: string): Fiche | undefined =>
  fiches.find(
    (f) =>
      f.id !== sauf && estTrajet(f) && chauffeurDe(f) === chauffeurId && !statutDe(f)?.clos && Math.abs(prevueLe(f) - quand) < DUREE_COURSE,
  );

/** Qui peut prendre ce trajet : ceux qui travaillent, les plus libres d'abord. */
export const chauffeursPour = (usage: Usage, fiches: readonly Fiche[]) =>
  fiches
    .filter((f) => f.registre === "chauffeurs" && (f.valeurs.activite === "deux" || f.valeurs.activite === usage))
    .filter((f) => f.statut === "disponible" || f.statut === "indisponible")
    .sort(
      (a, b) => Number(a.statut !== "disponible") - Number(b.statut !== "disponible") || nomDeFiche(a).localeCompare(nomDeFiche(b), "fr"),
    );

/** Un jour entamé est dû : du 3 à 10 h au 5 à 10 h fait deux jours, à 11 h en fait trois. */
export function joursDeLocation(debut: number, fin: number): number {
  return Math.max(1, Math.ceil((fin - debut) / 86_400_000));
}

/** Le meilleur prix pour le client : mois, semaines et jours, sans dépasser le palier suivant. */
export function prixLocation(jours: number, v: Valeurs): number {
  const jour = nombre(v.jour);
  const paliers = [
    [30, nombre(v.mois)],
    [7, nombre(v.semaine)],
  ] as const;
  let meilleurs = Array.from({ length: jours + 1 }, (_, n) => n * jour);
  for (const [duree, prix] of paliers)
    if (prix > 0)
      meilleurs = meilleurs.reduce<number[]>((faits, seul, n) => {
        faits.push(n === 0 ? 0 : Math.min(seul, prix + (faits[Math.max(0, n - duree)] ?? 0)));
        return faits;
      }, []);
  return meilleurs[jours]!;
}

/** Ce qui occupe déjà ce véhicule sur la période : une location ou une indisponibilité. */
export function occupations(vehiculeId: string, debut: number, fin: number, fiches: readonly Fiche[], sauf?: string): Fiche[] {
  return fiches.filter((f) => {
    if (f.id === sauf || idDe(f.valeurs.vehicule) !== vehiculeId || statutDe(f)?.clos) return false;
    if (f.registre !== "locations" && f.registre !== "indisponibilites") return false;
    const [d, a] =
      f.registre === "locations"
        ? [prevueLe(f), new Date(`${f.valeurs.fin}T${f.valeurs.heure_fin}`).getTime()]
        : [new Date(`${f.valeurs.date}T00:00`).getTime(), new Date(`${ajouterJours(f.valeurs.fin as string, 1)}T00:00`).getTime()];
    return d < fin && debut < a;
  });
}

/** Les jours d'une course qui se répète. Jours ISO : 1 = lundi … 7 = dimanche. */
export const repetitions = (debut: string, fin: string, jours: readonly number[]) =>
  fin < debut ? [] : joursEntre(debut, fin).filter((j) => jours.includes(jourSemaine(j)));
export const REPETITIONS_MAX = 60;

/** Ouvre le trajet dans Google Maps, avec sa distance et la circulation. */
export const itineraire = (depart: string, arrivee: string) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(depart)}&destination=${encodeURIComponent(arrivee)}&travelmode=driving`;

interface Part {
  nom: string;
  nombre: number;
  montant: number;
}
export interface BilanTransport {
  /** Ce qui n'est pas annulé : le prix demandé et ce qui est déjà rentré. */
  montant: number;
  encaisse: number;
  parActivite: (Part & { annulees: number })[];
  parChauffeur: (Part & { encaisse: number })[];
  parCategorie: Part[];
}
const ACTIVITES = { courses: "Courses", livraisons: "Livraisons", locations: "Locations" };

/** Le mois d'un transporteur : par activité, par chauffeur, par catégorie de véhicule. */
export function bilanTransport(mois: string, fiches: readonly Fiche[]): BilanTransport {
  const duMois = fiches.filter((f) => f.registre in ACTIVITES && String(f.valeurs.date).startsWith(mois));
  const faites = duMois.filter((f) => statutDe(f)?.clos !== "mal");
  const montantDe = (liste: readonly Fiche[]) => liste.reduce((s, f) => s + nombre(f.valeurs.prix), 0);
  const encaisse = (liste: readonly Fiche[]) =>
    liste.reduce((s, f) => s + f.encaissements.reduce((t, x) => t + (x.moyen ? x.montant : 0), 0), 0);
  const ranger = (cle: (f: Fiche) => string, nom: (f: Fiche) => string) => {
    const groupes = new Map<string, Fiche[]>();
    for (const f of faites.filter(estTrajet)) groupes.set(cle(f), [...(groupes.get(cle(f)) ?? []), f]);
    return [...groupes.values()]
      .map((g) => ({ nom: nom(g[0]!), nombre: g.length, montant: montantDe(g), encaisse: encaisse(g) }))
      .sort((a, b) => b.montant - a.montant);
  };
  return {
    montant: montantDe(faites),
    encaisse: encaisse(faites),
    parActivite: Object.entries(ACTIVITES).map(([registre, nom]) => {
      const siennes = faites.filter((f) => f.registre === registre);
      const toutes = duMois.filter((f) => f.registre === registre).length;
      return { nom, nombre: siennes.length, montant: montantDe(siennes), annulees: toutes - siennes.length };
    }),
    parChauffeur: ranger(
      (f) => chauffeurDe(f) ?? "",
      (f) => nomDe(f.valeurs.chauffeur) ?? "Sans chauffeur",
    ),
    parCategorie: ranger(
      (f) => String(f.valeurs.categorie),
      (f) => CATEGORIES_VEHICULE[f.valeurs.categorie as keyof typeof CATEGORIES_VEHICULE] ?? "Autre",
    ).map(({ encaisse: _, ...x }) => x),
  };
}

/** La fiche de chauffeur d'une personne du personnel. */
export const ficheChauffeur = (personneId: string | null, fiches: readonly Fiche[]) =>
  personneId === null ? undefined : fiches.find((f) => f.registre === "chauffeurs" && idDe(f.valeurs.conducteur) === personneId);
/** Affecter : le trajet part chez la personne qui conduit, si elle a un accès. */
export const confier = (v: Valeurs, chauffeur: Fiche | undefined): Valeurs => ({
  ...v,
  chauffeur: chauffeur ? { id: chauffeur.id, nom: nomDeFiche(chauffeur) } : null,
  conducteur: chauffeur?.valeurs.conducteur ?? null,
  vehicule: chauffeur?.valeurs.vehicule ?? null,
});
