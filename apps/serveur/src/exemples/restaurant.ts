import { dessinerPlan, nouvelId, type Moyen } from "@fiessou/noyau";

import logos from "./logos.json" with { type: "json" };
import type { Evenement, Personnage, Plateau } from "./plateau.ts";
/** Images dessinées par le module Restaurant du client : aucune photo empruntée. */
import plats from "./plats.json" with { type: "json" };

/** Un restaurant inventé, en plein service. */
export async function semerRestaurant(plateau: Plateau): Promise<Personnage[]> {
  const entreprise = nouvelId();
  const [email, telephone, serveuse, gerant] = ["patronne@exemple.ci", "+2250700000002", "+2250500000021", "+2250500000022"];
  const patronne = await plateau.inscrire("Awa Kouadio", email, telephone);
  await patronne(`/entreprises/${entreprise}`, { nom: "Chez Awa", metier: "restaurant", taille: "equipe" }, "PUT");
  const reglages = {
    adresse: "Yopougon, Abidjan",
    telephone: "07 00 00 00 02",
    slogan: "Le goût du pays",
    couleur: "#9b1c28",
    accent: "#e2a01e",
    logo: logos.restaurant,
  };
  await patronne(`/entreprises/${entreprise}`, reglages, "PATCH");
  for (const [nom, poste, acces, numero, salaire] of [
    ["Fatou Diallo", "Serveuse", "vendeur", serveuse, 90_000],
    ["Yves Kacou", "Chef de salle", "gerant", gerant, 180_000],
  ] as const) {
    const affectations = [{ entrepriseId: entreprise, poste, service: null, acces }];
    await patronne(`/personnel/${nouvelId()}`, { nom, telephone: numero, affectations, payeePar: entreprise, salaire }, "PUT");
  }
  const fatou = await plateau.employe(serveuse);

  const carte = plats.map((p) => ({ ...p, id: nouvelId() }));
  const tables = dessinerPlan([
    { nom: "Salle", tables: 6, places: 4 },
    { nom: "Terrasse", tables: 4, places: 2 },
    { nom: "Salon privé", tables: 2, places: 8 },
  ]).map((t) => ({ id: nouvelId(), ...t }));
  const plat = (debut: string) => carte.find((p) => p.nom.startsWith(debut))!;
  const table = (nom: string) => tables.find((t) => t.nom === nom)!.id;
  await plateau.noter(entreprise, patronne, [
    ...carte.flatMap(({ id, nom, prix, rubrique, description, poste, image }): Evenement[] => [
      { type: "article.enregistre", corps: { articleId: id, nom, prix, retire: false }, ilYA: 25 },
      {
        type: "plat.enregistre",
        corps: { articleId: id, rubrique, description, poste: poste === "bar" ? "bar" : "cuisine" },
        ilYA: 25,
      },
      { type: "plat.photo", corps: { articleId: id, image }, ilYA: 25 },
    ]),
    ...tables.map(({ id, ...t }): Evenement => ({ type: "table.enregistree", corps: { tableId: id, ...t, retire: false }, ilYA: 25 })),
  ]);

  const lignes = (choix: [string, number][]) =>
    choix.map(([nom, quantite]) => ({ articleId: plat(nom).id, nom: plat(nom).nom, prix: plat(nom).prix, quantite }));
  const vente = (choix: [string, number][], moyen: Moyen, ilYA: number): Evenement => {
    const l = lignes(choix);
    const total = l.reduce((s, x) => s + x.prix * x.quantite, 0);
    return { type: "vente", corps: { lignes: l, total, paiement: { genre: "comptant", moyen } }, ilYA };
  };
  const MENUS: [string, number][][] = [
    [
      ["Poulet", 2],
      ["Bissap", 2],
    ],
    [
      ["Attiéké", 1],
      ["Jus", 1],
    ],
    [
      ["Poisson", 1],
      ["Alloco", 2],
      ["Eau", 1],
    ],
    [
      ["Foutou", 3],
      ["Eau", 1],
    ],
    [
      ["Brochettes", 2],
      ["Bissap", 3],
    ],
    [
      ["Kedjenou", 2],
      ["Riz", 1],
      ["Jus", 3],
    ],
  ];
  const MOYENS: Moyen[] = ["especes", "wave", "orange", "especes", "mtn"];
  const passees: Evenement[] = [];
  for (let jour = 6; jour >= 1; jour--)
    for (let i = 0; i < 5; i++)
      passees.push(vente(MENUS[(jour * 5 + i * 7) % MENUS.length]!, MOYENS[(jour + i) % MOYENS.length]!, jour - i / 24));
  await plateau.noter(entreprise, fatou, passees);

  const kone = { id: nouvelId(), nom: "M. Koné" };
  const credit = lignes([
    ["Poulet", 2],
    ["Eau", 1],
  ]);
  await plateau.noter(entreprise, patronne, [
    { type: "depense", corps: { montant: 85_000, motif: "Marchandise", moyen: "especes" }, ilYA: 5 },
    { type: "depense", corps: { montant: 22_000, motif: "Électricité, eau", moyen: "orange" }, ilYA: 3 },
    { type: "depense", corps: { montant: 64_000, motif: "Marchandise", moyen: "especes" }, ilYA: 1.2 },
    { type: "client.enregistre", corps: { clientId: kone.id, nom: kone.nom, telephone: "+2250700000099", retire: false }, ilYA: 4 },
    {
      type: "vente",
      corps: { lignes: credit, total: credit.reduce((s, l) => s + l.prix * l.quantite, 0), client: kone, paiement: { genre: "credit" } },
      ilYA: 4,
    },
  ]);

  // Le service en cours : une table dans chaque état.
  const minutes = (n: number) => n / 1440;
  const bon = (
    nom: string,
    poste: "cuisine" | "bar",
    choix: [string, number][],
    etat: "prepare" | "pret" | "servi",
    ilYA: number,
    note = "",
  ) => {
    const bonId = nouvelId();
    const commande: Evenement = {
      type: "commande.bon",
      corps: {
        bonId,
        commandeId: commandes.get(nom) ?? commandes.set(nom, nouvelId()).get(nom)!,
        tableId: table(nom),
        nom: null,
        poste,
        lignes: lignes(choix).map((l, i) => ({ ...l, ligneId: nouvelId(), note: i === 0 ? note : "" })),
      },
      ilYA: minutes(ilYA),
    };
    return etat === "prepare"
      ? [commande]
      : [commande, { type: "bon.etat", corps: { bonId, etat }, ilYA: minutes(ilYA / 2) } satisfies Evenement];
  };
  const commandes = new Map<string, string>();
  const dansHeures = (h: number) => Math.ceil((Date.now() + h * 3_600_000) / 900_000) * 900_000;
  const reservation = (nom: string, personnes: number, debut: number, t: string, note = ""): Evenement => ({
    type: "reservation.enregistree",
    corps: { reservationId: nouvelId(), nom, telephone: null, personnes, debut, tableId: table(t), note },
  });
  await plateau.noter(entreprise, fatou, [
    vente(
      [
        ["Attiéké", 2],
        ["Bissap", 2],
      ],
      "wave",
      minutes(50),
    ),
    ...bon(
      "1",
      "cuisine",
      [
        ["Poulet", 2],
        ["Alloco", 1],
      ],
      "prepare",
      6,
      "Sans piment",
    ),
    ...bon("1", "bar", [["Bissap", 2]], "servi", 6),
    ...bon(
      "4",
      "cuisine",
      [
        ["Poisson", 1],
        ["Kedjenou", 1],
      ],
      "pret",
      18,
    ),
    ...bon(
      "5",
      "cuisine",
      [
        ["Foutou", 2],
        ["Riz", 1],
      ],
      "servi",
      35,
    ),
    ...bon("8", "bar", [["Jus", 2]], "prepare", 2),
    reservation("Mme Aka", 4, dansHeures(1), "3"),
    reservation("Famille Yao", 8, dansHeures(26), "11", "Anniversaire"),
  ]);

  const nom = "Chez Awa";
  return [
    { cle: "awa-patron", entreprise: nom, nom: "Awa Kouadio", role: "Patronne", entrer: plateau.entrerPatron(email) },
    { cle: "awa-gerant", entreprise: nom, nom: "Yves Kacou", role: "Chef de salle", entrer: plateau.entrerEmploye(gerant) },
    { cle: "awa-serveuse", entreprise: nom, nom: "Fatou Diallo", role: "Serveuse", entrer: plateau.entrerEmploye(serveuse) },
  ];
}
