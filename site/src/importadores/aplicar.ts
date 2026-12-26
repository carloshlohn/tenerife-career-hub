// Grava uma importação confirmada. Tudo entra numa transação só: ou fica inteiro, ou nada muda.
import { AREAS_DO_SAVE } from '../contrato/arquivoSave'
import { exportar } from '../dados/backup'
import { copiarSePermitido, guardarCopiaDeAntes, type CopiaDeAntes, type CopiaNaPasta } from '../dados/copiaAutomatica'
import {
  chaveJogador,
  novoRegistro,
  type Foto,
  type Importacao,
  type Jogador,
  type Partida,
  type Registro,
  type Temporada,
  type Transferencia,
} from '../dados/modelos'
import { atualizarNomes, comNomesConhecidos, nomesAntigosDe } from '../dados/nomes'
import { salvarPartidas } from '../dados/partidas'
import { obterPesos } from '../dados/preferencias'
import { emTransacao, repos, type Repositorio } from '../dados/repositorios'
import { atualizarResumos, atualizarSequencias, reabrirTemporada } from '../dados/temporadas'
import { ligarTransferencia, mudarTransferencia, quemE, registrarTransferencia } from '../dados/transferencias'
import { inicioDaTemporada } from '../dominio/calendario'
import { preencherVagas } from '../dominio/escalacao'
import { FORMACOES } from '../dominio/formacoes'
import {
  chaveDe, comNome, comparar, importacaoDesteSave, ligacoesValendo, faltaOFim, porDataDaCarreira, veioDepoisDe, type ArquivoLido, type Escolhas, type EstadoCarreira, type Previa,
} from './comparar'
import { ErroImportacao } from './lerArquivo'

export interface Resultado {
  copiaNaPasta: CopiaNaPasta
  /** Houve arquivamento, com uma cópia de antes guardada. */
  arquivou: boolean
  /** Quantos alertas da filosofia as transferências registradas causaram. */
  alertas: number
}

/** A importação que vale: a de data de carreira mais nova. */
export async function ultimaImportacao(): Promise<Importacao | null> {
  return (await repos.importacoes.listar()).sort(porDataDaCarreira).at(-1) ?? null
}

/** `data` é a do save que vai ser comparado. */
async function lerEstado(data: string): Promise<EstadoCarreira> {
  const ultima = await ultimaImportacao()
  return {
    ultimaImportacao: ultima,
    importacoes: await repos.importacoes.listar(),
    // São muitas, e só a volta a um save antigo as usa.
    fotos: ultima && data < ultima.dataCarreira ? await repos.fotos.listar() : [],
    classificacoes: await repos.classificacoes.listar(),
    temporadas: await repos.temporadas.listar(),
    jogadores: await repos.jogadores.listar(),
    observados: await repos.observados.listar(),
    transferencias: await repos.transferencias.listar(),
    lancamentos: await repos.lancamentos.listar(),
    partidas: await repos.partidas.listar(),
    baseAnterior: (await repos.base.obter('base')) ?? null,
    sliderVersaoId: (await repos.sliders.listar()).find((s) => s.ativa)?.id ?? null,
  }
}

/** Compara o arquivo com o que está guardado agora, para mostrar ao usuário. */
export async function prepararPrevia(arquivo: ArquivoLido): Promise<Previa> {
  const estado = await emTransacao(() => lerEstado(arquivo.dados.dataCarreira))
  return comparar(estado, comNomesConhecidos(arquivo, estado.importacoes, estado.jogadores, estado.baseAnterior))
}

/** Grava só os registros que mudaram, para que repetir a importação não altere nada. */
async function gravarMudados<T extends Registro>(repo: Repositorio<T>, registros: T[], antes: Map<string, T>) {
  const mudados = registros.filter((r) => JSON.stringify(antes.get(r.id)) !== JSON.stringify(r))
  if (mudados.length > 0) await repo.salvar(mudados)
}

/** Tudo o que veio depois do save, por repositório. Jogo sem data só entra se a temporada dele também entrar. */
async function posterioresA({ dados, cabecalho }: ArquivoLido) {
  const data = dados.dataCarreira
  const importacoes = await repos.importacoes.listar()
  const temporadas = (await repos.temporadas.listar()).filter((t) => t.inicio > data)
  const idsTemporadas = new Set(temporadas.map((t) => t.id))
  const digitadoDepois = veioDepoisDe(importacoes, data, cabecalho.sha256)
  const depois = (r: { data: string | null; temporadaId: string }) =>
    r.data === null ? idsTemporadas.has(r.temporadaId) : r.data > data
  const partidas = (await repos.partidas.listar()).filter((p) => depois(p) || digitadoDepois(p))
  const transferencias = (await repos.transferencias.listar()).filter(digitadoDepois)
  const negocios = new Set(transferencias.map((t) => t.id))
  const ligado = (r: { transferenciaId: string | null }) => r.transferenciaId !== null && negocios.has(r.transferenciaId)
  const alertas = (await repos.alertas.listar()).filter((a) => depois(a) || ligado(a))
  // Os acontecimentos e os textos seguem o registro que contam.
  const refs = new Set([...partidas, ...transferencias, ...alertas].map((r) => r.id))
  const acontecimentos = (await repos.acontecimentos.listar()).filter((a) => depois(a) || refs.has(a.refId))
  const idsAcontecimentos = new Set(acontecimentos.map((a) => a.id))
  return {
    temporadas,
    partidas,
    transferencias,
    acontecimentos,
    textos: (await repos.textos.listar()).filter((t) => idsAcontecimentos.has(t.acontecimentoId)),
    lancamentos: (await repos.lancamentos.listar()).filter(
      (l) => depois(l) || ligado(l) || (l.transferenciaId === null && digitadoDepois(l)),
    ),
    alertas,
    metas: (await repos.metas.listar()).filter((m) => idsTemporadas.has(m.temporadaId)),
    fotos: (await repos.fotos.listar()).filter(depois),
    classificacoes: (await repos.classificacoes.listar()).filter(depois),
    importacoes: importacoes.filter((i) => i.dataCarreira > data),
  }
}

async function arquivar(grupos: Awaited<ReturnType<typeof posterioresA>>) {
  for (const [nome, registros] of Object.entries(grupos)) {
    const repo = repos[nome as keyof typeof grupos] as unknown as Repositorio<Registro>
    if (registros.length > 0) await repo.salvar(registros.map((r) => ({ ...r, arquivado: true })))
  }
}

/** Esconde as partidas trocadas por uma nova versão, com o acontecimento e os textos delas. */
async function arquivarPartidas(partidas: Partida[]) {
  if (partidas.length === 0) return
  const ids = new Set(partidas.map((p) => p.id))
  const acontecimentos = (await repos.acontecimentos.listar()).filter((a) => ids.has(a.refId))
  const idsAcontecimentos = new Set(acontecimentos.map((a) => a.id))
  const textos = (await repos.textos.listar()).filter((t) => idsAcontecimentos.has(t.acontecimentoId))
  await repos.partidas.salvar(partidas.map((p) => ({ ...p, arquivado: true })))
  await repos.acontecimentos.salvar(acontecimentos.map((a) => ({ ...a, arquivado: true })))
  await repos.textos.salvar(textos.map((t) => ({ ...t, arquivado: true })))
}

/** Cria as temporadas que faltam para as datas. Se a carreira voltou para antes do fim de uma, ela reabre. */
async function garantirTemporadas(datas: string[], voltouPara: string | null) {
  const temporadas = await repos.temporadas.listar()
  for (const inicio of new Set(datas.map(inicioDaTemporada))) {
    const existente = temporadas.find((t) => inicioDaTemporada(t.inicio) === inicio)
    if (!existente) {
      const nova: Temporada = {
        ...novoRegistro('jogo', 'importada'),
        inicio,
        fim: null,
        encerrada: false,
        resumo: null,
        posicaoDigitada: null,
        verbaTransferencias: null,
      }
      await repos.temporadas.salvar(nova)
    } else if (voltouPara !== null && inicioDaTemporada(voltouPara) === inicio && existente.encerrada) {
      await reabrirTemporada(existente.id)
    }
  }
}

/** Fotos do elenco e dos observados na data do save e, sem outra na temporada, a do começo dela. */
async function gravarFotos(estado: EstadoCarreira, { dados, jogadores }: ArquivoLido, temporadaId: string) {
  const data = dados.dataCarreira
  const inicio = inicioDaTemporada(data)
  const elenco = new Set(dados.elencoIds)
  const observados = new Set(estado.observados.map((o) => o.jogadorChave))
  const guardados = new Map(estado.jogadores.map((j) => [j.id, j]))
  const doInicio = new Map(dados.inicioTemporada.map((j) => [j.id, j]))
  const porJogador = new Map<string, Foto[]>()
  for (const f of await repos.fotos.listar()) {
    if (f.temporadaId === temporadaId) porJogador.set(f.jogadorChave, [...(porJogador.get(f.jogadorChave) ?? []), f])
  }

  const antes = new Map([...porJogador.values()].flat().map((f) => [f.id, f]))
  const fotos: Foto[] = []
  for (const j of jogadores) {
    const jogadorChave = chaveDe(j)
    if (!elenco.has(j.id) && !observados.has(jogadorChave)) continue
    const daTemporada = porJogador.get(jogadorChave) ?? []
    const jogador = comNome(j, guardados.get(jogadorChave)?.jogador)
    const comum = { jogadorId: j.id, jogadorChave, temporadaId }
    const mesmaData = daTemporada.find((f) => f.data === data)
    fotos.push({ ...(mesmaData ?? novoRegistro('jogo', 'importada')), ...comum, data, jogador })
    const comeco = doInicio.get(j.id)
    if (comeco && daTemporada.length === 0 && data !== inicio) {
      fotos.push({
        ...novoRegistro('jogo', 'importada', 'início da temporada'),
        ...comum,
        data: inicio,
        jogador: { ...jogador, overall: comeco.overall, atributos: comeco.atributos },
      })
    }
  }
  await gravarMudados(repos.fotos, fotos, antes)
}

/** Atualiza quem está no elenco, é observado, já foi guardado ou jogou pelo clube. */
async function gravarJogadores(
  estado: EstadoCarreira, { dados, jogadores }: ArquivoLido, historico: boolean, nomesAntigos: Record<string, string[]>,
) {
  const elenco = new Set(dados.elencoIds)
  const observados = new Set(estado.observados.map((o) => o.jogadorChave))
  const jogaram = new Set(dados.partidas.flatMap((p) => p.atuacoes.map((a) => a.id)))
  // Inclui os arquivados: a chave é fixa, e gravar por cima perderia o nome corrigido.
  const guardados = new Map((await repos.jogadores.listar({ arquivados: true })).map((j) => [j.id, j]))
  const noSave = new Set(jogadores.map((j) => j.id))
  const numeros = new Map(dados.numeros.map((n) => [n.id, n.numero]))

  const gravar: Jogador[] = []
  const vistos = new Set<string>()
  for (const j of jogadores) {
    const id = chaveDe(j)
    const antes = guardados.get(id)
    if (!antes && !elenco.has(j.id) && !observados.has(id) && !jogaram.has(j.id)) continue
    if (historico && antes) continue
    vistos.add(id)
    const noElenco = !historico && elenco.has(j.id)
    gravar.push({
      ...(antes ?? {
        ...novoRegistro('jogo', 'importada'), id, nomeCorrigido: null, ...(nomesAntigos[id] && { apelidos: nomesAntigos[id] }),
      }),
      jogadorId: j.id,
      jogador: comNome(j, antes?.jogador),
      noElenco,
      // Sem estatísticas, a falta do número não diz nada: vale o que já se sabia.
      numero: (noElenco ? numeros.get(j.id) : undefined) ??
        (noElenco && dados.estatisticasLidas ? null : (antes?.numero ?? null)),
      arquivado: noElenco ? false : (antes?.arquivado ?? false),
    })
  }
  if (!historico) {
    for (const antes of guardados.values()) {
      if (vistos.has(antes.id) || antes.jogadorId < 0) continue
      // Linha descartada na leitura: se o save o põe no elenco, ele continua nele.
      const continua = elenco.has(antes.jogadorId) && !noSave.has(antes.jogadorId)
      gravar.push({ ...antes, noElenco: antes.noElenco && continua })
    }
  }
  semCamisaRepetida(gravar, numeros)
  await gravarMudados(repos.jogadores, gravar, guardados)
}

/** Sem estatísticas, sobra o número antigo de quem o save não diz: se outro do elenco já o usa, ele sai. */
function semCamisaRepetida(gravar: Jogador[], doSave: Map<number, number>) {
  const elenco = gravar.filter((j) => j.noElenco)
  const usados = new Set(elenco.flatMap((j) => doSave.get(j.jogadorId) ?? []))
  for (const j of elenco) {
    if (j.numero === null || doSave.has(j.jogadorId)) continue
    if (usados.has(j.numero)) j.numero = null
    else usados.add(j.numero)
  }
}

async function gravarClassificacao({ dados }: ArquivoLido, temporadaId: string, historico: boolean) {
  if (dados.classificacao.length === 0) return
  const daTemporada = (await repos.classificacoes.listar()).filter((c) => c.temporadaId === temporadaId)
  // As telas usam a última gravada: uma tabela antiga não pode passar à frente.
  if (historico && daTemporada.some((c) => c.data > dados.dataCarreira)) return
  const antes = daTemporada.find((c) => c.data === dados.dataCarreira)
  if (antes && JSON.stringify(antes.linhas) === JSON.stringify(dados.classificacao)) return
  await repos.classificacoes.salvar({
    ...(antes ?? novoRegistro('jogo', 'importada')),
    data: dados.dataCarreira,
    temporadaId,
    linhas: dados.classificacao,
  })
}

/** O que o save traz de cada área nova. Área que ele não tem, ou não leu, fica de fora e não apaga a guardada. */
const areasDe = ({ dados }: ArquivoLido): Partial<Importacao> =>
  Object.fromEntries(AREAS_DO_SAVE.flatMap((a) => (dados[a] == null ? [] : [[a, dados[a]]])))

/** Põe nos registros o valor, a data e o clube que o save informa. */
async function completarNegocios(completos: Previa['negociosCompletos']) {
  const temporadas = await repos.temporadas.listar()
  for (const { antes, depois } of completos) {
    // Digitado só pelo nome: passa a saber quem é o jogador.
    if (antes.jogadorChave !== depois.jogadorChave) {
      await ligarTransferencia(antes.id, depois, { provado: depois.naVerbaDoSave })
      continue
    }
    const daData = temporadas.find((t) => inicioDaTemporada(t.inicio) === inicioDaTemporada(depois.data))
    await mudarTransferencia({ ...depois, temporadaId: daData?.id ?? depois.temporadaId }, 'importada')
  }
}

/**
 * O mesmo save de novo: grava o que a versão anterior do site não guardava, sem trocar o que já está lá. O registro
 * continua com a data em que foi criado: o que o usuário digitou depois dele continua depois.
 */
async function completarImportacao(antes: Importacao, arquivo: ArquivoLido) {
  const { dados, cabecalho } = arquivo
  const { verba, verbaInicial, verbaSalarial } = dados
  const depois = {
    ...antes,
    geradoEm: cabecalho.geradoEm,
    sha256: cabecalho.sha256,
    verba: antes.verba ?? verba,
    verbaInicial: antes.verbaInicial ?? verbaInicial,
    verbaSalarial: antes.verbaSalarial ?? verbaSalarial,
    ...areasDe(arquivo),
  }
  await gravarMudados(repos.importacoes, [depois], new Map([[antes.id, antes]]))
}

/** Sem nenhuma tática, a primeira é um 4-4-2 com quem tem o maior encaixe em cada posição. */
async function criarPrimeiraTatica({ dados, jogadores }: ArquivoLido) {
  if ((await repos.taticas.listar({ arquivados: true })).length > 0) return
  const elenco = new Set(dados.elencoIds)
  // O lesionado entra: as telas já põem o substituto enquanto ele está fora, e ele volta ao time sozinho.
  const candidatos = jogadores.filter((j) => elenco.has(j.id))
  await repos.taticas.salvar({
    ...novoRegistro('jogo', 'gerada'),
    id: 'tatica:4-4-2',
    nome: '4-4-2',
    formacao: '4-4-2',
    titulares: preencherVagas(FORMACOES['4-4-2'], {}, candidatos, await obterPesos()),
    ativa: true,
  })
}

/**
 * Troca a chave provisória (`id:manual`) de quem não estava num save anterior pela completa, agora que este o traz.
 */
async function completarChaves({ jogadores }: ArquivoLido) {
  const completas = new Map(jogadores.map((j) => [chaveJogador(j.id, null), chaveDe(j)]))
  function trocar<T extends string | null | undefined>(chave: T): T {
    return ((chave && completas.get(chave)) ?? chave) as T
  }
  const comChave = <T extends { jogadorChave?: string }>(r: T): T =>
    r.jogadorChave && completas.has(r.jogadorChave) ? { ...r, jogadorChave: trocar(r.jogadorChave) } : r

  const partidas = await repos.partidas.listar({ arquivados: true })
  await gravarMudados(
    repos.partidas,
    partidas.map((p) => ({
      ...p,
      atuacoes: p.atuacoes.map(comChave),
      lesoes: p.lesoes.map(comChave),
      cartoes: p.cartoes.map(comChave),
      gols: p.gols.map((g) =>
        g.assistenciaChave ? { ...comChave(g), assistenciaChave: trocar(g.assistenciaChave) } : comChave(g),
      ),
      escalacao: p.escalacao?.jogadorChaves
        ? {
            ...p.escalacao,
            jogadorChaves: Object.fromEntries(
              Object.entries(p.escalacao.jogadorChaves).map(([lugar, chave]) => [lugar, trocar(chave)]),
            ),
          }
        : p.escalacao,
    })),
    new Map(partidas.map((p) => [p.id, p])),
  )
  const transferencias = await repos.transferencias.listar({ arquivados: true })
  await gravarMudados(repos.transferencias, transferencias.map(comChave), new Map(transferencias.map((t) => [t.id, t])))
  const observados = await repos.observados.listar({ arquivados: true })
  await gravarMudados(repos.observados, observados.map(comChave), new Map(observados.map((o) => [o.id, o])))
}

/** Marca as temporadas passadas que ficaram sem um save do fim e desmarca as que o receberam ou voltaram a valer. */
async function marcarTemporadasSemFim() {
  const ultima = await ultimaImportacao()
  if (!ultima) return
  const dados = { importacoes: await repos.importacoes.listar(), classificacoes: await repos.classificacoes.listar() }
  const atual = inicioDaTemporada(ultima.dataCarreira)
  for (const t of await repos.temporadas.listar()) {
    const falta = inicioDaTemporada(t.inicio) < atual && faltaOFim(t, dados)
    if (falta !== (t.fimNaoImportado ?? false)) await repos.temporadas.salvar({ ...t, fimNaoImportado: falta })
  }
}

type DaVolta = Pick<Previa, 'propostasDaVolta' | 'ligacoes'>

/** `daVolta` são as propostas calculadas antes de arquivar; sem elas, valem as da comparação normal. */
async function gravar(
  previa: Previa, escolhas: Escolhas, historico: boolean, daVolta: DaVolta | null,
): Promise<number> {
  const { arquivo } = previa
  const { cabecalho, dados, descartados } = arquivo
  const data = dados.dataCarreira
  const doNegocio = [...previa.propostas, ...previa.propostasDaVolta, ...previa.negociosCompletos.map((n) => n.depois)]
  await garantirTemporadas(
    [data, ...[...dados.partidas, ...doNegocio].map((r) => r.data)],
    previa.saveAntigo && escolhas.arquivarPosteriores ? data : null,
  )
  // Refaz a comparação aqui dentro: os dados podem ter mudado desde a prévia.
  await completarChaves(arquivo)
  if (!historico) await atualizarNomes(arquivo.jogadores)
  const estado = await lerEstado(data)
  const atual = comparar(estado, arquivo)
  const temporada = estado.temporadas.find((t) => inicioDaTemporada(t.inicio) === inicioDaTemporada(data))!

  const { novas, unidas, completadas, refeitas } = atual.partidas
  // Ao só completar o histórico, o que se jogou depois vale mais que o save antigo.
  const trocadas = historico ? [] : refeitas
  await arquivarPartidas(trocadas.map((r) => r.antes))
  await salvarPartidas([...novas, ...completadas, ...[...unidas, ...trocadas].map((r) => r.depois)])
  await atualizarSequencias()

  await gravarFotos(estado, arquivo, temporada.id)
  await gravarClassificacao(arquivo, temporada.id, historico)
  await completarNegocios(atual.negociosCompletos)
  const guardada = importacaoDesteSave(estado, arquivo, atual.repetida)
  if (guardada) await completarImportacao(guardada, arquivo)
  const nomesAntigos = nomesAntigosDe(estado.baseAnterior, arquivo.jogadores)
  await gravarJogadores(estado, arquivo, historico, nomesAntigos)
  if (historico) {
    await marcarTemporadasSemFim()
    await atualizarResumos()
    return 0
  }

  if (dados.verba !== null && dados.verba !== temporada.verbaTransferencias) {
    await repos.temporadas.salvar({ ...temporada, verbaTransferencias: dados.verba })
  }
  const aceitas = new Set(escolhas.transferenciasAceitas)
  const registrar = (daVolta?.propostasDaVolta ?? atual.propostas).filter((p) => aceitas.has(p.id))
  const ligacoes = ligacoesValendo(registrar, daVolta?.ligacoes ?? atual.ligacoes, aceitas)
  const temporadaDe = (dia: string) =>
    (estado.temporadas.find((t) => inicioDaTemporada(t.inicio) === inicioDaTemporada(dia)) ?? temporada).id
  const provado = (p: Transferencia) =>
    (dados.negocios ?? []).some((n) => n.id === p.jogadorId && (n.tipo === 'venda') === (p.sentido === 'saida') && n.valor !== null)
  let alertas = 0
  for (const [i, proposta] of registrar.entries()) {
    // O save já traz todos os que chegam: cada um é conferido sem os que vêm depois dele na lista.
    const aindaNaoChegaram = new Set(registrar.slice(i + 1).filter((p) => p.sentido === 'entrada').map(quemE))
    const ligada = ligacoes[proposta.id]
    alertas += ligada
      ? await ligarTransferencia(ligada.id, proposta, { aindaNaoChegaram, provado: provado(proposta) })
      : (await registrarTransferencia(
          { ...proposta, id: crypto.randomUUID(), temporadaId: temporadaDe(proposta.data) }, { aindaNaoChegaram },
        )).length
  }
  await criarPrimeiraTatica(arquivo)

  if (!atual.repetida) {
    await repos.importacoes.salvar({
      ...novoRegistro('jogo', 'importada'),
      dataCarreira: data,
      geradoEm: cabecalho.geradoEm,
      sha256: cabecalho.sha256,
      temporadaId: temporada.id,
      descartados,
      incompletos: dados.incompletos,
      jogosNaoLidos: dados.jogosNaoLidos,
      estatisticasLidas: dados.estatisticasLidas,
      cedidos: arquivo.jogadores.filter((j) => j.donoId === dados.clubeId).map(chaveDe),
      avisos: dados.avisos,
      verba: dados.verba,
      verbaInicial: dados.verbaInicial,
      verbaSalarial: dados.verbaSalarial,
      ...areasDe(arquivo),
    })
  }
  // Mesmo com a importação registrada, a base falta depois de restaurar um backup e fica velha ao voltar a carreira.
  // O mesmo save também pode vir com outros nomes.
  const outroArquivo = estado.ultimaImportacao?.sha256 !== cabecalho.sha256
  if (outroArquivo || estado.baseAnterior?.dataCarreira !== data) {
    await repos.base.salvar({
      ...novoRegistro('jogo', 'importada'), id: 'base', dataCarreira: data, jogadores: arquivo.jogadores,
      nomesAntigos,
    })
  }
  await marcarTemporadasSemFim()
  await atualizarResumos()
  return alertas
}

/**
 * Grava a importação que o usuário confirmou. Com save antigo, ou arquiva o que veio depois (guardando antes
 * uma cópia de tudo) e passa a valer, ou só completa o histórico, sem mexer na situação atual.
 */
export async function aplicar(previa: Previa, escolhas: Escolhas): Promise<Resultado> {
  const data = previa.arquivo.dados.dataCarreira
  const volta = previa.saveAntigo && escolhas.arquivarPosteriores
  let copia: CopiaDeAntes | null = null
  if (volta) {
    const posteriores = await emTransacao(() => posterioresA(previa.arquivo))
    if (Object.values(posteriores).some((lista) => lista.length > 0)) {
      copia = { em: new Date().toISOString(), texto: await (await exportar()).text() }
    }
  }

  const alertas = await emTransacao(async () => {
    const ultima = await ultimaImportacao()
    if ((ultima?.id ?? null) !== previa.baseadaEm && ultima?.sha256 !== previa.arquivo.cabecalho.sha256) {
      throw new ErroImportacao('mudou')
    }
    let daVolta: DaVolta | null = volta ? { propostasDaVolta: [], ligacoes: {} } : null
    if (copia) {
      daVolta = comparar(await lerEstado(data), previa.arquivo)
      await guardarCopiaDeAntes(copia)
      await arquivar(await posterioresA(previa.arquivo))
    }
    return gravar(previa, escolhas, previa.saveAntigo && !volta, daVolta)
  })
  return { copiaNaPasta: await copiarSePermitido(), arquivou: copia !== null, alertas }
}
