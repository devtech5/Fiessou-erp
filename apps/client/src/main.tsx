import { preparerInstallation } from "./installation.ts";
import { partieOuverte } from "./public/adresses.ts";

// Un visiteur ne charge que le site ; l'application et son stockage ne s'ouvrent que pour qui s'en sert.
if (partieOuverte()) void import("./public/ouvrir.tsx");
else {
  // Sans attendre la suite : l'invitation du navigateur ne passe qu'une fois.
  preparerInstallation();
  void import("./application.tsx");
}
