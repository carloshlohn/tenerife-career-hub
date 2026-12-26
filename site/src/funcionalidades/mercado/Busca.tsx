import { useDeferredValue, useMemo } from 'react'
import type { Posicao } from '../../contrato/arquivoSave'
import type { DadosJogador, Moeda } from '../../dados/modelos'
import {
  buscar, comSinal, estaLivre, FILTRO_VAZIO, nomeDe, referenciaDe, umaCasa, type Alcance, type Filtro, type Resultado,
} from '../../dominio/busca'
import { explicar, rotuloPotencial } from '../../dominio/encaixe'
import { POSICAO } from '../../dominio/formacoes'
import { funcaoDe } from '../../dominio/perfis'
import { Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Tabela, type Coluna, type Ordem } from '../../ui/Tabela'
import type { DadosDoMercado } from './dadosMercado'
import type { Alvo } from './Melhores'
import { PAISES } from './paises'
import { CampoNumero, clubeDe, Controle, descreverClube, descreverCusto, descreverEscondidos, descreverPreco, faixaDe, inteiro, POSICOES_DE_BUSCA, siglas } from './partes'

export const MAXIMO_COMPARADOS = 3
export type FiltroDaTela = Omit<Filtro, 'alcance'>

interface Propriedades {
  dados: DadosDoMercado
  filtro: FiltroDaTela
  aoFiltrar: (filtro: FiltroDaTela) => void
  /** `id` do titular com quem comparar, quando veio de uma necessidade. */
  contra: number | null
  alcance: Alcance | null
  comparados: number[]
  aoMarcar: (id: number) => void
  aoLimparComparados: () => void
  aoAbrir: (alvo: Alvo) => void
}

const ORDEM: Ordem = { chave: 'encaixe', sentido: 'decrescente' }

// As funções `valor` ficam fora do componente: a tabela só reordena quando elas mudam.
const VALORES = {
  nome: (r: Resultado) => nomeDe(r.jogador),
  encaixe: (r: Resultado) => r.nota,
  diferenca: (r: Resultado) => r.diferenca,
  resumo: () => '',
  posicao: (r: Resultado) => siglas(r.jogador) || null,
  idade: (r: Resultado) => r.idade,
  overall: (r: Resultado) => r.jogador.overall,
  potencial: (r: Resultado) => r.jogador.potencial,
  preco: (r: Resultado) => r.preco?.valor ?? null,
  salario: (r: Resultado) => r.jogador.salario,
  contrato: (r: Resultado) => (estaLivre(r.jogador) ? 0 : r.jogador.contratoAte),
  clube: (r: Resultado) => clubeDe(r.jogador),
  comparar: () => '',
}

/** As duas maiores vantagens e a maior perda, curtas. O que cada uma muda no jogo está na ficha. */
function resumir({ jogador, posicao }: Resultado, referencia: DadosJogador, dados: DadosDoMercado): string {
  const { vantagens, perda } = explicar(jogador, referencia, funcaoDe(posicao!), dados.ctx.pesos)
  return [...vantagens, ...(perda ? [perda] : [])].map((d) => `${comSinal(d.diferenca)} ${d.nome}`).join(', ') || 'sem diferença'
}

function colunasDe(
  dados: DadosDoMercado, moeda: Moeda, referencia: DadosJogador | null, comparados: number[], aoMarcar: (id: number) => void,
): Coluna<Resultado>[] {
  const cheio = comparados.length >= MAXIMO_COMPARADOS
  const contraTitular: Coluna<Resultado>[] = referencia
    ? [
        { chave: 'diferenca', titulo: 'Diferença', valor: VALORES.diferenca, celula: (r) => comSinal(umaCasa(r.diferenca!)), numerica: true, largura: 88 },
        { chave: 'resumo', titulo: 'O que muda', valor: VALORES.resumo, celula: (r) => <span title={resumir(r, referencia, dados)}>{resumir(r, referencia, dados)}</span>, largura: 330 },
      ]
    : []
  return [
    { chave: 'nome', titulo: 'Jogador', valor: VALORES.nome, largura: 164 },
    { chave: 'encaixe', titulo: 'Encaixe', valor: VALORES.encaixe, celula: (r) => umaCasa(r.nota!), numerica: true, destaque: true, largura: 88 },
    {
      chave: 'comparar', titulo: 'Comparar', valor: VALORES.comparar, largura: 88,
      celula: ({ jogador: j }) => (
        <label className="mercado-marcar">
          <input
            type="checkbox"
            checked={comparados.includes(j.id)}
            disabled={cheio && !comparados.includes(j.id)}
            onChange={() => aoMarcar(j.id)}
          />
          <span className="so-leitor">Comparar {nomeDe(j)}</span>
        </label>
      ),
    },
    ...contraTitular,
    { chave: 'posicao', titulo: 'Posições', valor: VALORES.posicao, largura: 124 },
    { chave: 'idade', titulo: 'Idade', valor: VALORES.idade, numerica: true, largura: 66 },
    { chave: 'overall', titulo: 'Overall', valor: VALORES.overall, numerica: true, largura: 76 },
    {
      chave: 'potencial', titulo: 'Potencial', valor: VALORES.potencial, numerica: true, largura: 92,
      celula: ({ jogador: j }) =>
        rotuloPotencial(j, dados.ctx.hoje) === 'margem' && j.potencial! > j.overall
          ? <strong className="mercado-margem">{j.potencial}</strong>
          : <>pico {j.potencial}</>,
    },
    {
      chave: 'preco', titulo: 'Preço', valor: VALORES.preco, numerica: true, largura: 140,
      celula: (r) => <span title={`${descreverPreco(r.jogador, r.preco, moeda)}. Custo no primeiro ano: ${descreverCusto(r.jogador, r.preco, moeda)}`}>{faixaDe(r.preco!, moeda)}</span>,
    },
    {
      chave: 'salario', titulo: 'Salário', valor: VALORES.salario, numerica: true, largura: 124,
      celula: (r) =>
        r.salarioAcima
          ? <span className="mercado-acima">acima {formatarDinheiro(r.jogador.salario, moeda)}</span>
          : formatarDinheiro(r.jogador.salario, moeda),
    },
    { chave: 'contrato', titulo: 'Contrato', valor: VALORES.contrato, celula: (r) => (estaLivre(r.jogador) ? 'livre' : r.jogador.contratoAte), numerica: true, largura: 84 },
    { chave: 'clube', titulo: 'Clube', valor: VALORES.clube, celula: ({ jogador: j }) => (estaLivre(j) ? <strong>Livre</strong> : <span title={descreverClube(j)}>{descreverClube(j)}</span>), largura: 190 },
  ]
}

export function Busca(props: Propriedades) {
  const { dados, filtro, aoFiltrar, contra, alcance, comparados, aoMarcar, aoLimparComparados, aoAbrir } = props
  const { base, elenco, titulares, vagas, ctx, moeda, porId } = dados
  const mudar = (mudanca: Partial<FiltroDaTela>) => aoFiltrar({ ...filtro, ...mudanca })

  // A digitação não espera a lista.
  const adiado = useDeferredValue(filtro)
  const referencia = useMemo(() => {
    if (!adiado.posicao) return null
    const escolhido = elenco.find((j) => j.id === contra)
    if (escolhido) return { jogador: escolhido, titular: Object.values(titulares).includes(escolhido.id) }
    return referenciaDe(adiado.posicao, elenco, titulares, vagas, ctx.pesos)
  }, [adiado.posicao, elenco, contra, titulares, vagas, ctx])
  const { resultados, escondidos } = useMemo(
    () => buscar(base, { ...adiado, alcance }, referencia?.jogador ?? null, ctx),
    [base, adiado, alcance, referencia, ctx],
  )
  const colunas = useMemo(
    () => colunasDe(dados, moeda, referencia?.jogador ?? null, comparados, aoMarcar),
    [dados, moeda, referencia, comparados, aoMarcar],
  )
  const { ligas, paises, playstyles } = useMemo(() => opcoesDe(base), [base])
  const maisFiltros = [
    filtro.idadeMin, filtro.potencialMin, filtro.clausulaMax, filtro.contratoAteMax, filtro.nacionalidadeId, filtro.liga,
  ].filter((v) => v !== null).length + filtro.playstyles.length
  const limpo = JSON.stringify({ ...filtro, alcance: null }) === JSON.stringify(FILTRO_VAZIO)
  const nomes = comparados.flatMap((id) => porId.get(id) ?? []).map(nomeDe)

  return (
    <>
      <form className="mercado-filtros" aria-label="Filtros" onSubmit={(e) => e.preventDefault()}>
        <div className="mercado-campos">
          <Controle rotulo="Nome">
            {(id) => <input id={id} type="search" className="controle" autoComplete="off" value={filtro.nome} onChange={(e) => mudar({ nome: e.target.value })} />}
          </Controle>
          <Controle rotulo="Posição">
            {(id) => (
              <select id={id} className="controle" value={filtro.posicao ?? ''} onChange={(e) => mudar({ posicao: (e.target.value || null) as Posicao | null, encaixeMin: null })}>
                <option value="">Todas</option>
                {[...new Set([...POSICOES_DE_BUSCA, ...(filtro.posicao ? [filtro.posicao] : [])])].map((p) => (
                  <option key={p} value={p}>{POSICAO[p].nome}</option>
                ))}
              </select>
            )}
          </Controle>
          <CampoNumero rotulo="Idade até" valor={filtro.idadeMax} aoMudar={(idadeMax) => mudar({ idadeMax })} />
          <CampoNumero rotulo="Overall desde" valor={filtro.overallMin} aoMudar={(overallMin) => mudar({ overallMin })} />
          <CampoNumero dinheiro rotulo="Salário até" valor={filtro.salarioMax} aoMudar={(salarioMax) => mudar({ salarioMax })} />
        </div>
        <div className="mercado-marcas">
          {ctx.verba != null && (
            <label className="mercado-marcar">
              <input
                type="checkbox" checked={filtro.cabeNaVerba}
                onChange={(e) => mudar({ cabeNaVerba: e.target.checked })}
              />
              Cabe na verba
            </label>
          )}
          <label className="mercado-marcar">
            <input type="checkbox" checked={filtro.soLivres} onChange={(e) => mudar({ soLivres: e.target.checked, soEmprestimo: false })} />
            Só sem clube
          </label>
          <label className="mercado-marcar">
            <input type="checkbox" checked={filtro.soEmprestimo} onChange={(e) => mudar({ soEmprestimo: e.target.checked, soLivres: false })} />
            Dá para pedir emprestado
          </label>
        </div>
        <details>
          <summary>Mais filtros{maisFiltros > 0 && ` (${maisFiltros} em uso)`}</summary>
          <div className="mercado-campos">
            <CampoNumero rotulo="Idade desde" valor={filtro.idadeMin} aoMudar={(idadeMin) => mudar({ idadeMin })} />
            <CampoNumero rotulo="Potencial desde" dica="Só até 24 anos" valor={filtro.potencialMin} aoMudar={(potencialMin) => mudar({ potencialMin })} />
            <CampoNumero dinheiro rotulo="Cláusula até" dica="Só quem tem cláusula" valor={filtro.clausulaMax} aoMudar={(clausulaMax) => mudar({ clausulaMax })} />
            <CampoNumero rotulo="Contrato até o ano" valor={filtro.contratoAteMax} aoMudar={(contratoAteMax) => mudar({ contratoAteMax })} />
            <Controle rotulo="Nacionalidade">
              {(id) => (
                <select id={id} className="controle" value={filtro.nacionalidadeId ?? ''} onChange={(e) => mudar({ nacionalidadeId: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">Todas</option>
                  {paises.map(([codigo, nome]) => <option key={codigo} value={codigo}>{nome}</option>)}
                </select>
              )}
            </Controle>
            <Controle rotulo="Liga">
              {(id) => (
                <select id={id} className="controle" value={filtro.liga ?? ''} onChange={(e) => mudar({ liga: e.target.value || null })}>
                  <option value="">Todas</option>
                  {ligas.map((l) => <option key={l}>{l}</option>)}
                </select>
              )}
            </Controle>
            <Controle rotulo="PlayStyle">
              {(id) => (
                <select id={id} className="controle" value="" onChange={(e) => mudar({ playstyles: [...filtro.playstyles, e.target.value] })}>
                  <option value="">Adicionar</option>
                  {playstyles.filter((p) => !filtro.playstyles.includes(p)).map((p) => <option key={p}>{p}</option>)}
                </select>
              )}
            </Controle>
          </div>
          {filtro.playstyles.length > 0 && (
            <div className="acoes">
              {filtro.playstyles.map((p) => (
                <Botao key={p} onClick={() => mudar({ playstyles: filtro.playstyles.filter((q) => q !== p) })}>Tirar {p}</Botao>
              ))}
            </div>
          )}
        </details>
        {filtro.encaixeMin !== null && (
          <div className="acoes">
            <span>
              {filtro.encaixeMin > 0
                ? `Só encaixe acima de ${umaCasa(filtro.encaixeMin)}`
                : 'Só quem tem atributos para medir o encaixe'}, como na sugestão.
            </span>
            <Botao onClick={() => mudar({ encaixeMin: null })}>Tirar encaixe mínimo</Botao>
          </div>
        )}
      </form>

      <div className="mercado-situacao">
        <p>
          <strong role="status">{contar(resultados.length)}</strong>
          {referencia && adiado.posicao && (
            <> Comparados com <strong>{nomeDe(referencia.jogador)}</strong>, {referencia.titular ? 'titular' : 'o melhor do elenco'} como {POSICAO[adiado.posicao].nome.toLowerCase()}.</>
          )}
          {' '}{descreverEscondidos(escondidos)}
          {filtro.soEmprestimo && ' Jovens que jogam pouco no próprio clube: ele pode recusar, e o save não informa se estão disponíveis.'}
          {' '}{descreverLimite(filtro.salarioMax, alcance?.salario ?? null, moeda)}
        </p>
        <div className="acoes">
          {comparados.length > 0 && (
            <>
              <BotaoLink tipo="principal" href="#/mercado/comparar" title={nomes.join(', ')}>
                Comparar {comparados.length === 1 ? 'com o titular' : `os ${comparados.length}`}
              </BotaoLink>
              <Botao onClick={aoLimparComparados}>Desmarcar</Botao>
            </>
          )}
          {!limpo && <Botao tipo="discreto" onClick={() => aoFiltrar(FILTRO_VAZIO)}>Limpar filtros</Botao>}
        </div>
      </div>

      <Tabela
        legenda="Jogadores encontrados"
        colunas={colunas}
        linhas={resultados}
        idLinha={(r) => r.jogador.id}
        ordem={ORDEM}
        aoAbrir={(r) => aoAbrir({ id: r.jogador.id, posicao: r.posicao, contra: referencia?.jogador.id })}
        vazio={
          <Vazio acao={<Botao onClick={() => aoFiltrar({ ...FILTRO_VAZIO, posicao: filtro.posicao })}>Tirar os outros filtros</Botao>}>
            Ninguém passa por todos os filtros. Afrouxe um deles ou desmarque o alcance ou a verba.
          </Vazio>
        }
      />
    </>
  )
}

/** Há dois limites de salário: o do clube esconde; o digitado só marca. */
function descreverLimite(digitado: number | null, doClube: number | null, moeda: Moeda): string {
  if (digitado === null || digitado === doClube) return ''
  const seu = formatarDinheiro(digitado, moeda)
  if (doClube === null) return `Vale o seu limite de salário, ${seu}: quem passa dele aparece marcado.`
  const clube = formatarDinheiro(doClube, moeda)
  return digitado < doClube
    ? `Vale o seu limite de salário, ${seu}: quem passa dele aparece marcado, até os ${clube} do clube.`
    : `Vale o limite de salário do clube, ${clube}: quem passa dele fica escondido, mesmo dentro dos ${seu} que você digitou.`
}

const contar = (n: number) => (n === 1 ? '1 jogador.' : `${inteiro.format(n)} jogadores.`)

function opcoesDe(base: DadosJogador[]) {
  const ligas = new Set<string>()
  const codigos = new Set<number>()
  const playstyles = new Set<string>()
  for (const j of base) {
    if (j.genero === 'F') continue
    if (j.liga) ligas.add(j.liga)
    if (j.nacionalidadeId !== null) codigos.add(j.nacionalidadeId)
    for (const p of j.playstyles) playstyles.add(p)
    for (const p of j.playstylesPlus) playstyles.add(p)
  }
  return {
    ligas: [...ligas].sort(),
    paises: [...codigos]
      .flatMap((c) => (PAISES.has(c) ? [[c, PAISES.get(c)!] as const] : []))
      .sort((a, b) => a[1].localeCompare(b[1], 'pt-BR')),
    playstyles: [...playstyles].sort(),
  }
}
