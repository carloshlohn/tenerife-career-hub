// Marcos reais do CD Tenerife. Cada um foi conferido na fonte indicada em 25/12/2026; texto próprio.
// Sem fonte que confirme data ou placar, fica fora (por isso não há, por exemplo, o acesso de 1961).

export interface Marco {
  /** AAAA ou AAAA-MM-DD, conforme o que a fonte confirma. */
  data: string
  titulo: string
  texto: string
  fonte: { nome: string; url: string }
}

const HISTORIA_DO_CLUBE = {
  nome: 'CD Tenerife, rota histórica',
  url: 'https://historia.clubdeportivotenerife.es/wp-content/uploads/2022/06/Ruta-historico-cultural-del-CD-Tenerife_opt2_compressed.pdf',
}
const DIARIO = 'https://www.eldiario.es/canariasahora/Deportes/'
const ACESSOS = { nome: 'elDiario.es', url: `${DIARIO}futbol/historia-saltos-vacio-regresos-triunfales_1_13187429.amp.html` }
const EUROPA = {
  nome: 'FBref',
  url: 'https://aws.fbref.com/en/squads/27cc9c62/1993-1994/c19/Tenerife-Stats-Europa-League',
}
const SONHO = {
  nome: 'Diario de Avisos',
  url: 'https://diariodeavisos.elespanol.com/2023/06/cd-tenerife-sueno-europeo/',
}
const DFB = 'https://datencenter.dfb.de/en/data-center/europa-league/1996-1997/'

/** Em ordem de data. */
export const MARCOS: Marco[] = [
  { data: '1922', titulo: 'Fundação', texto: 'Nasce o CD Tenerife.', fonte: HISTORIA_DO_CLUBE },
  {
    data: '1925-07-25', titulo: 'O estádio',
    texto: 'É inaugurado o campo de Santa Cruz que hoje se chama Heliodoro Rodríguez López.',
    fonte: { nome: 'elDiario.es', url: `${DIARIO}futbol/casa-centenaria-cd-tenerife_1_12481639.amp.html` },
  },
  {
    data: '1953-05-31', titulo: 'Rumo à Segunda',
    texto: 'Um 3 a 0 sobre o Orihuela, em casa, garante o acesso no jogo de volta.', fonte: ACESSOS,
  },
  { data: '1971-05-30', titulo: 'Acesso em casa', texto: 'O Tenerife sobe com um 4 a 0 sobre o Real Unión de Irún.', fonte: ACESSOS },
  { data: '1983-05-15', titulo: 'De volta à Segunda', texto: 'Goleada por 6 a 0 em casa confirma o acesso.', fonte: ACESSOS },
  { data: '1989', titulo: 'Segunda subida à elite', texto: 'O acesso à Primeira Divisão é selado em Sevilha.', fonte: HISTORIA_DO_CLUBE },
  {
    data: '1992-06-07', titulo: '3 a 2 no Real Madrid',
    texto: 'Na última rodada, o Tenerife sai perdendo por 2 a 0, vira para 3 a 2 sobre o Real Madrid no Heliodoro, e o título espanhol fica com o Barcelona.',
    fonte: { nome: 'elDiario.es', url: `${DIARIO}cd-tenerife-quita-real-madrid-barca-futbol_1_6027597.html` },
  },
  {
    data: '1993-06-20', titulo: 'O Madrid cai de novo, e vem a Europa',
    texto: 'Outra última rodada, outro Real Madrid batido: 2 a 0. O Tenerife termina em 5º e vai à Copa da UEFA pela primeira vez.',
    fonte: SONHO,
  },
  { data: '1993-09-15', titulo: 'Estreia europeia', texto: 'Empate em 2 a 2 com o Auxerre no Heliodoro. A classificação viria na França, com 1 a 0.', fonte: EUROPA },
  {
    data: '1993-12-08', titulo: 'Vitória sobre a Juventus',
    texto: 'Nas oitavas da Copa da UEFA, o Tenerife vence a Juventus por 2 a 1 em casa, mas o 3 a 0 da ida classifica os italianos.', fonte: EUROPA,
  },
  { data: '1996', titulo: 'Quinto lugar, outra vez', texto: 'Com Jupp Heynckes, o Tenerife repete o 5º lugar no Campeonato Espanhol.', fonte: SONHO },
  {
    data: '1997-04-08', titulo: 'Semifinal europeia',
    texto: 'Na semifinal da Copa da UEFA, o Tenerife vence o Schalke 04 por 1 a 0 no Heliodoro.',
    fonte: { nome: 'Federação Alemã (DFB)', url: `${DFB}1/cd-tenerife-fc-schalke-04-610215` },
  },
  {
    data: '1997-04-22', titulo: 'A final que escapou',
    texto: 'Em Gelsenkirchen, o Schalke faz 2 a 0 na prorrogação e tira o Tenerife da decisão.',
    fonte: { nome: 'Federação Alemã (DFB)', url: `${DFB}2/fc-schalke-04-cd-tenerife-610216` },
  },
  { data: '2001', titulo: 'Elite, via Leganés', texto: 'O acesso à Primeira Divisão é confirmado em Leganés.', fonte: HISTORIA_DO_CLUBE },
  { data: '2009', titulo: 'Elite, via Girona', texto: 'O acesso à Primeira Divisão é confirmado em Girona.', fonte: HISTORIA_DO_CLUBE },
  { data: '2013', titulo: 'Volta à Segunda', texto: 'O playoff contra o Hospitalet termina com acesso.', fonte: ACESSOS },
  {
    data: '2017-06-24', titulo: 'Parou na final do playoff',
    texto: 'Derrota por 3 a 1 para o Getafe deixa o acesso para depois.',
    fonte: { nome: 'LaLiga', url: 'https://www.laliga.com/en-GB/match/temporada-2016-2017-laliga-1-2-3-getafe-cf-cd-tenerife-43' },
  },
  {
    data: '2022-06-19', titulo: 'Outra final de playoff',
    texto: 'Depois de um 0 a 0 na ida, o Girona vence por 3 a 1 no Heliodoro e fica com a vaga.',
    fonte: { nome: 'Sky Sport Italia', url: 'https://sport.sky.it/calcio/liga/2022/06/19/tenerife-girona-playoff-promozione-liga-risultato' },
  },
  {
    data: '2025-05-10', titulo: 'A queda',
    texto: 'A três rodadas do fim, está confirmado o rebaixamento para a terceira divisão.',
    fonte: { nome: 'Diario de Avisos', url: 'https://diariodeavisos.elespanol.com/2025/05/el-cd-tenerife-desciende-a-primera-rfef/' },
  },
  {
    data: '2026-05-01', titulo: 'A volta imediata',
    texto: 'Um 2 a 0 sobre o Barakaldo, no Heliodoro, devolve o Tenerife à Segunda com quatro rodadas de antecedência.',
    fonte: { nome: 'elDiario.es', url: `${DIARIO}futbol/cd-tenerife-celebra-victoria-barakaldo-regreso-segunda_1_13189220.html` },
  },
]
