import { nouvelId, type Corps } from "@fiessou/noyau";

import type { Evenement, Personnage, Plateau } from "./plateau.ts";

/** Un point mobile money inventé, avec une semaine de dépôts et de retraits. */
export async function semerMobile(plateau: Plateau): Promise<Personnage[]> {
  const entreprise = nouvelId();
  const [email, telephone, agente] = ["kiosque@exemple.ci", "+2250700000003", "+2250500000031"];
  const patron = await plateau.inscrire("Moussa Traoré", email, telephone);
  await patron(`/entreprises/${entreprise}`, { nom: "Traoré Cash", metier: "mobile", taille: "solo" }, "PUT");
  await patron(
    `/entreprises/${entreprise}`,
    { adresse: "Marché d’Adjamé, Abidjan", telephone: "07 00 00 00 03", slogan: "Dépôt, retrait, crédit", couleur: "#1f4e8c", accent: "#f2b632" },
    "PATCH",
  );
  const affectations = [{ entrepriseId: entreprise, poste: "Agent de guichet", service: null, acces: "vendeur" }];
  const fiche = { nom: "Aminata Koné", telephone: agente, affectations, payeePar: entreprise, salaire: 80_000 };
  await patron(`/personnel/${nouvelId()}`, fiche, "PUT");
  const aminata = await plateau.employe(agente);

  // Taux inventés : chaque opérateur fixe les siens.
  const reseau = (compte: string, taux: number) => ({ actif: true, compte, taux });
  const depart = (montant: number, vers: "especes" | "wave" | "orange" | "mtn" | "moov"): Evenement => ({
    type: "fonds.mouvement",
    corps: { montant, de: null, vers, motif: "Solde d’ouverture" },
    ilYA: 8,
  });
  await plateau.noter(entreprise, patron, [
    {
      type: "mobile.reglages",
      corps: {
        plafond: 300_000,
        reseaux: {
          wave: reseau("07 00 00 00 03", 40),
          orange: reseau("07 00 00 00 04", 50),
          mtn: reseau("05 00 00 00 03", 50),
          moov: reseau("01 00 00 00 03", 60),
        },
      },
      ilYA: 8,
    },
    depart(1_500_000, "especes"),
    depart(900_000, "wave"),
    depart(700_000, "orange"),
    depart(400_000, "mtn"),
    depart(250_000, "moov"),
    { type: "fonds.mouvement", corps: { montant: 200_000, de: "especes", vers: "wave", motif: "Achat d’UV" }, ilYA: 3 },
    { type: "depense", corps: { montant: 15_000, motif: "Loyer", moyen: "especes" }, ilYA: 4 },
    { type: "mobile.commission", corps: { reseau: "orange", montant: 18_500 }, ilYA: 2 },
    { type: "mobile.commission", corps: { reseau: "wave", montant: 12_000 }, ilYA: 1.5 },
  ]);

  const transaction = (t: Pick<Corps<"mobile.transaction">, "genre" | "reseau" | "montant"> & Partial<Corps<"mobile.transaction">>, ilYA: number): Evenement => ({
    type: "mobile.transaction",
    corps: { transactionId: nouvelId(), client: { numero: "+2250700000051" }, ...t },
    ilYA,
  });
  const SUITE = [
    ["depot", "wave", 25_000],
    ["retrait", "orange", 40_000],
    ["depot", "orange", 10_000],
    ["credit", "mtn", 1_000],
    ["retrait", "wave", 60_000],
    ["transfert", "wave", 15_000],
    ["depot", "mtn", 30_000],
    ["retrait", "moov", 20_000],
    ["credit", "orange", 500],
    ["retrait", "mtn", 35_000],
    ["depot", "moov", 5_000],
  ] as const;
  const passees: Evenement[] = [];
  for (let jour = 6; jour >= 1; jour--)
    for (let i = 0; i < 8; i++) {
      const rang = jour * 8 + i;
      const [genre, choisi, montant] = SUITE[rang % SUITE.length]!;
      const client = { numero: `+22507000000${60 + (rang % 30)}` };
      passees.push(transaction({ genre, reseau: choisi, montant, client }, jour - i / 24));
    }
  const minutes = (n: number) => n / 1440;
  await plateau.noter(entreprise, aminata, passees);
  await plateau.noter(entreprise, aminata, [
    transaction({ genre: "depot", reseau: "wave", montant: 50_000, client: { numero: "+2250700000071", nom: "Mme Aka" } }, minutes(55)),
    transaction({ genre: "retrait", reseau: "orange", montant: 30_000, client: { numero: "+2250700000072" }, reference: "CO.1227.1105" }, minutes(38)),
    transaction({ genre: "facture", reseau: "mtn", montant: 18_250, client: { numero: "Contrat 4410 2298", nom: "M. Yao" } }, minutes(21)),
    transaction(
      { genre: "retrait", reseau: "wave", montant: 450_000, client: { numero: "+2250700000073", nom: "M. Bamba" }, aValider: true },
      minutes(4),
    ),
  ]);

  const nom = "Traoré Cash";
  return [
    { cle: "cash-patron", entreprise: nom, nom: "Moussa Traoré", role: "Patron", entrer: plateau.entrerPatron(email) },
    { cle: "cash-agente", entreprise: nom, nom: "Aminata Koné", role: "Agent de guichet", entrer: plateau.entrerEmploye(agente) },
  ];
}
