# Fiessou

Plateforme de services pour les commerçants et les entreprises, en commençant
par la Côte d'Ivoire : un seul compte, et un service ouvert à la fois.

Cette branche repart de zéro, le 27 décembre 2026. Le nouveau code y arrive
étape par étape, à partir de la maquette.

## Développer

```bash
pnpm install
pnpm dev        # client sur http://localhost:5173, serveur sur le port 3100
pnpm verifier   # types, tests, puis construction
```

Sans `DATABASE_URL`, le serveur utilise une base PostgreSQL embarquée (PGlite),
gardée dans `apps/serveur/.donnees/`.

Pour montrer le module Entreprise, `pnpm --filter @fiessou/serveur exemple` remplit une base locale vide avec une
entreprise inventée et affiche ses accès. Arrêtez le serveur avant.

- `packages/noyau` : règles communes (argent, journal des opérations, stock, parts des caisses, synchronisation).
- `apps/serveur` : comptes, journal central et répartition du stock.
- `apps/client` : l'application, qui garde ses données sur l'appareil.

## Règles

- Un montant est un entier de francs CFA.
- Le stock est la somme des mouvements. Aucune caisse n'écrase le chiffre d'une autre.
- L'appareil crée les identifiants. Une opération envoyée deux fois ne compte qu'une fois.
- Le compte se crée par e-mail, puis un numéro mobile obligatoire y est associé. En développement, les codes s'affichent dans la console du serveur.
- Un compte a trois niveaux (`packages/noyau/src/securite.ts`) : rouge sans numéro vérifié, orange sans double facteur, vert une fois le double facteur actif et les codes de secours retapés. Seul un compte vert pourra s'abonner.
- Double facteur : empreinte ou visage (clé d'accès), sinon une application de codes. Jamais le SMS. Huit codes de secours, à usage unique.
- Toute la protection du compte est décidée dans `apps/serveur/src/securite/gardien.ts`. Un appareil connu entre avec un seul facteur ; un nouvel appareil en demande deux et prévient le propriétaire. Cinq erreurs ferment quinze minutes l'appareil fautif, pas le compte.
- Sans son téléphone, on entre avec le mot de passe et un code de secours, ou avec l'e-mail et le mot de passe après 48 heures. Un changement de numéro attend 48 heures et s'annule. Le service client ne peut rien contourner.
- Un geste sensible demande une preuve récente (`exigerPreuve`) : le serveur répond `PREUVE`, et l'écran redemande une clé.
- L'empreinte est liée à l'adresse du site (`ADRESSE_PUBLIQUE`) : changer de domaine oblige à les enregistrer de nouveau. Changer `AUTH_SECRET` rend illisibles les applications de codes déjà reliées.
- Une licence ouvre une seule activité. Règles et calculs : `packages/noyau/src/licence.ts` ; achats et activation : `apps/serveur/src/licences.ts`. Les périodes payées se suivent sans trou, et la formule de l'activité vient de la période en cours.
- Sans licence, ou sept jours après sa fin, on lit tout mais on n'enregistre plus. Le serveur reçoit encore, pendant trente jours, ce qui a été fait hors ligne avant la fin.
- Un code de licence est un bon à échanger : une fois, dans le compte qui l'a acheté. Son dernier signe attrape les fautes de frappe, il ne protège de rien.
- Les prix sont une ligne de la table `offre`, modifiée dans l'écran Administration. `OFFRE_DE_DEPART` ne sert que tant qu'elle est vide.
- `ADMINISTRATEURS` : les e-mails, séparés par des virgules, qui valident les espèces et les virements et changent les prix. Leur compte doit être vert. Aucune adresse ne s'écrit dans le code.
- Le mobile money n'est pas relié : `paiementEssai` simule un paiement reçu, jamais en production. Le futur prestataire appellera `licences.encaisser`, qui supporte une confirmation reçue deux fois.
- `exemple: true` ouvre toutes ces portes, pour la démonstration et les tests des métiers. Jamais ailleurs.
- Chaque pointure ou taille est un article à part entière, avec son stock, relié à un modèle.
- Un ticket porte le numéro de sa caisse puis son compteur (`03-000042`) : deux caisses hors ligne ne se croisent jamais. Il ne remplace pas la facture normalisée (FNE) ni le reçu normalisé (RNE).
- Un employé entre avec un code reçu sur son numéro, si sa fiche porte un accès (vendeur ou gérant). Une invitation de 24 heures ouvre son premier téléphone ; tout autre téléphone attend l'accord du patron. Un accès sensible (gérant, comptable) demande aussi un double facteur. Retirer l'accès de la fiche ferme la porte tout de suite. Le serveur refuse ce que le rôle interdit.
- Les modules de base sont dans `packages/noyau/src/modules.ts`. Un métier y ajoute les siens et lit les mêmes fiches (clients, personnel, articles).
- Module Entreprise : l'employé demande un bon de caisse, la direction valide, la comptable paie, et le paiement devient une dépense. Le serveur n'accepte qu'une décision et qu'un paiement par demande. Un employé ne reçoit que ce qui le concerne.
- Ce module s'ouvre pour un bureau dès deux personnes, et pour toute activité de plus de dix. Services et visiteurs : au-delà de dix seulement.
- Messagerie : un message ne part qu’à ses participants. Le propriétaire lui-même ne lit pas les discussions où il n’est pas.
- Fichiers joints : 10 Mo au plus, gardés dans la base du serveur (table `fichier`, 500 Mo par entreprise) et sauvegardés avec elle. Le journal n’en garde que le nom et l’empreinte. Un fichier s’ouvre seulement si la fiche ou le message qui le porte est visible, et demande Internet.
- Pas encore reliés : boîte mail, vidéo de Meeting, images des caméras, envoi automatique WhatsApp. Le champ `exige` d’un module dit ce qui manque, et l’écran l’affiche.
- Négoce (repris de Holy Suite) : lots et péremptions, dépôts, prix de revient d'un import, bons de livraison, clôture de caisse, créances par ancienneté, commissions, journaux comptables. Les lots s'ouvrent au matériel médical dès une personne ; le reste dépend du métier et de la taille (`avecLots`, `avecNegoce`, `avecCloture`).
- Un lot n'est pas choisi au comptoir : le premier qui périme est réputé vendu le premier (`repartirLots`). Un lot périmé reste compté mais ne se vend plus.
- Les écritures comptables ne sont pas enregistrées : `metiers/comptabilite.ts` les déduit du journal, sur le plan SYSCOHADA. Ce qui n'a pas de compte va au 471, et la comptable le classe par une opération diverse. Le stock n'y est pas valorisé.
- Un vendeur ne reçoit jamais un coût de revient : le serveur ne le lui envoie pas.
- Module Restaurant : la salle, la cuisine et le menu s'ouvrent pour un restaurant et pour un hôtel. Un plat est un article, avec une photo légère gardée dans le journal. Un paiement solde des lignes de commande, une par une si chacun paie sa part. Seul le gérant ou le propriétaire annule un plat commandé.
- Une réservation occupe sa table deux heures. « En retard » se calcule et ne se note pas. Deux appareils sans Internet peuvent promettre la même table : l'écran le signale.
- Module Mobile money (repris de VSN) : il s'ouvre pour un point mobile money, et pour une boutique qui coche « Je fais aussi du mobile money » dans Mon activité (`entreprise.guichet`). Fiessou tient le registre et n'envoie pas d'argent. Un dépôt ou un retrait déplace l'argent du client entre les espèces et le réseau, jamais dans les recettes ; seule la commission reçue est une recette. Les soldes sont ceux de la trésorerie (`metiers/soldes.ts`). Au-dessus du plafond, un agent attend l'accord du responsable.
- Chaque entreprise a son logo, son slogan et une ou deux couleurs. `packages/noyau/src/marque.ts` en déduit toute l'interface en gardant les textes lisibles : un écran n'utilise que les variables de `style.css`, jamais une couleur en dur.
- `GET /api/enseignes/:id` montre l'enseigne avant la connexion. L'identifiant vient du lien d'invitation, jamais d'un e-mail ou d'un numéro saisi : cela dirait qui a un compte.
- Le code court ferme l'écran, même sans réseau. Il ne chiffre pas les données de l'appareil.
- Une personne a une seule fiche, commune à toutes les activités du compte. Une seule activité la paie.
- Toute table métier porte `entreprise_id`, et toute requête filtre dessus.

## Site ouvert à tous

`apps/client/src/public/` : l'arrivée (`/`), qui mène au côté Public (`/annuaire`) ou au côté Pro (`/pro`). `main.tsx`
choisit entre ce site et l'application ; un visiteur ne charge ni le stockage ni la synchronisation. Sur un appareil où
quelqu'un est déjà entré, ou avec un lien d'invitation, `/` ouvre l'application. `/inscription` et `/connexion` ouvrent
la bonne porte. Les prix viennent de `GET /api/offre`. Les contacts et les mentions légales se remplissent dans
`CONTACT` (`contenu.ts`) ; vides, ils ne s'affichent pas.

## Annuaire

`/annuaire` : la recherche par ville et par secteur, la page de chaque entreprise et la demande de devis
(`apps/client/src/annuaire/`, règles dans `packages/noyau/src/annuaire.ts`, serveur dans `apps/serveur/src/annuaire.ts`).
Sans compte, on voit la bannière, le logo, le nom, le secteur, le lieu et les horaires ; c'est le serveur qui retient les
coordonnées et les services. L'entreprise remplit sa page et répond aux demandes dans le module « Annuaire ». Le numéro du
client ne lui est donné qu'une fois la demande acceptée. La page est gratuite : elle ne demande aucune licence. Tout se lit en ligne, rien ne se garde sur l'appareil.

## Transport

Courses avec chauffeur, livraisons et location, repris de Tobi Drive. Tout se
tient en registres (`registres-liste.ts`) ; les calculs de prix et de
disponibilité sont dans `packages/noyau/src/metiers/transport.ts`, les écrans
dans `apps/client/src/metiers/transport/`. Un chauffeur entre comme employé et
ne reçoit que ses trajets : `conducteur` relie le trajet à sa fiche du
personnel. `fiche.encaissee` note ce que le client paie, avec un numéro de
ticket ; `fiche.quittee` retire la fiche à la personne qui ne la suit plus.

## Ancien code

L'ancienne version (Fiessou v2) est conservée en entier dans la branche
`sauvegarde/avant-refonte-2026-12-27`.

## Licence

Logiciel propriétaire, tous droits réservés. Voir [LICENSE](./LICENSE).

## Démonstration

Un mode à part montre le Restaurant, l'Entreprise et le négoce médical avec des données inventées.
Il n'a pas de base à créer : tout vit en mémoire et repart à neuf au démarrage,
chaque nuit à 3 h (UTC), ou avec « Remettre les exemples à zéro ».

On entre avec un code, puis on choisit un personnage. « Essayer l'inscription »
ouvre le vrai parcours, du compte à la licence, sans rien envoyer ni payer : les
codes s'affichent à l'écran. Les exemples sont dans
`apps/serveur/src/exemples/`.

Le `Dockerfile` construit cette démonstration, et rien d'autre. Dans Dokploy :
une application séparée, branche `demonstration`, Build Type **Dockerfile**,
port **3000**, 1 Go de mémoire, et deux variables :

```
DEMO_CODE=<12 caractères au moins>
ADRESSE_PUBLIQUE=https://demo.exemple.ci
```

La branche `demonstration` n'avance que vers une version vérifiée.
