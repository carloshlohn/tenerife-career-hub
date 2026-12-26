// O que uma importação vai mudar, para ler em segundos: quem chega, quem sai, o que muda, os jogos e os avisos.
import type { ReactNode } from 'react'
import { ATRIBUTOS, type AreaDoSave, type Posicao } from '../../contrato/arquivoSave'
import type { Moeda, Partida, Transferencia } from '../../dados/modelos'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { POSICAO } from '../../dominio/formacoes'
import {
  ligacoesValendo, nomeDoJogador, type Escolhas, type Ligacao, type MotivoMovimento, type Movimento, type Mudanca, type Previa as Dados,
} from '../../importadores/comparar'
import { formatarDinheiro } from '../../ui/dinheiro'
import { NAO_INFORMADO } from '../../ui/Valor'

const LINHAS_A_VISTA = 6

export const dataCurta = (data: string) => data.split('-').reverse().join('/')
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`

const MOTIVOS: Record<MotivoMovimento, string> = {
  voltaDeEmprestimo: 'Volta de empréstimo',
  fimDeEmprestimo: 'Fim de empréstimo',
  base: 'Movimento com a base do clube',
  foraDoJogo: 'Aposentado ou fora do jogo',
}

const NEGOCIOS = { compra: 'compra', venda: 'venda', emprestimo: 'empréstimo', livre: 'transferência livre' }

const CAMPOS: Record<string, string> = {
  nascimento: 'nascimento', genero: 'gênero', aposentado: 'aposentadoria',
  nacionalidadeId: 'nacionalidade', posicoes: 'posições', overall: 'overall', potencial: 'potencial',
  playstyles: 'PlayStyles', playstylesPlus: 'PlayStyles+', pe: 'pé', altura: 'altura', salario: 'salário',
  clausula: 'cláusula', contratoAte: 'contrato', clube: 'clube', liga: 'liga',
}
/** Os que mais importam vêm primeiro e mostram os valores; os demais só são citados. */
const COM_VALORES = ['overall', 'potencial', 'contratoAte', 'salario', 'clausula', 'posicoes', 'clube']
const DE_ATRIBUTO = new Set<string>(ATRIBUTOS)

function valorDe(campo: string, valor: unknown, moeda: Moeda): string {
  if (valor === null || valor === undefined) return NAO_INFORMADO
  if (campo === 'salario' || campo === 'clausula') return formatarDinheiro(valor as number, moeda)
  if (campo === 'posicoes') return (valor as Posicao[]).map((p) => POSICAO[p].sigla).join(', ')
  return String(valor)
}

function descrever(mudancas: Mudanca[], moeda: Moeda): string {
  const valores = COM_VALORES.flatMap((campo) => {
    const m = mudancas.find((x) => x.campo === campo)
    return m ? [`${CAMPOS[campo]} de ${valorDe(campo, m.antes, moeda)} para ${valorDe(campo, m.depois, moeda)}`] : []
  })
  const atributos = mudancas.filter((m) => DE_ATRIBUTO.has(m.campo)).length
  const outros = mudancas.flatMap((m) =>
    !COM_VALORES.includes(m.campo) && !DE_ATRIBUTO.has(m.campo) && CAMPOS[m.campo] ? [CAMPOS[m.campo]!] : [],
  )
  return [...valores, ...(atributos > 0 ? [plural(atributos, 'atributo', 'atributos')] : []), ...outros].join('; ')
}

function Lista({ itens }: { itens: ReactNode[] }) {
  const sobra = itens.slice(LINHAS_A_VISTA)
  return (
    <>
      <ul>{itens.slice(0, LINHAS_A_VISTA)}</ul>
      {sobra.length > 0 && (
        <details>
          <summary>Ver mais {sobra.length}</summary>
          <ul>{sobra}</ul>
        </details>
      )}
    </>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h3>{titulo}</h3>
      {children}
    </section>
  )
}

const placar = (p: Partida) =>
  p.golsPro === null || p.golsContra === null
    ? 'sem placar'
    : p.mando === 'casa'
      ? `Tenerife ${p.golsPro} x ${p.golsContra} ${p.adversario}`
      : `${p.adversario} ${p.golsContra} x ${p.golsPro} Tenerife`

const Jogo = ({ p, nota }: { p: Partida; nota?: string }) => (
  <li>
    {placar(p)}
    <small>
      {p.data && dataCurta(p.data)}, {p.competicao}
      {nota && `. ${nota}`}
    </small>
  </li>
)

interface PropriedadesProposta {
  proposta: Transferencia
  ligacao?: Ligacao
  moeda: Moeda
  marcada: boolean
  aoMarcar: (marcada: boolean) => void
}

function Proposta({ proposta: p, ligacao, moeda, marcada, aoMarcar }: PropriedadesProposta) {
  const negocio = `${NEGOCIOS[p.tipo]}${p.clube ? ` (${p.sentido === 'entrada' ? 'de' : 'para'} ${p.clube})` : ''}`
  const comValor = p.tipo === 'compra' || p.tipo === 'venda'
  return (
    <>
      <label>
        <input type="checkbox" checked={marcada} onChange={(e) => aoMarcar(e.target.checked)} />
        <span>
          {ligacao ? `Completar o seu registro de ${ligacao.nome}: ${negocio}` : `Registrar ${negocio}`}
        </span>
      </label>
      {comValor && (
        <small>
          {p.valor === null ? 'Valor não informado pelo save' : `${formatarDinheiro(p.valor, moeda)}, em ${dataCurta(p.data)}`}
        </small>
      )}
      {ligacao && !ligacao.certa && (
        <small>
          Pode ser outro jogador. É o mesmo negócio? Marque, e o dinheiro dele não conta duas vezes. Sem marcar, o seu
          registro fica como está, como outro negócio.
        </small>
      )}
    </>
  )
}

function avisosDe(previa: Dados, historico: boolean, nomeDe: (id: number) => string): string[] {
  const { arquivo, partidas, jogosFaltando, notasPodemFaltar, partidasAusentes, manuaisNoElenco } = previa
  const { descartados } = arquivo
  const incompletas = [...partidas.novas, ...partidas.unidas.map((u) => u.depois)].filter((p) => !p.atuacoesCompletas)
  const avisos: string[] = []
  if (!arquivo.dados.estatisticasLidas) {
    avisos.push('As estatísticas deste save não puderam ser lidas. O que você já tinha continua guardado.')
  }
  for (const temporada of previa.temporadasSemFim) {
    avisos.push(
      `O fim da temporada ${temporada} não foi importado, e os totais dela vão aparecer como parciais. ` +
        'Se tiver um save daquela época, importe-o depois.',
    )
  }
  if (jogosFaltando > 0) {
    avisos.push(
      `A tabela da liga conta ${plural(jogosFaltando, 'jogo', 'jogos')} que o site não tem. ` +
        'Os totais da temporada vão aparecer como parciais.',
    )
  } else if (notasPodemFaltar.length > 0) {
    avisos.push(`Totais parciais: ${notasPodemFaltar.map(nomeDe).join(', ')}.`)
  }
  if (incompletas.length > 0) {
    avisos.push(
      `Em ${plural(incompletas.length, 'jogo', 'jogos')}, falta a atuação de alguém ou houve gol contra: ` +
        'os gols do time não batem com os dos jogadores.',
    )
  }
  if (partidasAusentes > 0 && !historico) {
    const quais = plural(partidasAusentes, 'jogo guardado não está', 'jogos guardados não estão')
    avisos.push(`${quais} neste save. Nada foi apagado.`)
  }
  if (descartados > 0) {
    const quais = plural(descartados, 'jogador veio sem os dados mínimos e ficou', 'jogadores vieram sem os dados mínimos e ficaram')
    avisos.push(`${quais} de fora.`)
  }
  if (manuaisNoElenco > 0 && !historico) {
    const quais = plural(manuaisNoElenco, 'jogador cadastrado por você continua', 'jogadores cadastrados por você continuam')
    avisos.push(`${quais} no elenco. Confira se há nome repetido.`)
  }
  return [...avisos, ...arquivo.dados.avisos]
}

/** O que as áreas novas do save trazem. `quais` limita às que faltavam. */
function descreverAreas({ arquivo: { dados }, acrescenta, repetida, saveAntigo }: Dados): string[] {
  const quantos: Record<AreaDoSave, string | false> = {
    proximosJogos: !!dados.proximosJogos?.length && plural(dados.proximosJogos.length, 'próximo jogo', 'próximos jogos'),
    lesoes: !!dados.lesoes?.length && plural(dados.lesoes.length, 'lesão', 'lesões'),
    propostas: (() => {
      const n = dados.propostas?.filter((p) => p.tipo === 'venda' && p.estado === null).length ?? 0
      return n > 0 && plural(n, 'proposta recebida', 'propostas recebidas')
    })(),
    // As compras e vendas aparecem uma a uma, mais abaixo.
    negocios: false,
    contas: !!dados.contas && (dados.contas.totais === null || dados.contas.totais.length > 0) && 'as contas do clube',
  }
  const quais = repetida || saveAntigo ? acrescenta : (Object.keys(quantos) as AreaDoSave[])
  return quais.flatMap((a) => quantos[a] || [])
}

interface Propriedades {
  previa: Dados
  escolhas: Escolhas
  aoMudar: (escolhas: Escolhas) => void
  moeda: Moeda
  /** Nomes corrigidos, por chave de jogador. */
  corrigidos: ReadonlyMap<string, string>
}

export function Previa({ previa, escolhas, aoMudar, moeda, corrigidos }: Propriedades) {
  const { arquivo, partidas, propostas, primeira, saveAntigo } = previa
  const { dados } = arquivo
  const avulsos = previa.posteriores.lancamentos
  const historico = saveAntigo && !escolhas.arquivarPosteriores
  const refeitas = historico ? [] : partidas.refeitas
  // O mais recente primeiro.
  const novas = [...partidas.novas].reverse()
  const nomes = new Map(arquivo.jogadores.map((j) => [j.id, nomeDoJogador(j, corrigidos.get(`${j.id}:${j.nascimento}`))]))
  const nomeDe = (id: number) => nomes.get(id) ?? `Jogador ${id}`

  const porJogador = new Map<number, Mudanca[]>()
  for (const m of previa.mudancas) porJogador.set(m.id, [...(porJogador.get(m.id) ?? []), m])
  const mudam = [...porJogador]
    .map(([id, mudancas]) => ({ id, texto: descrever(mudancas, moeda) }))
    .filter((m) => m.texto !== '')

  const ligacoes = ligacoesValendo(
    [...previa.propostas, ...previa.propostasDaVolta], previa.ligacoes, new Set(escolhas.transferenciasAceitas),
  )
  const marcacao = (p: Transferencia) => (
    <Proposta
      proposta={p}
      moeda={moeda}
      ligacao={ligacoes[p.id]}
      marcada={escolhas.transferenciasAceitas.includes(p.id)}
      aoMarcar={(marcada) => {
        const outras = escolhas.transferenciasAceitas.filter((id) => id !== p.id)
        aoMudar({ ...escolhas, transferenciasAceitas: marcada ? [...outras, p.id] : outras })
      }}
    />
  )

  const movimento = ({ jogadorChave, jogador, motivo }: Movimento) => {
    const proposta = propostas.find((p) => p.jogadorChave === jogadorChave)
    return (
      <li key={jogadorChave}>
        {nomeDoJogador(jogador, corrigidos.get(jogadorChave))}
        <small>
          {jogador.posicoes[0] ? POSICAO[jogador.posicoes[0]].sigla : 'Sem posição'}, overall {jogador.overall}
          {motivo && `. ${MOTIVOS[motivo]}`}
        </small>
        {proposta && marcacao(proposta)}
      </li>
    )
  }

  // Na primeira, o elenco inteiro chega e não é listado.
  const movidos = new Set([...(primeira ? [] : previa.chegadas), ...previa.saidas].map((m) => m.jogadorChave))
  // Quem já estava fora ou continua no elenco, como um emprestado que foi vendido ou comprado.
  const semMovimento = [...propostas.filter((p) => !movidos.has(p.jogadorChave!)), ...previa.propostasDaVolta]
  const avisos = avisosDe(previa, historico, nomeDe)
  const contar = (n: number, um: string, varios: string) => (n > 0 ? [plural(n, um, varios)] : [])
  // O tamanho de tudo antes dos detalhes, para nenhum aviso ficar escondido no fim.
  const resumo = [
    ...(historico
      ? []
      : [
          ...(primeira ? [] : contar(previa.chegadas.length, 'chega', 'chegam')),
          ...contar(previa.saidas.length, 'sai', 'saem'),
          ...contar(mudam.length, 'muda', 'mudam'),
        ]),
    ...contar(novas.length, 'jogo novo', 'jogos novos'),
    ...contar(avisos.length, 'aviso', 'avisos'),
  ].join(', ')
  const areas = descreverAreas(previa)
  const { negociosCompletos } = previa
  const nada =
    !primeira &&
    !saveAntigo &&
    !previa.completaVerbas &&
    previa.nomes.total === 0 &&
    (!previa.repetida || areas.length === 0) &&
    [avisos, negociosCompletos, propostas, mudam, previa.chegadas, previa.saidas, novas, partidas.unidas, partidas.completadas, refeitas]
      .every((lista) => lista.length === 0)

  return (
    <div className="previa">
      <p>
        Carreira em {dataCurta(dados.dataCarreira)}, temporada {nomeDaTemporadaEm(dados.dataCarreira)}.
        {resumo && (
          <>
            <br />
            <strong>{resumo}.</strong>
          </>
        )}
      </p>

      {saveAntigo && (
        <fieldset className="previa-atencao">
          <legend>Este save é anterior à última importação. O que você quer fazer?</legend>
          <label>
            <input
              type="radio"
              name="save-antigo"
              checked={historico}
              onChange={() => aoMudar({ ...escolhas, arquivarPosteriores: false })}
            />
            <span>Só completar o histórico, sem mudar a situação atual</span>
          </label>
          <label>
            <input
              type="radio"
              name="save-antigo"
              checked={!historico}
              onChange={() => aoMudar({ ...escolhas, arquivarPosteriores: true })}
            />
            <span>Voltar a carreira para esta data</span>
          </label>
          {!historico && (
            <p>
              O que veio depois fica arquivado, incluindo {plural(previa.posteriores.partidas, 'jogo', 'jogos')}
              {avulsos > 0 ? ', ' : ' e '}
              {plural(previa.posteriores.transferencias, 'transferência', 'transferências')}
              {avulsos > 0 && ` e ${plural(avulsos, 'lançamento', 'lançamentos')}`}. Nada é apagado, e o site
              guarda antes uma cópia para você baixar. Jogos sem data continuam.
            </p>
          )}
        </fieldset>
      )}

      {previa.completaVerbas && <p>Vai completar as verbas deste save, que faltavam na importação anterior.</p>}
      {areas.length > 0 && (
        <p>{previa.repetida || saveAntigo ? 'Vai acrescentar a este save' : 'O save também traz'}: {areas.join(', ')}.</p>
      )}
      {!historico && previa.nomes.total > 0 && (
        <p>
          Vai atualizar {plural(previa.nomes.total, 'nome de jogador', 'nomes de jogadores')}
          {previa.nomes.elenco > 0 && `, ${previa.nomes.elenco} do seu elenco`}. Os que você corrigiu ficam como estão.
        </p>
      )}
      {nada && <p>Nada mudou desde a última importação.</p>}

      {primeira && (
        <Secao titulo="O que entra">
          <ul>
            <li>{plural(dados.elencoIds.length, 'jogador', 'jogadores')} no elenco</li>
            <li>{plural(arquivo.jogadores.length, 'jogador', 'jogadores')} na busca de contratações</li>
            <li>Verba de transferências: {formatarDinheiro(dados.verba, moeda)}</li>
            <li>Um 4-4-2 com titulares sugeridos, se você ainda não tem tática</li>
          </ul>
        </Secao>
      )}

      {negociosCompletos.length > 0 && (
        <Secao titulo={`Negócios completados (${negociosCompletos.length})`}>
          <Lista
            itens={negociosCompletos.map(({ antes, depois: t }) => (
              <li key={t.id}>
                {t.nome}
                <small>
                  {t.valor === null ? '' : `${formatarDinheiro(t.valor, moeda)}, `}em {dataCurta(t.data)}
                  {t.clube && `, ${t.sentido === 'saida' ? 'para' : 'de'} ${t.clube}`}
                  {antes.jogadorChave !== t.jogadorChave && `. É o seu registro de ${antes.nome}`}
                  {antes.naVerbaDoSave === false && t.naVerbaDoSave && '. A verba do save já conta este negócio'}
                </small>
              </li>
            ))}
          />
        </Secao>
      )}
      {!historico && (!primeira || propostas.length > 0) && (
        <>
          {!primeira && previa.chegadas.length > 0 && (
            <Secao titulo={`Chegam (${previa.chegadas.length})`}>
              <Lista itens={previa.chegadas.map(movimento)} />
            </Secao>
          )}
          {previa.saidas.length > 0 && (
            <Secao titulo={`Saem (${previa.saidas.length})`}>
              <Lista itens={previa.saidas.map(movimento)} />
            </Secao>
          )}
          {semMovimento.length > 0 && (
            <Secao titulo={saveAntigo ? 'Transferências até esta data' : 'Outras transferências'}>
              <Lista
                itens={semMovimento.map((p) => (
                  <li key={p.id}>
                    {p.nome}
                    {marcacao(p)}
                  </li>
                ))}
              />
            </Secao>
          )}
          {propostas.length + previa.propostasDaVolta.length > 0 && (
            <p className="importar-nota">
              Desmarque a transferência que não aconteceu assim.
            </p>
          )}
          {mudam.length > 0 && (
            <Secao titulo={`Mudam (${mudam.length})`}>
              <Lista
                itens={mudam.map(({ id, texto }) => (
                  <li key={id}>
                    {nomeDe(id)}
                    <small>{texto}</small>
                  </li>
                ))}
              />
            </Secao>
          )}
        </>
      )}

      {refeitas.length > 0 && (
        <Secao titulo={`Jogos refeitos (${refeitas.length})`}>
          <Lista
            itens={refeitas.map(({ antes, depois }) => (
              <Jogo key={antes.id} p={depois} nota={`Antes: ${placar(antes)}. Fica arquivado com suas anotações`} />
            ))}
          />
        </Secao>
      )}
      {partidas.unidas.length > 0 && (
        <Secao titulo={`Jogos seus que recebem os dados do save (${partidas.unidas.length})`}>
          <Lista
            itens={partidas.unidas.map(({ antes, depois }) => {
              const mudou =
                antes.golsPro !== null && (antes.golsPro !== depois.golsPro || antes.golsContra !== depois.golsContra)
              return (
                <Jogo key={depois.id} p={depois} nota={mudou ? `Você tinha registrado: ${placar(antes)}` : undefined} />
              )
            })}
          />
        </Secao>
      )}
      {novas.length > 0 && (
        <Secao titulo={`Jogos novos (${novas.length})`}>
          <Lista itens={novas.map((p) => <Jogo key={p.id} p={p} />)} />
        </Secao>
      )}
      {historico && novas.length + partidas.unidas.length === 0 && <p>Nenhum jogo novo neste save.</p>}

      {avisos.length > 0 && (
        <section className="previa-atencao">
          <h3>Avisos</h3>
          <ul>
            {avisos.map((aviso, i) => (
              <li key={i}>{aviso}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
