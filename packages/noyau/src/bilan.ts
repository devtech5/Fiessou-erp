import type { Ecriture } from "./depot.ts";

export interface Bilan {
  encaisse: number;
  depense: number;
  /** Encaissé moins dépensé : ce qui reste dans la poche, pas le bénéfice. */
  reste: number;
  /** Vendu à crédit sur la période, pas encore encaissé ce jour-là. */
  aCredit: number;
  parMoyen: { nom: string; montant: number }[];
  parMotif: { nom: string; montant: number }[];
}

export function bilan(ecritures: readonly Ecriture[]): Bilan {
  const entrees = ecritures.filter((e) => e.genre === "vente" || e.genre === "reglement" || e.genre === "commission");
  const depenses = ecritures.filter((e) => e.genre === "depense");
  const [encaisse, depense] = [somme(entrees), somme(depenses)];
  return {
    encaisse,
    depense,
    reste: encaisse - depense,
    aCredit: somme(ecritures.filter((e) => e.genre === "credit")),
    parMoyen: grouper(entrees, (e) => e.moyen),
    parMotif: grouper(depenses, (e) => e.motif ?? e.libelle),
  };
}

const somme = (liste: readonly Ecriture[]) => liste.reduce((s, e) => s + e.montant, 0);

function grouper(liste: readonly Ecriture[], cle: (e: Ecriture) => string) {
  const totaux = new Map<string, number>();
  for (const e of liste) totaux.set(cle(e), (totaux.get(cle(e)) ?? 0) + e.montant);
  return [...totaux].map(([nom, montant]) => ({ nom, montant })).sort((a, b) => b.montant - a.montant);
}

const GENRES = { vente: "Vente", credit: "Vente à crédit", depense: "Dépense", reglement: "Crédit remboursé", commission: "Commission" } as const;

/** Tableau pour Excel : point-virgule et marque d'encodage, comme l'attend un Excel français. */
export function enCsv(lignes: readonly (readonly (string | number)[])[]): string {
  const cellule = (v: string | number) => {
    // Une cellule qui commence par = + - @ serait exécutée comme une formule.
    const texte = typeof v === "number" ? String(v) : v.replace(/^[=+\-@\t\r]/, "'$&");
    return /[";\n\r]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
  };
  return "\uFEFF" + lignes.map((l) => l.map(cellule).join(";")).join("\r\n");
}

export function versCsv(ecritures: readonly Ecriture[]): string {
  const lignes = ecritures.map((e) => {
    const quand = new Date(e.le);
    return [
      quand.toLocaleDateString("fr-FR"),
      quand.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      GENRES[e.genre],
      e.libelle,
      e.client ?? "",
      e.moyen,
      e.montant,
      // Une vente à crédit ne fait rien entrer en caisse : la colonne s'additionne sans rien compter deux fois.
      e.genre === "credit" ? 0 : e.genre === "depense" ? -e.montant : e.montant,
      e.auteur ?? "",
    ];
  });
  return enCsv([
    ["Date", "Heure", "Type", "Détail", "Client", "Paiement", "Montant en F CFA", "Entré ou sorti de la caisse", "Noté par"],
    ...lignes,
  ]);
}
