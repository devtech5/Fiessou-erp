export type Canal = "whatsapp" | "sms";

/** Envoie les codes de vérification et les alertes. Une implémentation par fournisseur. */
export interface Messager {
  email(adresse: string, objet: string, texte: string): Promise<void>;
  telephone(numero: string, texte: string, canal: Canal): Promise<void>;
}

/** Mode d'essai : le message s'affiche dans la console du serveur, rien ne part. */
export const messagerConsole: Messager = {
  email: async (adresse, objet, texte) => console.log(`[e-mail à ${adresse}] ${objet} : ${texte}`),
  telephone: async (numero, texte, canal) => console.log(`[${canal} au ${numero}] ${texte}`),
};
