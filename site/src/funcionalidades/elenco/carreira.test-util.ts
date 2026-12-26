// Carreira inventada, gravada direto por `repos`, para os testes e para olhar as telas de Elenco.
import { gerarCarreiraFicticia } from '../../../scripts/gerar-ficticio.mjs'
import type { JogadorSave } from '../../contrato/arquivoSave'
import {
  chaveJogador, novoRegistro, type Foto, type Importacao, type Jogador, type Partida, type Temporada,
} from '../../dados/modelos'
import { repos } from '../../dados/repositorios'

export const TEMPORADA = '2026'
export const CHAVE = (j: JogadorSave) => chaveJogador(j.id, j.nascimento)

export function partida(dados: Partial<Partida> = {}): Partida {
  return {
    ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false, temporadaId: TEMPORADA,
    adversario: 'CD Marejada', mando: 'casa', competicao: 'Segunda Divisão', tipo: 'liga', data: '2026-09-01', rodada: null,
    golsPro: 1, golsContra: 0, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false,
    ...dados,
  }
}

/** Grava a carreira com `saves` fotos de cada jogador, a última na data da carreira. */
export async function gravarCarreira({ saves = 5, incompleta = false } = {}) {
  const datas = ['2026-07-01', '2026-08-02', '2026-09-05', '2026-09-28', '2026-10-15'].slice(-saves)
  const dados = gerarCarreiraFicticia({ incompleta })
  const todos = dados.linhas.map((l) => Object.fromEntries(dados.colunas.map((c, i) => [c, l[i]])) as unknown as JogadorSave)
  const elenco = todos.filter((j) => dados.elencoIds.includes(j.id))
  const chaves = new Map(elenco.map((j) => [j.id, CHAVE(j)]))
  const comum = () => novoRegistro('jogo', 'importada')

  await repos.temporadas.salvar({
    ...comum(), id: TEMPORADA, inicio: '2026-07-01', fim: null, encerrada: false, resumo: null, posicaoDigitada: null,
    verbaTransferencias: null,
  } satisfies Temporada)
  await repos.importacoes.salvar({
    ...comum(), dataCarreira: dados.dataCarreira, geradoEm: '', sha256: '', temporadaId: TEMPORADA, descartados: 0,
    incompletos: dados.incompletos, jogosNaoLidos: dados.jogosNaoLidos, estatisticasLidas: dados.estatisticasLidas, cedidos: [], avisos: dados.avisos,
  } satisfies Importacao)
  await repos.jogadores.salvar(elenco.map((jogador): Jogador => ({
    ...comum(), id: CHAVE(jogador), jogadorId: jogador.id, jogador, noElenco: true, numero: null, nomeCorrigido: null,
  })))
  // Cada foto antiga tira um pouco do valor de hoje, sempre do mesmo jeito.
  await repos.fotos.salvar(elenco.flatMap((jogador, n) => datas.map((data, i): Foto => {
    const falta = Math.round(((datas.length - 1 - i) * ((n % 5) - 1)) / 2)
    const atributos = Object.fromEntries(
      Object.entries(jogador.atributos).map(([a, v], k) => [a, v === null ? null : Math.max(1, Math.min(99, v - Math.round((falta * (k % 3)) / 1.5)))]),
    ) as JogadorSave['atributos']
    return {
      ...comum(), id: `${CHAVE(jogador)}:${data}`, jogadorId: jogador.id, jogadorChave: CHAVE(jogador), data,
      temporadaId: TEMPORADA, jogador: { ...jogador, overall: jogador.overall - falta, atributos },
    }
  })))
  await repos.partidas.salvar(dados.partidas.map((p) => partida({
    ...comum(), chaveSave: p.chave, data: p.data, competicao: p.competicaoNome ?? p.competicao, tipo: p.tipo,
    mando: p.mando, adversario: p.adversario ?? '', golsPro: p.golsPro, golsContra: p.golsContra,
    atuacoesCompletas: p.atuacoesCompletas,
    atuacoes: p.atuacoes.map(({ id, ...a }) => ({ ...a, jogadorId: id, jogadorChave: chaves.get(id)! })),
  })))
  return elenco
}
