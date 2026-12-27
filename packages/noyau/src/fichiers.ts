import { z } from "zod";

import { id } from "./champs.ts";

/** 10 Mo : un contrat numérisé, une vidéo courte. Le fichier vit sur le serveur, jamais dans le journal. */
export const FICHIER_MAX = 10 * 1024 * 1024;

/** Liste fermée, reprise des archives de Maria Suite : un programme renommé n'entre pas. */
export const TYPES_FICHIER: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  txt: "text/plain",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  zip: "application/zip",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  mp4: "video/mp4",
};

/** L'extension fait foi : Windows n'annonce souvent aucun type. Null : format refusé. */
export const typeDeFichier = (nom: string): string | null => {
  const extension = /\.([a-z0-9]+)$/i.exec(nom)?.[1]?.toLowerCase() ?? "";
  return Object.hasOwn(TYPES_FICHIER, extension) ? TYPES_FICHIER[extension]! : null;
};

export const schemaFichier = z.object({
  id,
  nom: z.string().trim().min(1).max(200),
  type: z.string().max(120),
  taille: z.int().min(1).max(FICHIER_MAX),
  /** SHA-256 pris au dépôt : prouve des années plus tard que le fichier n'a pas changé. */
  empreinte: z.string().regex(/^[0-9a-f]{64}$/),
});
export type Fichier = z.infer<typeof schemaFichier>;

export const tailleLisible = (octets: number) =>
  octets < 1024 * 1024
    ? `${Math.max(1, Math.round(octets / 1024))} Ko`
    : `${(octets / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
