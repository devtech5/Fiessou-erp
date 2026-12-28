import { useEffect, useRef, useState, type CSSProperties } from "react";

import { DUREES, formaterF, OFFRE_DE_DEPART, prixLicence, type Duree, type Offre } from "@fiessou/noyau";

import { Logo } from "../ecrans/Logo.tsx";
import { CONNEXION, INSCRIPTION } from "./adresses.ts";
import { Bascule } from "./Bascule.tsx";
import { COMPRIS, CONTACT, MODULES_PHARES, POUR_LES_EMPLOYES, QUESTIONS, SECTEURS, type Secteur } from "./contenu.ts";
import { DESSINS } from "./dessins.ts";
import { IconePleine } from "./icones.tsx";
import { Lien } from "./Lien.tsx";
import { Icone } from "./traits.tsx";

const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const teinte = (couleur: string) => ({ "--a": couleur }) as CSSProperties;

const RUBRIQUES = [
  ["#modules", "Modules"],
  ["#secteurs", "Secteurs"],
  ["#commencer", "Étapes"],
  ["#prix", "Tarifs"],
  ["#questions", "Questions"],
] as const;

/** La partie Pro : ce que Fiessou fait pour une entreprise, ses prix, et l'inscription. */
export function Pro() {
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // La page se dessine après le chargement : le navigateur n'a pas pu aller seul à la rubrique demandée.
    if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "instant" });
    return animer(page.current!);
  }, []);
  return (
    <div className="pub-pro" ref={page}>
      <Barre />
      <main id="haut">
        <Tete />
        <Phares />
        <section className="pub-pourquoi">
          <div className="pub-large pub-centre">
            <span className="pub-sur">Pourquoi Fiessou</span>
            <h2>Une même application pour tous vos métiers</h2>
            <ul className="pub-nombres">
              {[
                [String(SECTEURS.length), "secteurs", "Du maquis au chantier"],
                ["1", "seul compte", "Même avec plusieurs activités"],
                ["3", "formules", "Selon la taille de l’équipe"],
                ["0", "réseau exigé", "Pour enregistrer une vente"],
              ].map(([nombre, nom, detail]) => (
                <li key={nom}>
                  <b>{nombre}</b>
                  <span>{nom}</span>
                  <small>{detail}</small>
                </li>
              ))}
            </ul>
            <div className="pub-metiers">
              {SECTEURS.map((s) => (
                <a key={s.cle} href={`#s-${s.cle}`} style={teinte(s.couleur)}>
                  <Icone nom={s.icone} />
                  {s.nom}
                </a>
              ))}
            </div>
          </div>
        </section>
        <div id="secteurs">
          {SECTEURS.map((s) => (
            <UnSecteur key={s.cle} secteur={s} />
          ))}
        </div>
        <section className="pub-etapes pub-centre" id="commencer">
          <div className="pub-large">
            <span className="pub-sur">Simple</span>
            <h2>Lancez-vous en 3 étapes</h2>
            <ol>
              {[
                ["Créez votre compte", "Votre e-mail et votre téléphone, vérifiés par un code."],
                ["Ouvrez votre activité", "Votre secteur, votre nom et vos couleurs. L’application s’habille comme vous."],
                ["Activez votre licence", "Vous payez, vous recevez un code, vous le tapez : vos modules s’ouvrent."],
              ].map(([titre, texte], i) => (
                <li key={titre}>
                  <b>{i + 1}</b>
                  <h3>{titre}</h3>
                  <p>{texte}</p>
                </li>
              ))}
            </ol>
            <a className="pub-bouton pub-plein" href={INSCRIPTION}>
              Créer mon compte
            </a>
          </div>
        </section>
        <section className="pub-compris">
          <div className="pub-large pub-centre">
            <span className="pub-sur">Tout compris</span>
            <h2>La même base dans chaque secteur</h2>
            <ul>
              {COMPRIS.map(([icone, nom]) => (
                <li key={nom}>
                  <Icone nom={icone} />
                  {nom}
                </li>
              ))}
            </ul>
          </div>
        </section>
        <Tarifs />
        <section className="pub-questions" id="questions">
          <div className="pub-large">
            <div className="pub-centre">
              <span className="pub-sur">Questions</span>
              <h2>Ce qu’on nous demande</h2>
            </div>
            <div className="pub-reponses">
              {QUESTIONS.map(([question, reponse], i) => (
                <details key={question} open={i === 0}>
                  <summary>
                    {question}
                    <Icone nom="bas" />
                  </summary>
                  <p>{reponse}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
        <section className="pub-vers">
          <div className="pub-large">
            <p>
              <b>Vous cherchez une entreprise ?</b> La partie Public s’ouvre sans compte.
            </p>
            <Lien className="pub-bouton" href="/annuaire">
              Aller côté Public
            </Lien>
          </div>
        </section>
        <section className="pub-fin pub-centre">
          <div className="pub-large">
            <h2>
              Prêt à ouvrir <span>votre activité ?</span>
            </h2>
            <p>Un compte suffit, pour une activité ou pour plusieurs.</p>
            <a className="pub-bouton pub-plein" href={INSCRIPTION}>
              Créer mon compte
              <Icone nom="fleche" />
            </a>
          </div>
        </section>
      </main>
      <footer className="pub-pied">
        <div className="pub-large">
          <Lien className="pub-logo" href="/">
            <Logo />
            Fiessou
          </Lien>
          {CONTACT.whatsapp && <a href={`https://wa.me/${CONTACT.whatsapp.replace(/\D/g, "")}`}>WhatsApp : {CONTACT.whatsapp}</a>}
          {CONTACT.email && <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a>}
          {CONTACT.mentions && <a href={CONTACT.mentions}>Mentions légales</a>}
          <p>Les entreprises, les noms et les montants montrés dans les écrans sont des exemples inventés.</p>
        </div>
      </footer>
      <Remonter />
    </div>
  );
}

function Barre() {
  const [ouvert, ouvrir] = useState(false);
  const [bouton, fermer] = [useRef<HTMLButtonElement>(null), useRef<HTMLButtonElement>(null)];
  const dejaOuvert = useRef(false);
  useEffect(() => {
    if (ouvert) fermer.current?.focus({ preventScroll: true });
    else if (dejaOuvert.current) bouton.current?.focus({ preventScroll: true });
    dejaOuvert.current = ouvert;
    if (!ouvert) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && ouvrir(false);
    addEventListener("keydown", echap);
    return () => removeEventListener("keydown", echap);
  }, [ouvert]);
  const rubriques = RUBRIQUES.map(([ancre, nom]) => (
    <a key={ancre} href={ancre}>
      {nom}
    </a>
  ));
  return (
    <>
      <header className="pub-barre">
        <div className="pub-large">
          <Lien className="pub-logo" href="/" aria-label="Fiessou, retour à l’arrivée">
            <Logo />
            <span>Fiessou</span>
          </Lien>
          <Bascule cote="pro" />
          <nav aria-label="Rubriques">{rubriques}</nav>
          <a className="pub-connexion" href={CONNEXION}>
            Se connecter
          </a>
          <a className="pub-bouton pub-plein" href={INSCRIPTION}>
            S’inscrire
          </a>
          <button ref={bouton} className="pub-rond" aria-label="Ouvrir le menu" aria-expanded={ouvert} onClick={() => ouvrir(true)}>
            <Icone nom="menu" />
          </button>
        </div>
      </header>
      <div
        className={ouvert ? "pub-tiroir pub-ouvert" : "pub-tiroir"}
        inert={!ouvert}
        onClick={(e) => {
          const cible = e.target as Element;
          if (cible === e.currentTarget || cible.closest("a, button")) ouvrir(false);
        }}
      >
        <div role="dialog" aria-label="Menu">
          <button ref={fermer} className="pub-rond" aria-label="Fermer le menu">
            <Icone nom="fermer" />
          </button>
          {rubriques}
          <Lien href="/annuaire">Trouver une entreprise</Lien>
          <a href={CONNEXION}>Se connecter</a>
          <a className="pub-bouton pub-plein" href={INSCRIPTION}>
            Créer mon compte
          </a>
        </div>
      </div>
    </>
  );
}

/** Le grand titre et son tableau de bord changent de métier ensemble. */
function Tete() {
  const [rang, definirRang] = useState(0);
  const { cle, couleur, mot, nom, exemple } = SECTEURS[rang]!;
  useEffect(() => {
    if (calme()) return;
    const rythme = setInterval(() => {
      if (!document.hidden && scrollY < innerHeight) definirRang((r) => (r + 1) % SECTEURS.length);
    }, 3600);
    return () => clearInterval(rythme);
  }, []);
  return (
    <section className="pub-tete" style={teinte(couleur)}>
      <div className="pub-large">
        <div>
          <span className="pub-etiquette">La solution digitale des entreprises</span>
          <h1>
            <span>Gérez votre </span>
            <span className="pub-mot">
              <i key={cle}>{mot}</i>
            </span>
            <span>Suivez vos </span>
            <span className="pub-orange">comptes.</span>
          </h1>
          <p className="pub-chapeau">
            Employés, ventes, stock et comptabilité au même endroit, du petit commerce à la grande entreprise. Fiessou s’adapte à votre
            métier.
          </p>
          <div className="pub-boutons">
            <a className="pub-bouton pub-plein" href={INSCRIPTION}>
              Créer mon compte
              <Icone nom="fleche" />
            </a>
            <a className="pub-bouton pub-leger" href="#modules">
              Voir les modules
            </a>
          </div>
          <ul className="pub-gages">
            {["Marche aussi sans Internet", "Une seule inscription", "Compte protégé en deux étapes"].map((x) => (
              <li key={x}>
                <Icone nom="ok" />
                {x}
              </li>
            ))}
          </ul>
        </div>
        <div className="pub-apercu" aria-hidden="true">
          <div className="pub-fenetre">
            <div className="pub-bandeau">
              <b>{exemple.enseigne[0]}</b>
              <span>
                {exemple.enseigne}
                <small>{nom}</small>
              </span>
            </div>
            <div className="pub-chiffres">
              {exemple.chiffres.map(([valeur, quoi]) => (
                <div key={quoi}>
                  <b>{valeur}</b>
                  <small>{quoi}</small>
                </div>
              ))}
            </div>
            <ul className="pub-suivi">
              {exemple.suivi.map(([quoi, detail, etat]) => (
                <li key={`${cle} ${quoi}`}>
                  <span>
                    {quoi}
                    <small>{detail}</small>
                  </span>
                  <em>{etat}</em>
                </li>
              ))}
            </ul>
          </div>
          <div className="pub-bulle pub-bulle-haut">{exemple.signal}</div>
          <div className="pub-bulle pub-bulle-bas">
            <span>
              Internet coupé ?<small>Vos ventes sont gardées</small>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Phares() {
  const [employes, ...autres] = MODULES_PHARES;
  return (
    <section className="pub-modules" id="modules">
      <div className="pub-large">
        <h2>Huit modules pour tenir votre entreprise</h2>
        <p className="pub-modules-chapeau">
          Une seule fiche par client, par article et par employé : tout se retrouve d’un module à l’autre.
        </p>
        <ul>
          <li className="pub-grande">
            <div className="pub-modules-tete">
              <IconePleine nom={employes!.icone} />
              <div>
                <h3>{employes!.nom}</h3>
                <p>{employes!.texte}</p>
              </div>
            </div>
            <dl>
              {POUR_LES_EMPLOYES.map(([nom, texte]) => (
                <div key={nom}>
                  <dt>{nom}</dt>
                  <dd>{texte}</dd>
                </div>
              ))}
            </dl>
          </li>
          {autres.map(({ icone, nom, texte }) => (
            <li key={nom}>
              <IconePleine nom={icone} />
              <div>
                <h3>{nom}</h3>
                <p>{texte}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="pub-modules-note">La paie et les congés sont compris dans la formule Entreprise.</p>
      </div>
    </section>
  );
}

const UnSecteur = ({ secteur: s }: { secteur: Secteur }) => (
  <section className="pub-secteur" id={`s-${s.cle}`} style={teinte(s.couleur)}>
    <div className="pub-large">
      <div>
        <span className="pub-sur">{s.nom}</span>
        <h2>{s.accroche}</h2>
        <p>{s.texte}</p>
        <ul>
          {s.points.map((p) => (
            <li key={p}>
              <Icone nom="ok" />
              {p}
            </li>
          ))}
        </ul>
        <a className="pub-bouton" href={INSCRIPTION}>
          Ouvrir ce secteur
        </a>
      </div>
      <div className="pub-dessin">
        <svg
          viewBox="0 0 560 420"
          role="img"
          aria-label={`Illustration : ${s.nom}`}
          dangerouslySetInnerHTML={{ __html: DESSINS[s.cle]() }}
        />
      </div>
    </div>
  </section>
);

/** Les prix affichés sont ceux de l'administration. Sans réponse du serveur, ceux de départ. */
function useOffre() {
  const [offre, definir] = useState<Offre>(OFFRE_DE_DEPART);
  useEffect(() => {
    void fetch("/api/offre")
      .then((r) => (r.ok ? (r.json() as Promise<Offre>) : null))
      .then((o) => o && definir(o))
      .catch(() => undefined);
  }, []);
  return offre;
}

function Tarifs() {
  const offre = useOffre();
  const [mois, choisir] = useState<Duree>(1);
  const { solo, equipe, entreprise } = offre.formules;
  const formules = [
    { cle: "solo", nom: "Solo", pour: `Vous êtes 1 à ${solo.inclus}`, points: ["Les modules de votre secteur", "L’écran le plus simple"] },
    {
      cle: "equipe",
      nom: "Équipe",
      pour: `Vous êtes ${solo.inclus + 1} à ${equipe.inclus}`,
      points: ["Tout ce que contient Solo", "La clôture de caisse chaque soir"],
    },
    {
      cle: "entreprise",
      nom: "Entreprise",
      pour: `Vous êtes plus de ${equipe.inclus}`,
      points: ["Tout ce que contient Équipe", "Paie, congés, trésorerie, courrier"],
    },
  ] as const;
  const inclus = { solo, equipe, entreprise };
  const enPlus = offre.acces.find((a) => a.nombre === 1)!.parMois;
  return (
    <section className="pub-prix" id="prix">
      <div className="pub-large">
        <div className="pub-centre">
          <span className="pub-sur">Tarifs</span>
          <h2>Choisissez la taille de votre équipe</h2>
          <p>Votre secteur est compris dans chaque formule. Une licence par activité.</p>
          <div className="pub-durees" role="group" aria-label="Durée de la licence">
            {([1, 6, 12] as const).map((d) => (
              <button key={d} aria-pressed={d === mois} onClick={() => choisir(d)}>
                {DUREES[d]}
              </button>
            ))}
          </div>
        </div>
        <ul className="pub-formules">
          {formules.map(({ cle, nom, pour, points }) => {
            const prix = prixLicence(offre, cle, mois);
            const gagne = inclus[cle].parMois * mois - prix;
            return (
              <li key={cle} className={cle === "equipe" ? "pub-formule pub-milieu" : "pub-formule"}>
                <h3>{nom}</h3>
                <span className="pub-pour">{pour}</span>
                <div className="pub-montant">{formaterF(prix)}</div>
                <div className="pub-duree">
                  {mois === 1 ? "par mois" : `pour ${DUREES[mois]}${gagne > 0 ? `, ${formaterF(gagne)} économisés` : ""}`}
                </div>
                <ul>
                  {[`${inclus[cle].inclus} utilisateurs compris`, ...points].map((x) => (
                    <li key={x}>
                      <Icone nom="ok" />
                      {x}
                    </li>
                  ))}
                </ul>
                <a className="pub-bouton" href={INSCRIPTION}>
                  Choisir {nom}
                </a>
              </li>
            );
          })}
        </ul>
        <p className="pub-centre pub-prix-note">Utilisateur en plus : {formaterF(enPlus)} par mois.</p>
      </div>
    </section>
  );
}

function Remonter() {
  const [visible, definir] = useState(false);
  useEffect(() => {
    const suivre = () => definir(scrollY > 700);
    suivre();
    addEventListener("scroll", suivre, { passive: true });
    return () => removeEventListener("scroll", suivre);
  }, []);
  return (
    <a className={visible ? "pub-remonter pub-ouvert" : "pub-remonter"} href="#haut" aria-label="Retour en haut">
      <Icone nom="monter" />
    </a>
  );
}

/** Les blocs arrivent quand on descend, et l'aperçu suit un peu la souris. Rien ne bouge si l'appareil le demande. */
function animer(page: HTMLElement) {
  if (calme()) return;
  const arret = new AbortController();
  const arrivees = new IntersectionObserver(
    (vus) => {
      for (const { isIntersecting, target } of vus) {
        if (!isIntersecting) continue;
        target.classList.add("pub-vu");
        arrivees.unobserve(target);
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  const blocs =
    ".pub-pourquoi h2, .pub-nombres li, .pub-metiers, .pub-modules h2, .pub-secteur .pub-large > *, .pub-etapes li, .pub-compris h2, .pub-compris ul, .pub-reponses, .pub-fin .pub-large";
  for (const bloc of page.querySelectorAll(blocs)) {
    if (bloc.getBoundingClientRect().top <= innerHeight) continue;
    bloc.classList.add("pub-attend");
    arrivees.observe(bloc);
  }
  if (matchMedia("(hover: hover)").matches) {
    const apercu = page.querySelector<HTMLElement>(".pub-apercu")!;
    page.querySelector<HTMLElement>(".pub-tete")!.addEventListener(
      "mousemove",
      (e) => {
        apercu.style.setProperty("--mx", ((e.clientX / innerWidth) * 2 - 1).toFixed(2));
        apercu.style.setProperty("--my", ((e.clientY / innerHeight) * 2 - 1).toFixed(2));
      },
      { signal: arret.signal },
    );
  }
  return () => {
    arret.abort();
    arrivees.disconnect();
    for (const bloc of page.querySelectorAll(".pub-attend")) bloc.classList.remove("pub-attend");
  };
}
