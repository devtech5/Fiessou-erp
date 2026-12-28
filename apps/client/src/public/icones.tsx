import { ICONES_PLEINES } from "../icones-pleines.ts";

/** Les icônes pleines du site. Celles qui existent dans l'application viennent d'elle. */
const ICONES: Record<string, string> = {
  ...ICONES_PLEINES,
  // trois personnes
  employes:
    '<circle cx="9.5" cy="20" r="5" fill="#ffb21a"/><path d="M1 40c0-8 3-13 8.5-13S18 32 18 40z" fill="#f26b1d"/><circle cx="38.5" cy="20" r="5" fill="#12a08f"/><path d="M30 40c0-8 3-13 8.5-13S47 32 47 40z" fill="#0a6f64"/><circle cx="24" cy="13" r="7.5" fill="#6d3bbf"/><path d="M10.5 42c0-12 5-18.5 13.5-18.5S37.5 30 37.5 42z" fill="#6d3bbf" stroke="#fff" stroke-width="2"/>',
  // barres qui montent
  ventes:
    '<rect x="5" y="27" width="11" height="15" rx="2" fill="#6d3bbf"/><rect x="18.5" y="18" width="11" height="24" rx="2" fill="#f26b1d"/><rect x="32" y="7" width="11" height="35" rx="2" fill="#ffb21a"/>',
  // signe pour cent
  comptabilite:
    '<path d="M38 7L10 41" stroke="#6d3bbf" stroke-width="7" stroke-linecap="round"/><circle cx="13" cy="14" r="8" fill="#ffb21a"/><circle cx="35" cy="34" r="8" fill="#f26b1d"/>',
  // carton
  inventaire:
    '<path d="M24 4l18 10-18 10L6 14z" fill="#ffb21a"/><path d="M6 14l18 10v20L6 34z" fill="#f26b1d"/><path d="M42 14L24 24v20l18-10z" fill="#6d3bbf"/><path d="M15 9l18 10v6l-4 2v-6L11 11.5z" fill="#fff" opacity=".85"/>',
  // chariot
  achat:
    '<path d="M3 7h5l6 23h23l5-17H11" fill="none" stroke="#26324a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 14h30l-4.5 15H16z" fill="#12a08f"/><path d="M13.5 19.5h27l-1.3 4.5H14.8z" fill="#0a6f64"/><circle cx="18" cy="39" r="4" fill="#f26b1d"/><circle cx="34" cy="39" r="4" fill="#f26b1d"/>',
  // boutique et son auvent
  comptoir:
    '<path d="M8 22h32v20a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2z" fill="#6d3bbf"/><rect x="26" y="29" width="9" height="15" fill="#4c2491"/><rect x="13" y="29" width="9" height="8" rx="1" fill="#fff"/><path d="M8 5h32l5 15H3z" fill="#ffb21a"/><path d="M13.5 5h7L19 20h-8zM27.5 5h7L37 20h-8z" fill="#f26b1d"/><path d="M3 20h42a5.25 5.25 0 0 1-10.5 0 5.25 5.25 0 0 1-10.5 0 5.25 5.25 0 0 1-10.5 0A5.25 5.25 0 0 1 3 20z" fill="#ffb21a"/>',
  // mégaphone
  communication:
    '<path d="M12 29h8l4 13h-7z" fill="#4c2491"/><path d="M8 17h12v14H8a5 5 0 0 1-5-5v-4a5 5 0 0 1 5-5z" fill="#e2484f"/><path d="M20 17L37 7v34L20 31z" fill="#ffb21a"/><rect x="35" y="5" width="5" height="38" rx="2.5" fill="#f26b1d"/><path d="M43 18a8 8 0 0 1 0 12" fill="none" stroke="#1c7df0" stroke-width="3.5" stroke-linecap="round"/>',
  // camion
  transport:
    '<rect x="2" y="11" width="27" height="24" rx="3" fill="#f26b1d"/><path d="M2 19h27v6H2z" fill="#ffb21a"/><path d="M29 18h8l9 9v8H29z" fill="#1c7df0"/><path d="M33 21h3.5l5 6H33z" fill="#fff"/><circle cx="12" cy="37" r="5.5" fill="#26324a"/><circle cx="12" cy="37" r="2" fill="#fff"/><circle cx="37" cy="37" r="5.5" fill="#26324a"/><circle cx="37" cy="37" r="2" fill="#fff"/>',
  // assiette et couverts
  restaurants:
    '<circle cx="24" cy="25" r="17" fill="#dfe6ef"/><circle cx="24" cy="25" r="12" fill="#fff"/><path d="M15 25c2-8 16-9 18-1 1 6-4 9-9 9s-9-3-9-8z" fill="#f26b1d"/><circle cx="28" cy="29" r="3" fill="#12a08f"/><path d="M20 23l6 6M24 21l5 5" stroke="#8a5637" stroke-width="2.2" stroke-linecap="round"/><path d="M4 6v9M4 15v27" stroke="#6d3bbf" stroke-width="4" stroke-linecap="round"/><path d="M44 6v36" stroke="#6d3bbf" stroke-width="4" stroke-linecap="round"/>',
  // sac de courses
  boutiques:
    '<path d="M16 17v-4a8 8 0 0 1 16 0v4" fill="none" stroke="#4c2491" stroke-width="4" stroke-linecap="round"/><path d="M8 15h32l3 29H5z" fill="#e2484f"/><path d="M8 15h32l1 9H7z" fill="#ffb21a"/><circle cx="16" cy="20" r="2" fill="#26324a"/><circle cx="32" cy="20" r="2" fill="#26324a"/>',
};

export const IconePleine = ({ nom }: { nom: string }) => (
  <svg viewBox="0 0 48 48" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES[nom] ?? "" }} />
);
