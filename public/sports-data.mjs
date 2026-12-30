import {calendarData} from './calendar-data.mjs';
// Sporting records are independent of market status and the formation ranking.
// The club's 2026 roster is a reference; these shirt numbers are NOT assigned for 2027.
const rosterSource = 'https://cruzados.cl/primer-equipo/';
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
    'corral': reference(25, '2005-03-09', 173, 68),
    // Institutional biographies, checked 2026-12-30. Measurements are reference
    // values from the source, not medical examinations or 2027 UC roster data.
    reyes: {birthDate:'2003-11-19',heightCm:194,source:'https://www.canaries.co.uk/player/vicente-reyes',sourceLabel:'Norwich City'},
    pavez: {birthDate:'1995-09-17',heightCm:176,source:'https://www.ohigginsfc.cl/primerequipo/plantel.php?id=218',sourceLabel:"O’Higgins · plantel 2026"},
    servin: {birthDate:'2003-06-05',heightCm:177,weightKg:74,source:'https://www.apf.org.py/jugadores/thiago-servin-7030',sourceLabel:'Asociación Paraguaya de Fútbol'},
    salinas: {birthDate:'1999-12-04',heightCm:179,preferredFoot:'Derecho',source:'https://coquimbounido.cl/jugador/21/francisco-antonio',sourceLabel:'Coquimbo Unido'},
    ruiz: {birthDate:'1998-12-20',heightCm:168,weightKg:65,birthPlace:'Comodoro de Rivadavia',birthCountry:'Argentina',preferredFoot:'Izquierdo',source:'https://www.rsl.com/monarchs/players/pablo-ruiz/',sourceLabel:'Real Salt Lake',sourceNote:'Altura y peso convertidos de pies/pulgadas y libras, redondeados.'},
    metilli: {birthDate:'1997-03-29',heightCm:177,source:'https://belgrano.com.ar/jugador/francisco-gonzalez-metilli/',sourceLabel:'Belgrano'},
    lago: {birthDate:'2002-08-05',source:'https://cdn.conmebol.com/wp-content/uploads/2023/04/Anuario-Conmebol-Libertadores-2022-PT.pdf#page=11',sourceLabel:'CONMEBOL · Anuario Libertadores 2022'}
  },
  teams: calendarData.teams,
  fixtures: calendarData.fixtures,
  calendarCheckedOn: calendarData.checkedOn,
  calendarCoverage: calendarData.coverage,
  calendarSource: 'https://www.campeonatochileno.cl/ligas/liga-de-primera-mercado-libre/'
};
