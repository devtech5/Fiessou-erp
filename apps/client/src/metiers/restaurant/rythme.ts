import { useEffect } from "react";

import { synchroMaintenant } from "../../magasin.ts";

/** En salle et en cuisine, un bon doit arriver en quelques secondes : on demande plus souvent. */
export function useRythmeCuisine() {
  useEffect(() => {
    const minuterie = setInterval(() => document.visibilityState === "visible" && void synchroMaintenant(), 4000);
    return () => clearInterval(minuterie);
  }, []);
}
