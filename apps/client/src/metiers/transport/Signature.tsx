import { useRef, useState } from "react";

import { Erreur, useAction } from "../../outils.tsx";

const [LARGEUR, HAUTEUR] = [900, 360];

/** Signer du doigt ou à la souris. La signature se garde comme une photo de la fiche. */
export function Signature({ nom, signer }: { nom: string; signer: (image: string) => Promise<unknown> }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const trace = useRef(false);
  const [ouvert, definirOuvert] = useState(false);
  const [signe, definirSigne] = useState(false);
  const { enCours, erreur, lancer } = useAction();
  if (!ouvert)
    return (
      <button className="bouton creux large" onClick={() => definirOuvert(true)}>
        Faire signer le destinataire
      </button>
    );
  const vider = () => {
    const c = toile.current!.getContext("2d")!;
    // Encre noire sur papier blanc, quel que soit le thème : la preuve s'imprime.
    c.fillStyle = "#fff";
    c.fillRect(0, 0, LARGEUR, HAUTEUR);
    definirSigne(false);
  };
  const point = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const cadre = ev.currentTarget.getBoundingClientRect();
    return [((ev.clientX - cadre.left) / cadre.width) * LARGEUR, ((ev.clientY - cadre.top) / cadre.height) * HAUTEUR] as const;
  };
  return (
    <section className="carte pile">
      <h2>Signature de {nom}</h2>
      <canvas
        ref={(c) => {
          if (c && c !== toile.current) {
            toile.current = c;
            vider();
          }
        }}
        className="signature"
        width={LARGEUR}
        height={HAUTEUR}
        aria-label={`Zone de signature de ${nom}`}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          const c = ev.currentTarget.getContext("2d")!;
          Object.assign(c, { lineWidth: 5, lineCap: "round", lineJoin: "round", strokeStyle: "#111" });
          c.beginPath();
          c.moveTo(...point(ev));
          trace.current = true;
        }}
        onPointerMove={(ev) => {
          if (!trace.current) return;
          const c = ev.currentTarget.getContext("2d")!;
          c.lineTo(...point(ev));
          c.stroke();
          definirSigne(true);
        }}
        onPointerUp={() => void (trace.current = false)}
        onPointerCancel={() => void (trace.current = false)}
      />
      <Erreur texte={erreur} />
      <div className="deux">
        <button
          className="bouton"
          disabled={enCours || !signe}
          onClick={() => void lancer(() => signer(toile.current!.toDataURL("image/jpeg", 0.7)))}
        >
          Valider
        </button>
        <button className="bouton creux" disabled={enCours} onClick={vider}>
          Effacer
        </button>
      </div>
      <button className="lien" onClick={() => definirOuvert(false)}>
        Annuler
      </button>
    </section>
  );
}
