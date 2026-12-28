import { useSyncExternalStore } from "react";
import { registerSW } from "virtual:pwa-register";

/** Chrome, Edge et leurs cousins donnent cet événement ; Safari et Firefox, non. */
interface InvitationInstaller extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface Installation {
  /** Ouverte depuis son icône, sans la barre du navigateur. */
  installee: boolean;
  /** Le navigateur sait installer d'un seul bouton. */
  unBouton: boolean;
  /** Une nouvelle version attend l'accord de la personne. */
  nouvelle: boolean;
}

const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const safariMac = !apple && /Macintosh/.test(navigator.userAgent) && /Version\/.*Safari/.test(navigator.userAgent);
/** Sans bouton possible, les gestes à faire ne sont pas les mêmes. */
export const GESTES: "apple" | "mac" | "autre" = apple ? "apple" : safariMac ? "mac" : "autre";

let invitation: InvitationInstaller | null = null;
let etat: Installation = {
  installee: matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true,
  unBouton: false,
  nouvelle: false,
};
const abonnes = new Set<() => void>();
const changer = (suite: Partial<Installation>) => {
  etat = { ...etat, ...suite };
  abonnes.forEach((f) => f());
};
export const useInstallation = () =>
  useSyncExternalStore(
    (f) => {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    () => etat,
  );

let mettreAJour: (() => Promise<void>) | null = null;
const HEURE = 3_600_000;

/** À appeler avant tout affichage : l'invitation du navigateur ne passe qu'une fois. */
export function preparerInstallation() {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    invitation = e as InvitationInstaller;
    changer({ unBouton: true });
  });
  addEventListener("appinstalled", () => {
    invitation = null;
    changer({ installee: true, unBouton: false });
  });
  // Les ventes gardées ici ne doivent pas être effacées quand l'appareil manque de place. Firefox poserait une question.
  if (!/Firefox/.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => undefined);

  const appliquer = registerSW({
    onNeedRefresh: () => changer({ nouvelle: true }),
    onRegisteredSW: (_, inscription) => {
      if (!inscription) return;
      // Une application installée reste ouverte des jours : elle cherche elle-même sa nouvelle version.
      setInterval(() => navigator.onLine && void inscription.update().catch(() => undefined), HEURE);
    },
  });
  mettreAJour = () => appliquer(true);
}

/** Vrai si la personne a accepté. */
export async function installer() {
  const e = invitation;
  if (!e) return false;
  // Une invitation ne sert qu'une fois.
  invitation = null;
  changer({ unBouton: false });
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

export const passerALaNouvelle = () => mettreAJour?.();
