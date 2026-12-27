/** Envoie les codes de vérification. Une implémentation par fournisseur. */
export interface Messager {
  email(adresse: string, objet: string, texte: string): Promise<void>;
  telephone(numero: string, texte: string): Promise<void>;
}

/** Développement seulement : le code s'affiche dans la console, rien ne part. */
export const messagerConsole: Messager = {
  email: async (adresse, objet, texte) => console.log(`[e-mail à ${adresse}] ${objet} : ${texte}`),
  telephone: async (numero, texte) => console.log(`[message au ${numero}] ${texte}`),
};
