import type { Collegue } from "@fiessou/noyau";

/** Une liste courte, rangée par service quand il y en a. */
export function ChoixCollegue({
  titre,
  equipe,
  choisi,
  choisir,
  vide,
}: {
  titre: string;
  equipe: Collegue[];
  choisi: Collegue | null;
  choisir: (c: Collegue | null) => void;
  /** Texte de l'absence de choix, quand elle est permise. */
  vide?: string;
}) {
  const services = [...new Set(equipe.map((c) => c.service ?? ""))].sort((a, b) => Number(!a) - Number(!b) || a.localeCompare(b, "fr"));
  const options = (service: string) =>
    equipe
      .filter((c) => (c.service ?? "") === service)
      .map((c) => (
        <option key={c.id} value={c.id}>
          {c.nom}, {c.poste}
        </option>
      ));
  return (
    <label className="champ">
      {titre}
      <select value={choisi?.id ?? ""} required={!vide} onChange={(e) => choisir(equipe.find((c) => c.id === e.target.value) ?? null)}>
        <option value="">{vide ?? "Choisir une personne"}</option>
        {services.map((s) =>
          s ? (
            <optgroup key={s} label={s}>
              {options(s)}
            </optgroup>
          ) : (
            options(s)
          ),
        )}
      </select>
    </label>
  );
}
