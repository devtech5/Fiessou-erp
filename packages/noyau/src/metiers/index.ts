import { extensionEntreprise } from "./entreprise.ts";
import type { Extension } from "./extension.ts";
import { extensionRestaurant } from "./restaurant.ts";

/** Un métier de plus : une ligne ici, ses opérations dans `operations.ts`, ses modules dans `modules.ts`. */
export const EXTENSIONS: readonly Extension[] = [extensionEntreprise, extensionRestaurant];
