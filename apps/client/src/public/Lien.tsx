import type { ComponentProps } from "react";

import { aller } from "./adresses.ts";

/** Un lien vers une page du site. Il garde les gestes habituels : nouvel onglet, copie de l'adresse. */
export function Lien({ href, onClick, ...reste }: ComponentProps<"a"> & { href: string }) {
  return (
    <a
      {...reste}
      href={href}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        aller(href);
      }}
    />
  );
}
