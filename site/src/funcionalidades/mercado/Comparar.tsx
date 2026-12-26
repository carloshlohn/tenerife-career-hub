import type { Posicao } from '../../contrato/arquivoSave'
import { estaLivre, nomeDe, referenciaDe, umaCasa } from '../../dominio/busca'
import { encaixe, idade } from '../../dominio/encaixe'
import { POSICAO } from '../../dominio/formacoes'
import { NOMES_ATRIBUTOS } from '../../dominio/nomesAtributos'
import { funcaoDe } from '../../dominio/perfis'
import { precoEstimado } from '../../dominio/preco'
import type { Atributo } from '../../contrato/arquivoSave'
import { Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Valor } from '../../ui/Valor'
import type { DadosDoMercado } from './dadosMercado'
import type { Alvo } from './Melhores'
import { Controle, descreverClube, descreverCusto, descreverPotencial, descreverPreco, POSICOES_DE_BUSCA, SOBRE_O_PRECO } from './partes'

interface Propriedades {
  dados: DadosDoMercado
  ids: number[]
  posicao: Posicao | null
  aoMudarPosicao: (posicao: Posicao) => void
  contra: number | null
  aoTirar: (id: number) => void
  aoAbrir: (alvo: Alvo) => void
}

/** Até três jogadores lado a lado, na mesma escala; o traço em cada barra é o titular. */
export function Comparar({ dados, ids, posicao: escolhida, aoMudarPosicao, contra, aoTirar, aoAbrir }: Propriedades) {
  const { porId, elenco, titulares, vagas, ctx, moeda } = dados
  const jogadores = ids.flatMap((id) => porId.get(id) ?? [])
  const posicao = escolhida ?? jogadores[0]?.posicoes[0] ?? null
  if (jogadores.length === 0 || !posicao) {
    return (
      <Vazio acao={<BotaoLink href="#/mercado/busca">Buscar jogadores</BotaoLink>}>
        Nenhum jogador para comparar. Na busca, marque até três na coluna Comparar.
      </Vazio>
    )
  }
  const funcao = funcaoDe(posicao)
  const titular = elenco.find((j) => j.id === contra) ?? referenciaDe(posicao, elenco, titulares, vagas, ctx.pesos)?.jogador ?? null
  const pesos = (Object.entries(ctx.pesos[funcao]) as [Atributo, number][]).filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1])
  const linhas = [
    { chave: 'encaixe', nome: 'Encaixe', valores: jogadores.map((j) => encaixe(j, funcao, ctx.pesos).nota), doTitular: titular && encaixe(titular, funcao, ctx.pesos).nota, casas: true },
    ...pesos.map(([a, peso]) => ({
      chave: a as string, nome: NOMES_ATRIBUTOS[a].nome, peso, valores: jogadores.map((j) => j.atributos[a]), doTitular: titular && titular.atributos[a], casas: false,
    })),
  ]
  const mostrar = (valor: number, casas: boolean) => (casas ? umaCasa(valor) : valor)

  return (
    <>
      <div className="mercado-comparar-topo">
        <Controle rotulo="Comparar como">
          {(id) => (
            <select id={id} className="controle" value={posicao} onChange={(e) => aoMudarPosicao(e.target.value as Posicao)}>
              {[...new Set([...POSICOES_DE_BUSCA, posicao])].map((p) => <option key={p} value={p}>{POSICAO[p].nome}</option>)}
            </select>
          )}
        </Controle>
        {titular && (
          <p className="mercado-comparar-legenda"><span className="mercado-comparar-traco" aria-hidden="true" /> {nomeDe(titular)}, do elenco</p>
        )}
      </div>
      <div className="mercado-comparar-moldura">
        <table className="mercado-comparar" aria-label={`Comparação como ${POSICAO[posicao].nome.toLowerCase()}`}>
          <thead>
            <tr>
              <td />
              {jogadores.map((j) => (
                <th key={j.id} scope="col">
                  <button type="button" className="nome-abre" onClick={() => aoAbrir({ id: j.id, posicao, contra: titular?.id })}>{nomeDe(j)}</button>
                  <Botao tipo="discreto" onClick={() => aoTirar(j.id)} aria-label={`Tirar ${nomeDe(j)}`}>Tirar</Botao>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map(({ chave, nome, valores, doTitular, casas, ...resto }) => {
              const melhor = Math.max(...valores.map((v) => v ?? -1))
              return (
                <tr key={chave} className={casas ? 'mercado-comparar-encaixe' : undefined}>
                  <th scope="row">
                    {nome}
                    <small>
                      {'peso' in resto && `peso ${resto.peso}`}
                      {doTitular !== null && <>{'peso' in resto && ', '}titular {mostrar(doTitular, casas)}</>}
                    </small>
                  </th>
                  {valores.map((valor, i) => (
                    <td key={jogadores[i]!.id}>
                      <Valor>
                        {valor === null ? null : (
                          <>
                            <span className={valor === melhor && jogadores.length > 1 ? 'mercado-comparar-melhor' : undefined}>{mostrar(valor, casas)}</span>
                            <span className="mercado-barra" aria-hidden="true">
                              <span style={{ width: `${valor}%` }} />
                              {doTitular !== null && <i style={{ left: `${doTitular}%` }} />}
                            </span>
                          </>
                        )}
                      </Valor>
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
          <tbody className="mercado-comparar-fatos">
            {([
              ['Idade', (j) => idade(j, ctx.hoje)],
              ['Overall', (j) => j.overall],
              ['Potencial', (j) => descreverPotencial(j, ctx.hoje)],
              ['Preço', (j) => descreverPreco(j, precoEstimado(j, ctx.hoje), moeda)],
              ['Custo no primeiro ano', (j) => descreverCusto(j, precoEstimado(j, ctx.hoje), moeda)],
              ['Salário por semana', (j) => formatarDinheiro(j.salario, moeda)],
              ['Contrato até', (j) => (estaLivre(j) ? 'livre' : j.contratoAte)],
              ['Clube', descreverClube],
            ] as [string, (j: (typeof jogadores)[number]) => string | number | null][]).map(([nome, valor]) => (
              <tr key={nome}>
                <th scope="row">{nome}</th>
                {jogadores.map((j) => <td key={j.id}><Valor>{valor(j)}</Valor></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mercado-sobre-o-preco">{SOBRE_O_PRECO}</p>
    </>
  )
}
