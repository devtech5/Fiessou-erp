import { useLayoutEffect, useRef, type ReactNode } from "react";

import { formaterF } from "@fiessou/noyau";

/** Le dernier morceau du mouvement dépasse un peu puis revient, comme un objet qu'on pose. */
export const RESSORT = "cubic-bezier(.25, 1.35, .45, 1)";

/**
 * Un mouvement court. Seuls la place, la taille et la transparence changent :
 * un petit téléphone les dessine sans effort. Rien ne bouge si le téléphone
 * demande moins d'animations.
 */
export function bouger(el: Element | null | undefined, de: Keyframe, options: KeyframeAnimationOptions = {}) {
  if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate([de, { opacity: 1, transform: "none" }], {
    duration: 340,
    easing: "cubic-bezier(.2, .8, .2, 1)",
    fill: "backwards",
    ...options,
  });
}

/** Le dernier montant montré sous chaque clé : l'accueil repart de là après une vente. */
const dernier = new Map<string, number>();

/** Un montant dont chaque chiffre glisse jusqu'à sa nouvelle valeur. */
export function Montant({ valeur, cle }: { valeur: number; cle?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const avant = useRef(cle ? (dernier.get(cle) ?? 0) : valeur);
  useLayoutEffect(() => {
    const depart = avant.current;
    avant.current = valeur;
    if (cle) dernier.set(cle, valeur);
    if (depart === valeur) return;
    const colonnes = [...ref.current!.querySelectorAll<HTMLElement>("[data-chiffre]")];
    const anciens = String(Math.abs(depart)).padStart(colonnes.length, "0").slice(-colonnes.length);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    colonnes.forEach((c, i) =>
      c.animate([{ transform: `translateY(-${Number(anciens[i]) * 10}%)` }, { transform: c.style.transform }], {
        duration: 600,
        delay: 80 + i * 40,
        easing: "cubic-bezier(.2, .8, .2, 1)",
        fill: "backwards",
      }),
    );
  }, [valeur, cle]);
  const texte = [...formaterF(valeur)];
  return (
    <>
      <span className="muet">{formaterF(valeur)}</span>
      <span className="defilant" aria-hidden="true" ref={ref}>
        {texte.map((c, i) =>
          /\d/.test(c) ? (
            <span key={texte.length - i} data-chiffre="" style={{ transform: `translateY(-${Number(c) * 10}%)` }}>
              {[..."0123456789"].map((d) => (
                <i key={d}>{d}</i>
              ))}
            </span>
          ) : (
            <i key={texte.length - i}>{c}</i>
          ),
        )}
      </span>
    </>
  );
}

/** Un choix qui monte du bas, près du pouce, ou un tiroir qui vient de la gauche. Un appui à côté, ou Échap, le referme. */
export function Feuille({
  titre,
  forme = "feuille",
  fermer,
  children,
}: {
  titre: string;
  forme?: "feuille" | "feuille panneau" | "tiroir";
  fermer: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={forme}
      aria-label={titre}
      onCancel={(e) => {
        e.preventDefault();
        fermer();
      }}
      onClick={(e) => e.target === ref.current && fermer()}
    >
      {forme === "tiroir" ? children : <div className="pile">{children}</div>}
    </dialog>
  );
}

export const Coche = () => (
  <svg className="coche" viewBox="0 0 24 24" aria-hidden="true">
    <path pathLength="1" d="M5 12.5l4.7 4.7L19 7.5" />
  </svg>
);
