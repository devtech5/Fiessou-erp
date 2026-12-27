import { useEffect, useState } from "react";

import { PHOTO_MAX, type Plat } from "@fiessou/noyau";

import { lirePhoto } from "../../magasin.ts";

/** Une photo se lit une fois : sa version change quand on la remplace. */
const lues = new Map<string, Promise<string | null>>();

export function Photo({ plat }: { plat: Pick<Plat, "id" | "nom" | "photo"> }) {
  const [image, definirImage] = useState<string | null>(null);
  useEffect(() => {
    let present = true;
    if (!plat.photo) return definirImage(null);
    if (!lues.has(plat.photo)) lues.set(plat.photo, lirePhoto(plat.id));
    void lues.get(plat.photo)!.then((i) => present && definirImage(i));
    return () => void (present = false);
  }, [plat.id, plat.photo]);
  return image ? (
    <img className="photo" src={image} alt="" />
  ) : (
    <span className="photo sans" aria-hidden="true">
      {plat.nom.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Recadre au format 4/3 et allège, pour que le menu s'ouvre vite et sans Internet. */
export async function preparerPhoto(source: Blob): Promise<string> {
  const image = new Image();
  image.src = URL.createObjectURL(source);
  try {
    await image.decode();
  } catch {
    throw new Error("Cette image ne peut pas être lue. Essayez une photo JPEG ou PNG.");
  } finally {
    URL.revokeObjectURL(image.src);
  }
  const { naturalWidth: l, naturalHeight: h } = image;
  const [cl, ch] = l / h > 4 / 3 ? [(h * 4) / 3, h] : [l, (l * 3) / 4];
  for (const [largeur, qualite] of [
    [480, 0.75],
    [480, 0.6],
    [400, 0.55],
    [320, 0.5],
    [240, 0.45],
  ] as const) {
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = (largeur * 3) / 4;
    const dessin = toile.getContext("2d")!;
    dessin.fillStyle = "#fff";
    dessin.fillRect(0, 0, toile.width, toile.height);
    dessin.drawImage(image, (l - cl) / 2, (h - ch) / 2, cl, ch, 0, 0, toile.width, toile.height);
    const resultat = toile.toDataURL("image/jpeg", qualite);
    if (resultat.length <= PHOTO_MAX) return resultat;
  }
  throw new Error("Cette photo est trop lourde. Essayez-en une autre.");
}
