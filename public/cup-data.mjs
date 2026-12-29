// Season-specific verified formats. Empty editions are deliberately not extrapolated.
export const cupData = {
  "2026": {
    "copa-liga": {
      "source": "https://www.campeonatochileno.cl/noticias/el-nuevo-torneo-del-futbol-chileno-la-copa-de-la-liga/",
      "phases": [{"id":"groups","label":"Fase de grupos","legs":0},{"id":"semi","label":"Semifinal","legs":2},{"id":"final","label":"Final","legs":1}],
      "group": {"games":6,"ranks":["semifinal","eliminated","eliminated","eliminated"]}
    },
    "copa-chile": {
      "source":"https://www.anfp.cl/?jet_download=72d5bb717f3a70c6511b8959aab6af86f1f17d51#page=32",
      "phases":[{"id":"groups","label":"Fase de grupos","legs":0},{"id":"round16","label":"Octavos de final","legs":2},{"id":"quarter","label":"Cuartos de final","legs":2},{"id":"semi","label":"Semifinal","legs":2},{"id":"final","label":"Final","legs":1}],
      "group":{"games":6,"ranks":["round16","round16","eliminated","eliminated"]}
    },
    "libertadores": {
      "source":"https://cdn.conmebol.com/wp-content/uploads/2025/12/Manual-de-Clubes-CONMEBOL-Libertadores-2026-ESP.pdf#page=43",
      "phases":[{"id":"groups","label":"Fase de grupos","legs":0},{"id":"round16","label":"Octavos de final","legs":2},{"id":"quarter","label":"Cuartos de final","legs":2},{"id":"semi","label":"Semifinal","legs":2},{"id":"final","label":"Final","legs":1}],
      "group":{"games":6,"ranks":["round16","round16","transfer","eliminated"]}
    },
    "supercopa": {
      "source":"https://cruzados.cl/news/detail/universidad-catolica-derroto-4-2-a-huachipato-y-va-por-la-final-de-la-supercopa-2026/",
      "phases":[{"id":"semi","label":"Semifinal","legs":1},{"id":"final","label":"Final","legs":1}]
    }
  },
  "2027": {
    "supercopa": {
      "source":"https://www.campeonatochileno.cl/ligas/supercopa-2027/",
      "phases":[{"id":"semi","label":"Semifinal","legs":1},{"id":"final","label":"Final","legs":1}]
    },
    "libertadores": {
      "source":"https://cdn.conmebol.com/wp-content/uploads/2026/12/CL-ES-Manual-de-Clubes-2027-Version-Digital.pdf#page=35",
      "phases":[{"id":"preliminary","label":"Fase 1","legs":2},{"id":"phase2","label":"Fase 2","legs":2},{"id":"phase3","label":"Fase 3","legs":2},{"id":"groups","label":"Fase de grupos","legs":0},{"id":"round16","label":"Octavos de final","legs":2},{"id":"quarter","label":"Cuartos de final","legs":2},{"id":"semi","label":"Semifinal","legs":2},{"id":"final","label":"Final","legs":1}],
      "group":{"games":6,"ranks":["round16","round16","transfer","eliminated"]}
    },
    "sudamericana": {
      "source":"https://cdn.conmebol.com/wp-content/uploads/2026/12/CS-ES-Manual-de-Clubes-2027-Version-Digital.pdf#page=32",
      "phases":[{"id":"preliminary","label":"Primera fase","legs":2},{"id":"groups","label":"Fase de grupos","legs":0},{"id":"playoff","label":"Playoff de octavos de final","legs":2},{"id":"round16","label":"Octavos de final","legs":2},{"id":"quarter","label":"Cuartos de final","legs":2},{"id":"semi","label":"Semifinal","legs":2},{"id":"final","label":"Final","legs":1}],
      "group":{"games":6,"ranks":["round16","playoff","eliminated","eliminated"]}
    }
  }
};
