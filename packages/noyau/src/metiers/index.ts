import { extensionCloture } from "./cloture.ts";
import { extensionComptabilite } from "./comptabilite.ts";
import { extensionEntreprise } from "./entreprise.ts";
import type { Extension } from "./extension.ts";
import { extensionFactures } from "./factures.ts";
import { extensionMessagerie } from "./messagerie.ts";
import { extensionMobile } from "./mobile.ts";
import { extensionPaie } from "./paie.ts";
import { extensionPresences } from "./presences.ts";
import { extensionRegistres } from "./registres.ts";
import { extensionRestaurant } from "./restaurant.ts";
import { extensionRevient } from "./revient.ts";
import { extensionStock } from "./stock.ts";

/** Un métier de plus : une ligne ici, ses opérations dans `operations.ts`, ses modules dans `modules.ts`. */
export const EXTENSIONS: readonly Extension[] = [
  extensionEntreprise,
  extensionPresences,
  extensionPaie,
  extensionFactures,
  extensionRegistres,
  extensionMessagerie,
  extensionRestaurant,
  extensionMobile,
  extensionStock,
  extensionCloture,
  extensionRevient,
  extensionComptabilite,
];
