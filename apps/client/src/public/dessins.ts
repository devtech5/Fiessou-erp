/* Les scènes de la page Pro, dessinées pour Fiessou. « var(--a) » est la couleur du secteur. */

const T = (x: number, y: number, corps: number, texte: string, plus = "") =>
  `<text x="${x}" y="${y}" font-size="${corps}" fill="#f3fafb" ${plus}>${texte}</text>`;
const R = (x: number, y: number, l: number, h: number, rayon: number, fond: string, plus = "") =>
  `<rect x="${x}" y="${y}" width="${l}" height="${h}" rx="${rayon}" fill="${fond}" ${plus}/>`;
const C = (x: number, y: number, rayon: number, fond: string, plus = "") =>
  `<circle cx="${x}" cy="${y}" r="${rayon}" fill="${fond}" ${plus}/>`;
const P = (d: string, fond: string, plus = "") => `<path d="${d}" fill="${fond}" ${plus}/>`;
const G = 'font-weight="700"';
const D = 'opacity=".72"';
/** Une fiche posée sur la scène. */
const fiche = (x: number, y: number, l: number, h: number, dedans: string, flotte = true) =>
  `<g class="${flotte ? "pub-flotte" : ""}"><g transform="translate(${x} ${y})">${R(0, 0, l, h, 18, "#0b2c34", 'stroke="#fff" stroke-opacity=".16"')}${dedans}</g></g>`;
const table = (x: number, y: number, n: number, occ: 0 | 1, k = 4) => {
  let s = "";
  for (let i = 0; i < k; i++) {
    const a = (i * 2 * Math.PI) / k + 0.78;
    s += C(x + Math.cos(a) * 43, y + Math.sin(a) * 43, 12, occ ? "var(--a)" : "#38565e", occ ? 'opacity=".75"' : "");
  }
  return (
    s +
    C(x, y, 31, occ ? "var(--a)" : "#1d434c") +
    T(x, y + 7, 19, String(n), 'text-anchor="middle" font-weight="800"' + (occ ? ' style="fill:#0b1c20"' : ""))
  );
};

export const DESSINS = {
  resto: () =>
    R(0, 0, 560, 420, 0, "#0a2027") +
    [0, 1, 2, 3, 4, 5, 6].map((i) => P("M" + i * 90 + " 0v420", "none", 'stroke="#fff" stroke-opacity=".04"')).join("") +
    R(0, 0, 560, 54, 0, "#15363f") +
    R(26, 17, 150, 20, 10, "#2b525c") +
    T(200, 34, 15, "Comptoir", D) +
    table(90, 122, 1, 1) +
    table(220, 122, 2, 0) +
    table(90, 237, 3, 0) +
    table(220, 237, 4, 1, 6) +
    table(90, 352, 5, 1) +
    table(220, 352, 6, 0) +
    fiche(
      312,
      96,
      218,
      226,
      T(20, 34, 14, "Bon de cuisine", D) +
        T(20, 62, 22, "Table 4", G) +
        P("M20 80h178", "none", 'stroke="#fff" stroke-opacity=".2" stroke-dasharray="4 5"') +
        T(20, 108, 16, "2 Attiéké poisson") +
        T(20, 136, 16, "1 Kedjenou") +
        T(20, 164, 16, "3 Bissap") +
        R(20, 182, 120, 28, 14, "var(--a)") +
        T(80, 201, 14, "En préparation", 'text-anchor="middle" font-weight="600" style="fill:#0b1c20"'),
    ),

  boutique: () => {
    const ch = (x: number, y: number, c: string) =>
      '<g transform="translate(' +
      x +
      " " +
      y +
      ')">' +
      P("M4 30V8c8 8 16 6 22-4 6 12 20 17 36 20 8 2 10 6 9 12H4z", c) +
      P("M2 34h70v5a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z", "#fff") +
      P("M30 14l8-4M37 20l8-4", "none", 'stroke="#fff" stroke-width="3" stroke-linecap="round"') +
      "</g>";
    let s = R(0, 0, 560, 420, 0, "#23131f");
    ["#f08fd0", "#ffd166", "#7cc4ff", "#ff8a70", "#8be0b5", "#f3fafb", "#f08fd0", "#7cc4ff", "#ffd166"].forEach(
      (c, i) => (s += ch(36 + (i % 3) * 104, 42 + ((i / 3) | 0) * 116, c)),
    );
    [92, 208, 324].forEach((y) => (s += R(20, y, 322, 12, 4, "#8a4f74") + R(20, y + 12, 322, 6, 2, "#5d3350")));
    return (
      s +
      R(20, 398, 540, 22, 0, "#160a13") +
      fiche(
        334,
        70,
        200,
        268,
        P("M0 250V18A18 18 0 0 1 18 0h164a18 18 0 0 1 18 18v232l-20 14-20-14-20 14-20-14-20 14-20-14-20 14-20-14-20 14z", "#fff") +
          (
            [
              ["Awa Chaussures", 18, 40, 700],
              ["Baskets 42", 18, 80, 400],
              ["25 000 F", 18, 102, 600],
              ["Lacets", 18, 134, 400],
              ["1 500 F", 18, 156, 600],
              ["Total", 18, 198, 400],
              ["26 500 F", 18, 226, 800],
            ] as const
          )
            .map((l, i) => {
              const [t, x, y, g] = l;
              return T(x, y, i === 6 ? 25 : 16, t, 'font-weight="' + g + '" style="fill:#2a1424"');
            })
            .join("") +
          P("M18 172h164", "none", 'stroke="#2a1424" stroke-opacity=".25" stroke-dasharray="4 5"'),
      )
    );
  },

  hotel: () => {
    let s = R(0, 0, 560, 420, 0, "#101d33") + C(455, 74, 34, "#ffe6b5") + C(469, 66, 30, "#101d33");
    (
      [
        [30, 60],
        [110, 30],
        [330, 52],
        [380, 130],
        [520, 150],
        [290, 24],
      ] as const
    ).forEach((p) => (s += C(p[0], p[1], 2.5, "#fff", 'opacity=".7"')));
    s +=
      R(60, 84, 270, 336, 8, "#3a2718") +
      R(60, 84, 40, 336, 8, "#4c3420") +
      R(120, 56, 150, 34, 8, "var(--a)") +
      T(195, 79, 17, "AKWABA", 'text-anchor="middle" font-weight="800" letter-spacing="2" style="fill:#2a1705"');
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 5; c++) s += R(82 + c * 48, 112 + r * 46, 30, 30, 5, (r * 3 + c * 2) % 5 < 2 ? "#ffd58c" : "#22170e");
    return (
      s +
      R(60, 300, 270, 16, 0, "var(--a)") +
      [0, 1, 2, 3, 4, 5]
        .map(
          (i) =>
            P("M" + (60 + i * 45) + " 316h22.5v16a11 11 0 0 1-22.5 0z", "#fff") +
            P("M" + (82.5 + i * 45) + " 316h22.5v16a11 11 0 0 1-22.5 0z", "var(--a)"),
        )
        .join("") +
      R(78, 350, 100, 70, 4, "#ffd58c") +
      R(196, 350, 56, 70, 4, "#22170e") +
      R(268, 350, 48, 70, 4, "#ffd58c") +
      R(0, 408, 560, 12, 0, "#0a1220") +
      P("M360 408c-4-60-2-96 8-124", "none", 'stroke="#5a4028" stroke-width="9" stroke-linecap="round"') +
      [
        "M368 284c-34-26-60-14-72 8 26-8 48-10 72-8z",
        "M368 284c34-26 60-14 72 8-26-8-48-10-72-8z",
        "M368 284c-22-34-10-58 8-70 2 28 2 48-8 70z",
        "M368 284c12-34 36-46 58-42-20 16-36 28-58 42z",
      ]
        .map((d) => P(d, "#2f7d57"))
        .join("") +
      fiche(
        346,
        132,
        196,
        132,
        T(18, 34, 14, "Restaurant, ce midi", D) +
          T(18, 70, 26, "12 couverts", 'font-weight="800" letter-spacing="-1"') +
          T(18, 106, 15, "5 tables installées", D),
      )
    );
  },

  transport: () => {
    let s = R(0, 0, 560, 420, 0, "#0a1c2c");
    (
      [
        [14, 150, 54],
        [74, 88, 72],
        [152, 128, 52],
        [210, 170, 60],
        [420, 110, 66],
        [492, 150, 60],
      ] as const
    ).forEach((b, k) => {
      s += R(b[0], b[1], b[2], 210, 4, k % 2 ? "#153450" : "#112a42");
      for (let y = b[1] + 16; y < 290; y += 26)
        for (let x = b[0] + 10; x < b[0] + b[2] - 12; x += 18)
          if ((x + y * 3 + k) % 5 > 1) s += R(x, y, 9, 11, 2, "#ffd98c", 'opacity=".55"');
    });
    s += R(0, 310, 560, 110, 0, "#081320") + [0, 1, 2, 3, 4, 5].map((i) => R(10 + i * 100, 366, 56, 6, 3, "#2f4d68")).join("");
    return (
      s +
      '<g class="pub-roule"><g transform="translate(190 268)">' +
      P("M12 48c2-10 8-14 24-16l24-26c4-4 8-6 14-6h54c8 0 14 3 19 9l19 23 24 6c8 2 12 7 12 15v17H6z", "var(--a)") +
      P("M66 32l18-19c2-2 4-3 7-3h13v22zM114 10h14c5 0 8 1 11 5l14 17h-39z", "#0a1c2c") +
      R(196, 42, 12, 10, 4, "#fff4c9") +
      R(8, 42, 10, 9, 3, "#ff6b5c") +
      [54, 162].map((x) => C(x, 72, 19, "#050d15") + C(x, 72, 9, "#8fa6b8")).join("") +
      "</g></g>" +
      P(
        "M330 214c0-24 30-28 60-44s54-18 74-42",
        "none",
        'stroke="var(--a)" stroke-width="4" stroke-dasharray="2 12" stroke-linecap="round"',
      ) +
      C(330, 216, 8, "#fff") +
      P("M464 128c-16-20-22-28-22-40a22 22 0 0 1 44 0c0 12-6 20-22 40z", "var(--a)") +
      C(464, 87, 8, "#0a1c2c") +
      fiche(
        24,
        30,
        228,
        104,
        T(18, 32, 14, "Course de 14 h 30", D) +
          T(18, 60, 18, "Plateau, aéroport", G) +
          T(18, 86, 18, "9 200 F", G + ' style="fill:var(--a)"'),
      )
    );
  },

  mobile: () => {
    const N4 = [
      ["Wave", 0.82, "410 000 F"],
      ["Orange", 0.56, "280 000 F"],
      ["MTN", 0.68, "340 000 F"],
      ["Moov", 0.18, "45 000 F"],
    ] as const;
    return (
      R(0, 0, 560, 420, 0, "#262206") +
      C(150, 190, 170, "#4a4109") +
      P("M20 158C34 66 266 66 280 158z", "var(--a)") +
      P("M94 158c4-50 22-76 56-76s52 26 56 76z", "#fff") +
      R(146, 60, 8, 300, 3, "#d8c88a") +
      R(48, 290, 204, 130, 14, "#6a5c0c") +
      R(36, 276, 228, 24, 8, "var(--a)") +
      T(150, 360, 19, "Dépôt, retrait", 'text-anchor="middle" font-weight="700"') +
      R(176, 214, 38, 62, 8, "#0b1c20") +
      R(181, 221, 28, 44, 3, "#fff") +
      C(100, 232, 21, "#7a4a2b") +
      P("M66 276c0-32 68-32 68 0z", "#f3fafb") +
      P("M80 226c2-20 38-20 40 0-14-6-26-6-40 0z", "#201208") +
      fiche(
        292,
        44,
        244,
        332,
        T(22, 38, 15, "Vos soldes", 'font-weight="700"') +
          N4.map(
            (n, i) =>
              T(22, 82 + i * 64, 16, n[0], 'font-weight="600"') +
              T(222, 82 + i * 64, 15, n[2], 'text-anchor="end" ' + (i === 3 ? 'style="fill:#ff9a8a"' : D)) +
              R(22, 94 + i * 64, 200, 10, 5, "#1d434c") +
              R(22, 94 + i * 64, 200 * n[1], 10, 5, i === 3 ? "#ff7a6b" : "var(--a)"),
          ).join("") +
          T(22, 316, 14, "Moov est à recharger", 'style="fill:#ff9a8a"'),
        false,
      )
    );
  },

  medical: () => {
    const bo = (x: number, y: number, w: number, c: string, l: string) =>
      R(x, y, w, 84, 8, "#f3fafb") +
      R(x, y, w, 26, 8, c) +
      R(x, y + 16, w, 10, 0, c) +
      P("M" + (x + 18) + " " + (y + 42) + "h8v8h8v8h-8v8h-8v-8h-8v-8h8z", c) +
      T(x + 44, y + 62, 15, l, 'font-weight="600" style="fill:#0d2c22"');
    return (
      R(0, 0, 560, 420, 0, "#08231b") +
      R(24, 146, 512, 12, 4, "#2c6b54") +
      R(24, 268, 512, 12, 4, "#2c6b54") +
      bo(44, 62, 140, "#2f9a70", "Lot 114") +
      bo(200, 62, 140, "#7cc4ff", "Lot 118") +
      bo(44, 184, 140, "#ffb35c", "Lot 97") +
      bo(200, 184, 140, "#2f9a70", "Lot 121") +
      P("M392 146v-60h16l6-18h26l6 18h16v60z", "#f3fafb") +
      R(404, 104, 46, 22, 4, "#5fe0a8") +
      fiche(
        24,
        296,
        512,
        104,
        T(22, 32, 15, "Péremptions à venir", 'font-weight="700"') +
          R(22, 52, 468, 10, 5, "#1d434c") +
          C(70, 57, 11, "#ff7a6b", 'class="pub-clignote"') +
          C(236, 57, 9, "var(--a)") +
          C(402, 57, 9, "var(--a)") +
          T(22, 88, 14, "Lot 97, 30 jours", 'style="fill:#ff9a8a"') +
          T(236, 88, 14, "Lot 114, 5 mois", 'text-anchor="middle" ' + D) +
          T(402, 88, 14, "Lot 118, 1 an", 'text-anchor="middle" ' + D),
        false,
      )
    );
  },

  entreprise: () => {
    let s = R(0, 0, 560, 420, 0, "#121738") + C(110, 96, 46, "#2a3275");
    s +=
      R(52, 180, 150, 230, 4, "#1f2760") +
      [0, 1, 2, 3]
        .map((r) =>
          [0, 1, 2]
            .map((c) => R(68 + c * 44, 198 + r * 50, 28, 30, 3, r ? "#121738" : "none", r ? "" : 'stroke="#5a66c8" stroke-width="2"'))
            .join(""),
        )
        .join("") +
      R(40, 172, 174, 8, 2, "var(--a)") +
      R(236, 70, 12, 340, 2, "#ffc24a") +
      R(150, 82, 230, 10, 2, "#ffc24a") +
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
        .map((i) => P("M236 " + (96 + i * 31) + "l12 31", "none", 'stroke="#8c5f0a" stroke-width="2.5"'))
        .join("") +
      P("M242 52l-90 32M242 52l136 32", "none", 'stroke="#ffc24a" stroke-width="3"') +
      R(232, 92, 24, 24, 4, "#fff") +
      P("M178 92v52", "none", 'stroke="#fff" stroke-width="2"') +
      R(156, 144, 44, 16, 3, "#ff8a70") +
      R(0, 408, 560, 12, 0, "#0a0d24");
    return (
      s +
      fiche(
        286,
        130,
        250,
        250,
        T(22, 36, 14, "Bon de caisse", D) +
          T(22, 68, 26, "85 000 F", 'font-weight="800" letter-spacing="-1"') +
          (
            [
              ["Demandé", "Chef de chantier", 1],
              ["Approuvé", "Direction", 1],
              ["Décaissé", "En attente", 0],
            ] as const
          )
            .map(
              (e, i) =>
                (i < 2 ? P("M36 " + (110 + i * 50) + "v50", "none", 'stroke="var(--a)" stroke-width="3" stroke-opacity=".5"') : "") +
                C(36, 106 + i * 50, 12, e[2] ? "var(--a)" : "#0b2c34", e[2] ? "" : 'stroke="var(--a)" stroke-width="3"') +
                (e[2]
                  ? P(
                      "M30 " + (106 + i * 50) + "l4 5 8-9",
                      "none",
                      'stroke="#0b1c20" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"',
                    )
                  : "") +
                T(62, 104 + i * 50, 16, e[0], 'font-weight="600"') +
                T(62, 122 + i * 50, 14, e[1], D),
            )
            .join(""),
      )
    );
  },
};
