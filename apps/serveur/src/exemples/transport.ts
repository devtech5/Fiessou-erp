import {
  chiffrer,
  concernes,
  confier,
  heureDe,
  jourDe,
  joursDeLocation,
  nouvelId,
  prixLocation,
  registreDe,
  type Acces,
  type Fiche,
  type Moyen,
  type Usage,
  type Valeurs,
} from "@fiessou/noyau";

import logos from "./logos.json" with { type: "json" };
import type { Appel, Personnage, Plateau } from "./plateau.ts";

const HEURE = 3_600_000;
const JOUR = 24 * HEURE;
type Quelquun = { id: string; nom: string };

/** Une société de transport inventée : courses, livraisons et location, avec ses chauffeurs. */
export async function semerTransport(plateau: Plateau): Promise<Personnage[]> {
  const entreprise = nouvelId();
  const [email, telephone] = ["transport@exemple.ci", "+2250700000005"];
  const directrice = await plateau.inscrire("Rokia Sangaré", email, telephone);
  await directrice(`/entreprises/${entreprise}`, { nom: "Comoé Mobilité", metier: "transport", taille: "equipe" }, "PUT");
  await directrice(
    `/entreprises/${entreprise}`,
    {
      adresse: "Marcory, Abidjan",
      telephone: "07 00 00 00 05",
      slogan: "À l’heure, partout en ville",
      couleur: "#7a1f3d",
      accent: "#f4c542",
      logo: logos.transport,
    },
    "PATCH",
  );

  const equipe = new Map<string, Quelquun & { appel: Appel; numero: string }>();
  for (const [i, [nom, poste, acces, salaire]] of (
    [
      ["Désiré Kacou", "Régulateur", "vendeur", 220_000],
      ["Moussa Cissé", "Chauffeur", "employe", 160_000],
      ["Yves Gnamien", "Livreur", "employe", 120_000],
      ["Fatou Sylla", "Comptable", "comptable", 250_000],
    ] as [string, string, Acces, number][]
  ).entries()) {
    const id = nouvelId();
    const numero = `+22505000000${41 + i}`;
    const affectations = [{ entrepriseId: entreprise, poste, service: null, acces }];
    await directrice(`/personnel/${id}`, { nom, telephone: numero, affectations, payeePar: entreprise, salaire }, "PUT");
    equipe.set(nom.split(" ")[0]!, { id, nom, numero, appel: await plateau.employe(numero) });
  }
  const de = (prenom: string): Quelquun => ({ id: equipe.get(prenom)!.id, nom: equipe.get(prenom)!.nom });
  const desire = equipe.get("Désiré")!.appel;

  const compteurs = new Map<string, number>();
  const fiches: Fiche[] = [];
  /** Une fiche, ses étapes, puis ce que le client a payé. */
  async function fiche(
    registre: string,
    valeurs: Valeurs,
    ilYA: number,
    suite: { statuts?: string[]; paye?: number; moyen?: Moyen | "credit"; qui?: Appel } = {},
  ): Promise<Fiche> {
    const r = registreDe(registre)!;
    const rang = (compteurs.get(registre) ?? 0) + 1;
    compteurs.set(registre, rang);
    const numero = r.prefixe ? `${r.prefixe}02-${String(rang).padStart(6, "0")}` : null;
    const lien = { registre, ficheId: nouvelId(), pour: concernes(r, valeurs) };
    await plateau.noter(entreprise, directrice, [{ type: "fiche.creee", corps: { ...lien, numero, par: null, valeurs }, ilYA }]);
    const { statuts = [], paye, moyen = "especes", qui = directrice } = suite;
    // Les étapes se suivent dans l'ordre, entre la création et maintenant.
    const age = (i: number) => (ilYA * (statuts.length + 1 - i)) / (statuts.length + 3);
    for (const [i, statut] of statuts.entries())
      await plateau.noter(entreprise, qui, [{ type: "fiche.statut", corps: { ...lien, statut, note: "" }, ilYA: age(i) }]);
    if (paye)
      await plateau.noter(entreprise, moyen === "credit" ? desire : qui, [
        {
          type: "fiche.encaissee",
          corps: {
            ...lien,
            client: valeurs.client as Quelquun,
            montant: paye,
            libelle: `${r.nom.replace(/s$/, "")}, ${numero}, ${(valeurs.client as Quelquun).nom}`,
            paiement: moyen === "credit" ? { genre: "credit" } : { genre: "comptant", moyen },
          },
          ilYA: age(statuts.length),
        },
      ]);
    const f = { id: lien.ficheId, registre, valeurs, numero } as Fiche;
    fiches.unshift(f);
    return f;
  }

  const clients = new Map<string, Quelquun & { telephone: string }>();
  for (const [i, nom] of [
    "Hôtel Les Filaos",
    "Mme Adjoua Brou",
    "M. Karim Haddad",
    "Pharmacie du Marché",
    "Boutique Élégance",
    "M. Paul Tano",
  ].entries()) {
    const c = { id: nouvelId(), nom, telephone: `+22507000000${51 + i}` };
    clients.set(nom, c);
    await plateau.noter(entreprise, directrice, [
      { type: "client.enregistre", corps: { clientId: c.id, nom, telephone: c.telephone, retire: false }, ilYA: 20 },
    ]);
  }

  // Tarifs.
  for (const [categorie, usage, prix] of [
    ["berline", "courses", 500],
    ["van", "courses", 800],
    ["moto", "livraisons", 200],
    ["camionnette", "livraisons", 600],
  ] as const)
    await fiche("prix_km", { categorie, usage, prix }, 22);
  for (const [nom, depart, arrivee, categorie, usage, prix] of [
    ["Aéroport, Plateau", "Aéroport Félix Houphouët-Boigny", "Plateau", "berline", "courses", 10_000],
    ["Aéroport, Cocody", "Aéroport Félix Houphouët-Boigny", "Cocody", "berline", "courses", 12_000],
    ["Aéroport, Grand-Bassam", "Aéroport Félix Houphouët-Boigny", "Grand-Bassam", "van", "courses", 30_000],
  ] as const)
    await fiche("forfaits", { nom, depart, arrivee, categorie, usage, prix }, 22);
  await fiche("majorations", { nom: "Tarif de nuit", mode: "pourcent", valeur: 25, jours: "tous", debut: "22:00", fin: "06:00" }, 22);
  await fiche("supplements", { nom: "Siège enfant", prix: 2000, mode: "fixe" }, 22);
  await fiche("supplements", { nom: "Accueil avec pancarte", prix: 3000, mode: "fixe" }, 22);

  // Chauffeurs : deux du personnel, un livreur externe sans fiche de personnel.
  const chauffeur = (v: Valeurs) => fiche("chauffeurs", { permis: "", zone: "", ...v }, 21);
  const moussa = await chauffeur({
    nom: "Moussa Cissé",
    conducteur: de("Moussa"),
    telephone: equipe.get("Moussa")!.numero,
    activite: "courses",
    categorie: "berline",
    vehicule: "Toyota Corolla, 1234 AB 01",
    permis: "CI-000123",
    permis_fin: jourDe(Date.now() + 18 * JOUR),
    zone: "Abidjan sud",
  });
  const yves = await chauffeur({
    nom: "Yves Gnamien",
    conducteur: de("Yves"),
    telephone: equipe.get("Yves")!.numero,
    activite: "livraisons",
    categorie: "moto",
    vehicule: "Moto, 5678 CD 01",
    permis: "CI-000456",
    zone: "Cocody, Plateau",
  });
  const ange = await chauffeur({
    nom: "Ange Tapé",
    telephone: "+2250500000049",
    activite: "deux",
    categorie: "van",
    vehicule: "Van, 9012 EF 01",
    zone: "Grand-Bassam",
  });

  /** `dans` : le moment prévu, en heures à partir de maintenant. */
  const trajet = (
    usage: Usage,
    dans: number,
    qui: Fiche | undefined,
    v: Valeurs & { client: string },
    suite: { statuts?: string[]; paye?: boolean; moyen?: Moyen | "credit" } = {},
  ) => {
    // Les départs tombent sur un quart d'heure.
    const quand = Math.round((Date.now() + dans * HEURE) / (HEURE / 4)) * (HEURE / 4);
    const client = clients.get(v.client)!;
    const complet: Valeurs = {
      telephone: client.telephone,
      date: jourDe(quand),
      heure: heureDe(quand),
      categorie: usage === "courses" ? "berline" : "moto",
      ...v,
      client: { id: client.id, nom: client.nom },
      ...(usage === "livraisons" ? { expediteur: client.nom, tel_expediteur: client.telephone, taille: "petit", vitesse: "standard" } : {}),
    };
    const texte = (cle: string) => String(complet[cle] ?? "");
    const devis = chiffrer(
      {
        usage,
        categorie: texte("categorie"),
        depart: texte("depart"),
        arrivee: texte("arrivee"),
        jour: texte("date"),
        heure: texte("heure"),
        distance: Number(complet.distance ?? 0),
        allerRetour: complet.aller_retour === true,
        passagers: Number(complet.passagers ?? 1),
        supplements: [],
      },
      fiches,
    )!;
    const compte = [...equipe.values()].find((p) => p.id === (qui?.valeurs.conducteur as Quelquun | undefined)?.id)?.appel;
    return fiche(usage, { ...confier(complet, qui), prix: devis.total }, Math.max(0.1, -dans / 24 + 0.1), {
      statuts: suite.statuts,
      qui: compte,
      paye: suite.paye || suite.moyen ? devis.total : 0,
      moyen: suite.moyen,
    });
  };
  const AEROPORT = "Aéroport Félix Houphouët-Boigny";
  const course = ["en_route", "a_bord", "terminee"];
  const remise = ["en_route", "collecte", "livree"];
  const filaos = "Hôtel Les Filaos";
  await trajet(
    "courses",
    -15 * 24,
    moussa,
    { client: filaos, depart: AEROPORT, arrivee: "Plateau", passagers: 2 },
    { statuts: course, moyen: "credit" },
  );
  await trajet(
    "courses",
    -9 * 24,
    ange,
    { client: "M. Karim Haddad", depart: AEROPORT, arrivee: "Grand-Bassam", categorie: "van", passagers: 6 },
    { statuts: course, moyen: "wave" },
  );
  await trajet(
    "courses",
    -6 * 24,
    moussa,
    { client: "Mme Adjoua Brou", depart: "Cocody Angré", arrivee: "Treichville", distance: 14 },
    { statuts: course, paye: true },
  );
  await trajet(
    "livraisons",
    -5 * 24,
    yves,
    {
      client: "Pharmacie du Marché",
      depart: "Adjamé, marché Gouro",
      destinataire: "Clinique Sainte-Marie",
      tel_destinataire: "+2250700000061",
      arrivee: "Cocody Riviera 2",
      colis: "Carton de médicaments",
      distance: 11,
    },
    { statuts: remise, moyen: "orange" },
  );
  await trajet(
    "courses",
    -3 * 24,
    undefined,
    { client: "M. Paul Tano", depart: "Yopougon Maroc", arrivee: "Plateau", distance: 13 },
    { statuts: ["annulee"], paye: false },
  );
  await trajet(
    "courses",
    -4,
    moussa,
    { client: "Mme Adjoua Brou", depart: "Cocody Angré", arrivee: "Marcory Zone 4", distance: 16, passagers: 1 },
    { statuts: course, paye: true },
  );
  await trajet(
    "livraisons",
    -3,
    yves,
    {
      client: "Boutique Élégance",
      depart: "Treichville, avenue 16",
      destinataire: "Mme Awa Fofana",
      tel_destinataire: "+2250700000062",
      arrivee: "Marcory Résidentiel",
      colis: "Deux robes",
      distance: 6,
    },
    { statuts: remise, paye: true },
  );
  await trajet(
    "courses",
    -0.25,
    moussa,
    {
      client: filaos,
      depart: AEROPORT,
      arrivee: "Plateau",
      passagers: 2,
      bagages: 3,
      vol: "HF 512",
      consigne: "Pancarte au nom de l’hôtel.",
    },
    { statuts: ["en_route"] },
  );
  await trajet(
    "livraisons",
    -0.25,
    yves,
    {
      client: "Pharmacie du Marché",
      depart: "Adjamé, marché Gouro",
      destinataire: "M. Jean Aké",
      tel_destinataire: "+2250700000063",
      arrivee: "Cocody, Deux Plateaux",
      colis: "Matériel de perfusion",
      fragile: true,
      valeur: 85_000,
      distance: 9,
    },
    { statuts: ["en_route", "collecte"] },
  );
  await trajet("livraisons", 1.5, yves, {
    client: "Boutique Élégance",
    depart: "Treichville, avenue 16",
    destinataire: "Mme Inès Koffi",
    tel_destinataire: "+2250700000064",
    arrivee: "Plateau, rue du Commerce",
    colis: "Paire de chaussures",
    distance: 5,
  });
  await trajet("courses", 2, moussa, { client: "M. Karim Haddad", depart: "Plateau", arrivee: AEROPORT, passagers: 1, bagages: 1 });
  await trajet("courses", 3, undefined, {
    client: "Mme Adjoua Brou",
    depart: "Marcory Zone 4",
    arrivee: "Cocody Angré",
    distance: 16,
    passagers: 3,
  });
  await trajet("courses", 26, undefined, {
    client: filaos,
    depart: AEROPORT,
    arrivee: "Grand-Bassam",
    categorie: "van",
    passagers: 5,
    bagages: 6,
  });

  // Location.
  const auto = (v: Valeurs) => fiche("vehicules_location", v, 21);
  const duster = await auto({
    designation: "Renault Duster",
    immatriculation: "3456 GH 01",
    categorie: "berline",
    places: 5,
    jour: 45_000,
    semaine: 270_000,
    mois: 950_000,
    caution: 200_000,
    km_inclus: 150,
    km_sup: 150,
  });
  const hiace = await auto({
    designation: "Toyota Hiace",
    immatriculation: "7890 JK 01",
    categorie: "van",
    places: 15,
    jour: 70_000,
    semaine: 420_000,
    caution: 300_000,
    km_inclus: 200,
    km_sup: 200,
  });
  const louer = (v: Fiche, nom: string, debut: number, fin: number, suite: Parameters<typeof fiche>[3], reste: Valeurs = {}) => {
    const c = clients.get(nom)!;
    const prix = prixLocation(joursDeLocation(0, (fin - debut) * JOUR), v.valeurs);
    return fiche(
      "locations",
      {
        client: { id: c.id, nom },
        telephone: c.telephone,
        permis: "CI-000789",
        vehicule: { id: v.id, nom: String(v.valeurs.designation) },
        date: jourDe(Date.now() + debut * JOUR),
        heure: "09:00",
        fin: jourDe(Date.now() + fin * JOUR),
        heure_fin: "09:00",
        prix,
        caution: v.valeurs.caution!,
        caution_etat: "recue",
        ...reste,
      },
      Math.max(0.5, 0.5 - debut),
      { ...suite, paye: suite?.paye === undefined ? prix : suite.paye },
    );
  };
  await louer(
    duster,
    "M. Karim Haddad",
    -12,
    -9,
    { statuts: ["en_cours", "rendue"] },
    { caution_etat: "rendue", km_depart: 42_100, km_retour: 42_480 },
  );
  await louer(duster, "M. Paul Tano", -2, 3, { statuts: ["en_cours"], paye: 100_000 }, { km_depart: 42_480 });
  await louer(hiace, filaos, 4, 6, { paye: 0 }, { caution_etat: "a_recevoir" });
  await fiche(
    "indisponibilites",
    {
      vehicule: { id: hiace.id, nom: "Toyota Hiace" },
      motif: "entretien",
      date: jourDe(Date.now() + JOUR),
      fin: jourDe(Date.now() + 2 * JOUR),
    },
    1,
  );

  const personnage = (prenom: string, role: string): Personnage => ({
    cle: `comoe-${prenom.toLowerCase()}`,
    entreprise: "Comoé Mobilité",
    nom: equipe.get(prenom)!.nom,
    role,
    entrer: plateau.entrerEmploye(equipe.get(prenom)!.numero),
  });
  return [
    { cle: "comoe-patron", entreprise: "Comoé Mobilité", nom: "Rokia Sangaré", role: "Directrice", entrer: plateau.entrerPatron(email) },
    { ...personnage("Désiré", "Régulateur"), cle: "comoe-regulateur" },
    personnage("Moussa", "Chauffeur"),
    personnage("Yves", "Livreur"),
  ];
}
