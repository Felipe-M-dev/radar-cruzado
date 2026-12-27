// Sporting records are independent of market status and the formation ranking.
// The club's 2026 roster is a reference; these shirt numbers are NOT assigned for 2027.
const rosterSource = 'https://cruzados.cl/primer-equipo/';
const sudamericanaSource = 'https://gol.conmebol.com/sudamericana/es/noticias/conmebol-sudamericana-2027-calendario-primera-fase';
const reference = (number, birthDate, heightCm, weightKg) => ({
  previousNumber: number, previousSeason: 2026, birthDate, heightCm, weightKg,
  source: rosterSource
});
export const sportingData = {
  checkedOn: '2026-12-27',
  season: { year: 2027, status: 'not_started', scope: 'Todas las competiciones oficiales', statistics: {} },
  profiles: {
    'bernedo': reference(1, '2001-01-22', 187, 80),
    'valdes': reference(12, '2006-03-05', 180, 77),
    'contreras-m': reference(24, '2005-05-18', 188, 76),
    'gonzalez-d': reference(2, '2002-02-20', 184, 80),
    'arancibia': reference(6, '2006-06-15', 179, 72),
    'ampuero': reference(19, '1993-07-19', 180, 88),
    'sekgotta': reference(45, '2006-11-17', 185, 73),
    'perez-i': reference(4, '2004-06-06', 182, 77),
    'salas-j': reference(44, '2008-02-22', 173, 71),
    'lhuillier': reference(39, '2005-01-15', 176, 70),
    'martinez': reference(14, '1997-01-26', 181, 74),
    'palavecino': reference(10, '1998-05-23', 182, 77),
    'giani': reference(7, '1999-04-07', 181, 72),
    'valencia': reference(20, '1996-07-27', 172, 72),
    'cuevas': reference(15, '1995-04-02', 172, 66),
    'zampedri': reference(9, '1988-02-14', 184, 82),
    'rossel': reference(18, '2005-03-17', 182, 78),
    'montes': reference(11, '2001-04-25', 177, 80),
    'corral': reference(25, '2005-03-09', 173, 68)
  },
  teams: {
    uc: { name: 'Universidad Católica', short: 'UC', crest: 'crests/uc.png', source: 'https://commons.wikimedia.org/wiki/File:Escudo_Club_Deportivo_Universidad_Cat%C3%B3lica.svg' },
    'la-serena': { name: 'Deportes La Serena', short: 'DLS', crest: 'crests/la-serena.png', source: 'https://www.campeonatochileno.cl/wp-content/uploads/2025/01/laserena.png' }
  },
  // Confirmed international dates, published by CONMEBOL on 2026-12-19.
  // Kickoff is stored in UTC and displayed in America/Santiago.
  fixtures: [
    { home: 'uc', away: 'la-serena', kickoff: '2027-02-25T22:00:00Z',
      competition: 'CONMEBOL Sudamericana', phase: 'Primera fase · Ida',
      venue: 'Claro Arena', source: sudamericanaSource },
    { home: 'la-serena', away: 'uc', kickoff: '2027-03-04T22:00:00Z',
      competition: 'CONMEBOL Sudamericana', phase: 'Primera fase · Vuelta',
      venue: null, source: sudamericanaSource }
  ],
  calendarSource: 'https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/',
  calendarNote: 'Próximo encuentro conocido. La programación nacional 2027 aún no está incorporada y puede incluir partidos anteriores.'
};
