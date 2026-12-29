export const calendarData = {
  "season": 2027,
  "checkedOn": "2026-12-29",
  "coverage": {
    "liga-primera": "pending",
    "copa-chile": "pending",
    "copa-liga": "pending",
    "sudamericana": "partial",
    "supercopa": "partial"
  },
  "teams": {
    "uc": {
      "name": "Universidad Católica",
      "short": "UC",
      "crest": "crests/uc.png",
      "source": "https://www.campeonatochileno.cl/wp-content/uploads/2025/01/catolica.png"
    },
    "la-serena": {
      "name": "Deportes La Serena",
      "short": "DLS",
      "crest": "crests/la-serena.png",
      "source": "https://www.campeonatochileno.cl/wp-content/uploads/2025/01/laserena.png"
    },
    "colo-colo": {
      "name": "Colo-Colo",
      "short": "CC",
      "crest": "crests/colo-colo.png",
      "source": "https://www.campeonatochileno.cl/wp-content/uploads/2025/01/colocolo.png"
    },
    "coquimbo-unido": {
      "name": "Coquimbo Unido",
      "short": "COQ",
      "crest": "crests/coquimbo-unido.png",
      "source": "https://www.campeonatochileno.cl/wp-content/uploads/2026/02/coquimbo.png"
    },
    "universidad-de-chile": {
      "name": "Universidad de Chile",
      "short": "UCH",
      "crest": "crests/universidad-de-chile.png",
      "source": "https://www.campeonatochileno.cl/wp-content/uploads/2025/01/UChile.png"
    }
  },
  "fixtures": [
    {
      "id": "2027-sudamericana-primera-ida-uc-la-serena",
      "home": "uc",
      "away": "la-serena",
      "competitionId": "sudamericana",
      "competition": "CONMEBOL Sudamericana",
      "phase": "Primera fase · Ida",
      "status": "scheduled",
      "kickoff": "2027-02-25T22:00:00Z",
      "date": null,
      "venue": "Claro Arena",
      "source": "https://gol.conmebol.com/sudamericana/es/noticias/conmebol-sudamericana-2027-calendario-primera-fase"
    },
    {
      "id": "2027-sudamericana-primera-vuelta-uc-la-serena",
      "home": "la-serena",
      "away": "uc",
      "competitionId": "sudamericana",
      "competition": "CONMEBOL Sudamericana",
      "phase": "Primera fase · Vuelta",
      "status": "scheduled",
      "kickoff": "2027-03-04T22:00:00Z",
      "date": null,
      "venue": null,
      "source": "https://gol.conmebol.com/sudamericana/es/noticias/conmebol-sudamericana-2027-calendario-primera-fase"
    },
    {
      "id": "2027-supercopa-semifinal-colo-colo-uc",
      "home": "colo-colo",
      "away": "uc",
      "competitionId": "supercopa",
      "competition": "Supercopa 2027",
      "phase": "Semifinal · 2",
      "status": "scheduled",
      "kickoff": "2027-01-20T21:30:00Z",
      "date": null,
      "venue": "Estadio Municipal Francisco Sánchez Rumoroso",
      "source": "https://www.campeonatochileno.cl/ligas/supercopa-2027/"
    }
  ],
  "standings": {
    "liga-primera": {
      "status": "pending",
      "tables": []
    },
    "copa-chile": {
      "status": "pending",
      "tables": []
    },
    "copa-liga": {
      "status": "pending",
      "tables": []
    },
    "sudamericana": {
      "status": "not_applicable",
      "phase": "Primera fase · Ida y vuelta",
      "source": "https://gol.conmebol.com/sudamericana/es/noticias/conmebol-sudamericana-2027-calendario-primera-fase",
      "tables": []
    },
    "supercopa": {
      "status": "not_applicable",
      "phase": "Semifinales y final",
      "source": "https://www.campeonatochileno.cl/ligas/supercopa-2027/",
      "tables": []
    }
  },
  "tournaments": {
    "supercopa": {
      "source": "https://www.campeonatochileno.cl/ligas/supercopa-2027/",
      "fixtures": [
        {
          "id": "2027-supercopa-semifinal-coquimbo-u-de-chile",
          "home": "coquimbo-unido",
          "away": "universidad-de-chile",
          "competitionId": "supercopa",
          "competition": "Supercopa 2027",
          "phase": "Semifinal · 1",
          "status": "scheduled",
          "kickoff": "2027-01-19T21:30:00Z",
          "date": null,
          "venue": "Estadio Municipal Francisco Sánchez Rumoroso",
          "source": "https://www.campeonatochileno.cl/ligas/supercopa-2027/"
        },
        {
          "fixtureId": "2027-supercopa-semifinal-colo-colo-uc"
        },
        {
          "id": "2027-supercopa-final",
          "home": null,
          "away": null,
          "competitionId": "supercopa",
          "competition": "Supercopa 2027",
          "phase": "Final",
          "status": "date_only",
          "kickoff": null,
          "date": "2027-01-24",
          "venue": "Estadio Municipal Francisco Sánchez Rumoroso",
          "source": "https://www.campeonatochileno.cl/ligas/supercopa-2027/"
        }
      ]
    }
  }
};
