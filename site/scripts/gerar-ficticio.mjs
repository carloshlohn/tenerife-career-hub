// Carreira inventada para testes e demonstração: nenhum jogador ou clube (fora o Tenerife) existe.
// A mesma chamada devolve sempre o mesmo resultado.
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const CLUBE_ID = 260
const DIA = 24 * 60 * 60 * 1000

const COLUNAS = [
  'id', 'nome', 'nascimento', 'genero', 'aposentado', 'nacionalidadeId', 'posicoes', 'overall', 'potencial',
  'atributos', 'playstyles', 'playstylesPlus', 'pe', 'altura', 'salario', 'clausula', 'contratoAte',
  'clubeId', 'clube', 'liga', 'donoId',
]

const ATRIBUTOS = [
  'acceleration', 'sprint_speed', 'agility', 'balance', 'jumping', 'strength', 'stamina', 'aggression',
  'interceptions', 'attacking_position', 'reactions', 'vision', 'composure', 'ball_control', 'crossing',
  'curve', 'defensive_awareness', 'dribbling', 'finishing', 'free_kick_accuracy', 'heading_accuracy',
  'long_passing', 'long_shots', 'penalties', 'short_passing', 'shot_power', 'sliding_tackle',
  'standing_tackle', 'volleys', 'gk_diving', 'gk_handling', 'gk_kicking', 'gk_positioning', 'gk_reflexes',
]

// Posição principal de cada um dos 28 jogadores do elenco.
const ELENCO = [
  'GK', 'GK', 'GK', 'RB', 'RB', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'CDM', 'CDM', 'CM', 'CM', 'CM',
  'CAM', 'CAM', 'RM', 'RM', 'LM', 'LM', 'RW', 'LW', 'ST', 'ST', 'ST', 'ST',
]
// Código da posição no save, usado nas notas.
const CODIGO_POSICAO = {
  GK: 0, RB: 3, CB: 5, LB: 7, CDM: 10, RM: 12, CM: 14, LM: 16, CAM: 18, RW: 23, ST: 25, LW: 27,
}
const SEGUNDAS = {
  GK: [], RB: ['RM'], CB: ['CDM'], LB: ['LM'], CDM: ['CM', 'CB'], CM: ['CDM', 'CAM'], CAM: ['CM'],
  RM: ['RW'], LM: ['LW'], RW: ['RM', 'ST'], LW: ['LM', 'ST'], ST: ['CAM'],
}

const NOMES = ['Aldo', 'Breno', 'Ciro', 'Dario', 'Elio', 'Fausto', 'Gil', 'Hugo', 'Iker', 'Joel', 'Lino', 'Nilo']
const NOMES_F = ['Alba', 'Bruna', 'Cora', 'Dalia', 'Elisa', 'Flora', 'Gala', 'Iris', 'Lia', 'Mara', 'Nora', 'Vera']
const SOBRENOMES = [
  'Zandrel', 'Quivaro', 'Belmonsa', 'Torvik', 'Marendaz', 'Solvino', 'Pradelha', 'Vorlan', 'Cazelim',
  'Ostrava', 'Lumieri', 'Fenwald', 'Arzubi', 'Nocetto', 'Haldor', 'Vemba',
]

const LIGAS = [
  { nome: 'Spain Segunda División (2)', genero: 'M', primeiroClube: 700100, clubes: ['Atlético Brumal', 'CD Marejada', 'UD Ventisca', 'Real Salitre'] },
  { nome: 'Spain Primera División (1)', genero: 'M', primeiroClube: 700200, clubes: ['Cumbre CF', 'Deportivo Faro Alto', 'SD Calima'] },
  { nome: 'Portugal Primeira Liga (1)', genero: 'M', primeiroClube: 700300, clubes: ['Porto Alísio', 'Vila Enseada FC'] },
  { nome: 'Argentina Primera División (1)', genero: 'M', primeiroClube: 700400, clubes: ['Atlético Médano', 'Club Pampero'] },
  { nome: 'Spain Liga F Femenina (1)', genero: 'F', primeiroClube: 700500, clubes: ['Marea Femenino', 'CF Brisa'] },
  { nome: 'England WSL (1)', genero: 'F', primeiroClube: 700600, clubes: ['Northmere Women', 'Saltcombe Women'] },
]

const CLUBES_DA_TABELA = [
  'Atlético Brumal', 'CD Marejada', 'UD Ventisca', 'Real Salitre', 'CF Bajamar', 'SD Peñasco', 'Racing Duna',
  'CD Arrecife Norte', 'UD Barlovento', 'Sporting Lava', 'CF Mirador', 'CD Sotavento', 'SD Roque Gris',
  'Real Laguna Seca', 'UD Cardonal', 'CF Tabaiba', 'CD Caldera', 'Atlético Malpaís', 'SD Pinar Hondo',
  'UD Charco Azul', 'CF Volcán',
]

function sorteador(semente) {
  let estado = semente >>> 0
  const proximo = () => {
    estado = (estado + 0x6d2b79f5) >>> 0
    let t = estado
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const entre = (minimo, maximo) => minimo + Math.floor(proximo() * (maximo - minimo + 1))
  return { entre, um: (lista) => lista[entre(0, lista.length - 1)], chance: (p) => proximo() < p }
}

const limitar = (valor, minimo, maximo) => Math.min(maximo, Math.max(minimo, valor))
const iso = (instante) => new Date(instante).toISOString().slice(0, 10)

function atributos(sorte, posicao, overall) {
  return Object.fromEntries(
    ATRIBUTOS.map((nome) => {
      const deGoleiro = nome.startsWith('gk_')
      const base = deGoleiro === (posicao === 'GK') ? overall : deGoleiro ? 10 : overall - 30
      return [nome, limitar(base + sorte.entre(-7, 7), 5, 99)]
    }),
  )
}

function jogador(sorte, { id, posicao, genero, overall, idade, anoBase }) {
  const nomes = genero === 'F' ? NOMES_F : NOMES
  const segundas = SEGUNDAS[posicao].filter(() => sorte.chance(0.5))
  return {
    id,
    nome: `${sorte.um(nomes)} ${sorte.um(SOBRENOMES)}`,
    nascimento: iso(Date.UTC(anoBase - idade, sorte.entre(0, 11), sorte.entre(1, 28))),
    genero,
    aposentado: false,
    nacionalidadeId: sorte.entre(1, 60),
    posicoes: [posicao, ...segundas],
    overall,
    potencial: limitar(overall + (idade < 25 ? sorte.entre(2, 14) : sorte.entre(0, 1)), 40, 95),
    atributos: atributos(sorte, posicao, overall),
    playstyles: sorte.chance(0.4) ? [sorte.um(['Rapid', 'Intercept', 'Technical', 'Aerial Fortress'])] : [],
    playstylesPlus: sorte.chance(0.05) ? ['Quick Step'] : [],
    pe: sorte.chance(0.25) ? 'esquerdo' : 'direito',
    altura: genero === 'F' ? sorte.entre(158, 185) : sorte.entre(168, 198),
    salario: sorte.entre(5, 250) * 100,
    clausula: sorte.chance(0.1) ? sorte.entre(2, 40) * 1_000_000 : null,
    contratoAte: anoBase + sorte.entre(1, 5),
    clubeId: null,
    clube: null,
    liga: null,
    donoId: null,
  }
}

function elencoFicticio(sorte, anoBase) {
  return ELENCO.map((posicao, i) => ({
    ...jogador(sorte, {
      id: 900001 + i, posicao, genero: 'M', overall: sorte.entre(62, 74), idade: sorte.entre(18, 34), anoBase,
    }),
    clubeId: CLUBE_ID,
    clube: 'CD Tenerife',
    liga: 'Spain Segunda División (2)',
    // Dois emprestados recebidos.
    donoId: i === 17 || i === 26 ? 700200 : null,
  }))
}

function mercadoFicticio(sorte, anoBase) {
  const posicoes = Object.keys(SEGUNDAS)
  return Array.from({ length: 408 }, (_, i) => {
    const liga = LIGAS[i % LIGAS.length]
    const clube = sorte.entre(0, liga.clubes.length - 1)
    const novo = {
      ...jogador(sorte, {
        id: 910001 + i,
        posicao: posicoes[Math.floor(i / LIGAS.length) % posicoes.length],
        genero: liga.genero,
        overall: sorte.entre(55, 84),
        idade: sorte.entre(16, 37),
        anoBase,
      }),
      clubeId: liga.primeiroClube + clube,
      clube: liga.clubes[clube],
      liga: liga.nome,
    }
    // Casos especiais em intervalos fixos, para todo teste poder contar com eles.
    if (i % 17 === 3) novo.nome = null
    if (i % 23 === 5) Object.assign(novo, { clubeId: null, clube: null, liga: null, salario: null, contratoAte: null })
    if (i % 29 === 7) novo.aposentado = true
    if (i % 37 === 13) novo.pe = null
    if (i % 31 === 11) Object.assign(novo, { clubeId: null, clube: 'Academia', liga: null })
    return novo
  })
}

const COMPETICOES = {
  liga: { competicao: 'C54', competicaoNome: 'Segunda Divisão' },
  copa: { competicao: 'C44', competicaoNome: 'Copa do Rei' },
  amistoso: { competicao: 'CRTR', competicaoNome: 'Torneio de pré-temporada' },
}
const ADVERSARIOS = CLUBES_DA_TABELA.map((clube, i) => ({ clubeId: i < 4 ? 700100 + i : 701000 + i, clube }))

/** Datas espalhadas entre 1º de julho e a data da carreira, no máximo uma por dia. */
function datasDosJogos(dataCarreira, quantas) {
  const [ano, mes] = dataCarreira.split('-').map(Number)
  const inicio = Date.UTC(mes >= 7 ? ano : ano - 1, 6, 1)
  const dias = Math.round((Date.parse(dataCarreira) - inicio) / DIA)
  const total = quantas ?? Math.min(42, Math.floor(dias / 7.5))
  if (total > dias) throw new Error(`Não cabem ${total} partidas até ${dataCarreira}.`)
  return Array.from({ length: total }, (_, i) => iso(inicio + Math.ceil(((i + 1) * dias) / total) * DIA))
}

/** As duas primeiras são amistosos e, depois, uma em cada quatro é de copa. */
function tipoDaPartida(i, total) {
  if (total >= 3 && i < 2) return 'amistoso'
  return i % 4 === 1 && i > 1 ? 'copa' : 'liga'
}

/** Quem entrou em campo: um goleiro, dez de linha e cinco trocas. */
function atuacoesDaPartida(sorte, elenco, golsPro, golsContra) {
  const sortear = (lista, quantos) =>
    lista
      .map((j) => ({ j, peso: sorte.entre(0, 999) }))
      .sort((a, b) => a.peso - b.peso)
      .slice(0, quantos)
      .map((item) => item.j)
  const goleiros = elenco.filter((j) => j.posicoes[0] === 'GK')
  const linha = elenco.filter((j) => j.posicoes[0] !== 'GK')
  const titulares = [...sortear(goleiros.slice(0, 2), 1), ...sortear(linha.slice(0, 16), 10)]
  const reservas = sortear(linha.filter((j) => !titulares.includes(j)), 5)
  const entradas = reservas.map(() => sorte.entre(55, 85))

  const atuacoes = [...titulares, ...reservas].map((j, i) => ({
    id: j.id,
    // Os cinco últimos titulares saem para os reservas entrarem.
    minutos: i >= titulares.length ? 90 - entradas[i - titulares.length] : i >= 6 ? entradas[i - 6] : 90,
    gols: 0,
    assistencias: 0,
    semSofrerGol: golsContra === 0,
    nota: sorte.chance(0.97) ? sorte.entre(52, 94) / 10 : null,
    notaExata: true,
    posicao: CODIGO_POSICAO[j.posicoes[0]],
  }))

  // Um gol em cada dez é contra: não entra na conta de ninguém.
  for (let gol = 0; gol < golsPro; gol++) {
    if (sorte.chance(0.1)) continue
    const autor = sorte.entre(1, atuacoes.length - 1)
    atuacoes[autor].gols++
    const garcom = sorte.entre(1, atuacoes.length - 1)
    if (garcom !== autor && sorte.chance(0.7)) atuacoes[garcom].assistencias++
  }
  return atuacoes
}

/** O save guarda a nota com decimal só das dez últimas; nas antigas sobra a arredondada. */
function arredondarNotasAntigas(partidas) {
  const vistas = new Map()
  for (const partida of [...partidas].reverse()) {
    for (const atuacao of partida.atuacoes) {
      const depois = vistas.get(atuacao.id) ?? 0
      vistas.set(atuacao.id, depois + 1)
      if (depois < 10 && atuacao.nota !== null) continue
      atuacao.notaExata = false
      if (atuacao.nota !== null) atuacao.nota = Math.round(atuacao.nota)
    }
  }
}

function placar(sorte) {
  return [sorte.um([0, 0, 1, 1, 1, 2, 2, 3, 4]), sorte.um([0, 0, 0, 1, 1, 2, 2, 3])]
}

function somarResultado(linha, pro, contra) {
  linha.jogos++
  linha.golsPro += pro
  linha.golsContra += contra
  linha[pro > contra ? 'vitorias' : pro < contra ? 'derrotas' : 'empates']++
  linha.pontos += pro > contra ? 3 : pro < contra ? 0 : 1
}

/** As partidas do Tenerife e a tabela da liga: a cada rodada, os outros vinte jogam entre si. */
function temporadaFicticia(sorte, elenco, datas) {
  const linhas = [{ clubeId: CLUBE_ID, clube: 'CD Tenerife' }, ...ADVERSARIOS].map((clube) => ({
    ...clube, jogos: 0, vitorias: 0, empates: 0, derrotas: 0, golsPro: 0, golsContra: 0, pontos: 0,
  }))
  let rodada = 0
  const partidas = datas.map((data, i) => {
    const tipo = tipoDaPartida(i, datas.length)
    if (tipo === 'liga') rodada++
    const indice = 1 + ((tipo === 'liga' ? rodada - 1 : i) % ADVERSARIOS.length)
    const adversario = linhas[indice]
    const [golsPro, golsContra] = placar(sorte)

    if (tipo === 'liga') {
      somarResultado(linhas[0], golsPro, golsContra)
      somarResultado(adversario, golsContra, golsPro)
      const outros = linhas.filter((_, n) => n !== 0 && n !== indice)
      for (let n = 0; n + 1 < outros.length; n += 2) {
        const [casa, fora] = placar(sorte)
        somarResultado(outros[n], casa, fora)
        somarResultado(outros[n + 1], fora, casa)
      }
    }

    const { competicao, competicaoNome } = COMPETICOES[tipo]
    return {
      chave: `${data}:${competicao}:${adversario.clubeId}`,
      data,
      competicao,
      competicaoNome,
      tipo,
      rodada: tipo === 'liga' ? rodada : null,
      mando: i % 2 === 0 ? 'casa' : 'fora',
      adversarioId: adversario.clubeId,
      adversario: adversario.clube,
      golsPro,
      golsContra,
      atuacoes: atuacoesDaPartida(sorte, elenco, golsPro, golsContra),
    }
  })
  // Como no leitor: se os gols das atuações não chegam ao placar (gol contra), pode faltar alguém.
  for (const partida of partidas) {
    partida.atuacoesCompletas = partida.atuacoes.reduce((soma, a) => soma + a.gols, 0) === partida.golsPro
  }
  arredondarNotasAntigas(partidas)

  const saldo = (linha) => linha.golsPro - linha.golsContra
  const classificacao = linhas
    .sort((a, b) => b.pontos - a.pontos || saldo(b) - saldo(a) || b.golsPro - a.golsPro)
    .map(({ clubeId, clube, ...resto }, i) => ({ clubeId, clube, posicao: i + 1, ...resto }))
  return { partidas, classificacao }
}

/** Cria os dados (DadosSave). `ajustar` recebe a carreira com os jogadores ainda como objetos. */
export function gerarCarreiraFicticia({ dataCarreira = '2026-10-15', partidas, incompleta = false, semente = 1, ajustar } = {}) {
  const sorte = sorteador(semente)
  const [ano, mes] = dataCarreira.split('-').map(Number)
  const anoBase = mes >= 7 ? ano : ano - 1
  const elenco = elencoFicticio(sorte, anoBase)
  const mercado = mercadoFicticio(sorte, anoBase)
  const temporada = temporadaFicticia(sorte, elenco, datasDosJogos(dataCarreira, partidas))
  const rascunho = {
    dataCarreira,
    clubeId: CLUBE_ID,
    jogadores: [...elenco, ...mercado],
    elencoIds: elenco.map((j) => j.id),
    inicioTemporada: elenco.map((j) => ({
      id: j.id,
      overall: j.overall - sorte.entre(0, 2),
      atributos: Object.fromEntries(
        Object.entries(j.atributos).map(([nome, valor]) => [nome, limitar(valor - sorte.entre(0, 2), 1, 99)]),
      ),
    })),
    ...temporada,
    incompletos: [],
    jogosNaoLidos: [],
    estatisticasLidas: true,
    avisos: [],
    numeros: elenco.map((j, i) => ({ id: j.id, numero: i + 1 })),
    verba: 2_350_000,
    verbaInicial: 2_500_000,
    verbaSalarial: 120_000,
  }
  if (incompleta) {
    const ultima = rascunho.partidas.at(-1)
    if (!ultima) throw new Error('Sem partidas, não há jogador incompleto.')
    rascunho.incompletos = [ultima.atuacoes.pop().id]
    rascunho.avisos = ['As partidas de 1 jogador não puderam ser lidas por completo.']
    ultima.atuacoesCompletas = false
    rascunho.jogosNaoLidos = [{ data: rascunho.dataCarreira, tipo: 'copa' }]
  }
  ajustar?.(rascunho)

  const { jogadores, ...resto } = rascunho
  return {
    ...resto,
    colunas: [...COLUNAS],
    linhas: jogadores.map((j) => COLUNAS.map((coluna) => j[coluna])),
  }
}

/** Monta o gzip de duas linhas. `cabecalho` substitui campos do cabeçalho padrão. */
export function montarArquivo(dados, cabecalho = {}) {
  const corpo = Buffer.from(JSON.stringify(dados))
  const primeira = JSON.stringify({
    formato: 'tenerife-save',
    versao: 2,
    edicao: 'FC27',
    geradoEm: '2026-12-25T12:00:00Z',
    sha256: createHash('sha256').update(corpo).digest('hex'),
    ...cabecalho,
  })
  return gzipSync(Buffer.concat([Buffer.from(`${primeira}\n`), corpo]))
}

export function gerarArquivoFicticio(opcoes) {
  return montarArquivo(gerarCarreiraFicticia(opcoes))
}

// `npm run ficticio [caminho]` grava o arquivo para experimentar no site.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dados = gerarCarreiraFicticia()
  const destino = resolve(process.argv[2] ?? `ficticio/tenerife-${dados.dataCarreira}.json.gz`)
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, montarArquivo(dados))
  console.log(`Arquivo fictício gravado em ${destino}`)
}
