import { useMemo } from 'react'
import type { DadosJogador, Observado } from '../../dados/modelos'
import { nomeDe, umaCasa } from '../../dominio/busca'
import { encaixe } from '../../dominio/encaixe'
import { funcaoDe } from '../../dominio/perfis'
import { Vazio } from '../../estrutura/Pagina'
import { BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Tabela, type Coluna } from '../../ui/Tabela'
import type { DadosDoMercado } from './dadosMercado'
import type { Alvo } from './Melhores'
import { clubeDe, siglas } from './partes'

export const PRIORIDADES = { alta: 'Alta', media: 'Média', baixa: 'Baixa' } as const
const PESO = { alta: 3, media: 2, baixa: 1 }

interface Linha { observado: Observado; jogador: DadosJogador; nota: number | null }

export function Observados({ dados, aoAbrir }: { dados: DadosDoMercado; aoAbrir: (alvo: Alvo) => void }) {
  const { observados, jogadorObservado, ctx, moeda } = dados
  const linhas = useMemo(
    () =>
      [...observados.values()].flatMap((observado): Linha[] => {
        const jogador = jogadorObservado(observado)
        if (!jogador) return []
        const principal = jogador.posicoes[0]
        return [{ observado, jogador, nota: principal ? encaixe(jogador, funcaoDe(principal), ctx.pesos).nota : null }]
      }),
    [observados, jogadorObservado, ctx],
  )
  const colunas = useMemo((): Coluna<Linha>[] => [
    { chave: 'nome', titulo: 'Jogador', valor: (l) => nomeDe(l.jogador), largura: 152 },
    { chave: 'prioridade', titulo: 'Prioridade', valor: (l) => PESO[l.observado.prioridade], celula: (l) => PRIORIDADES[l.observado.prioridade], numerica: true, largura: 96 },
    { chave: 'encaixe', titulo: 'Encaixe', valor: (l) => l.nota, celula: (l) => umaCasa(l.nota!), numerica: true, destaque: true, largura: 88 },
    { chave: 'posicao', titulo: 'Posições', valor: (l) => siglas(l.jogador) || null, largura: 124 },
    { chave: 'preco', titulo: 'Preço no jogo', valor: (l) => l.observado.preco, numerica: true, largura: 136,
      celula: ({ observado: { preco, precoMaximo } }) =>
        precoMaximo !== null && preco! > precoMaximo
          ? <span className="mercado-acima">acima {formatarDinheiro(preco, moeda)}</span>
          : formatarDinheiro(preco, moeda) },
    { chave: 'maximo', titulo: 'Pagar até', valor: (l) => l.observado.precoMaximo, celula: (l) => formatarDinheiro(l.observado.precoMaximo, moeda), numerica: true, largura: 120 },
    { chave: 'salario', titulo: 'Salário', valor: (l) => l.jogador.salario, celula: (l) => formatarDinheiro(l.jogador.salario, moeda), numerica: true, largura: 100 },
    { chave: 'clube', titulo: 'Clube', valor: (l) => clubeDe(l.jogador), largura: 150 },
    { chave: 'anotacao', titulo: 'Anotação', valor: (l) => l.observado.anotacao ?? '', celula: (l) => <span title={l.observado.anotacao ?? undefined}>{l.observado.anotacao}</span>, largura: 240 },
  ], [moeda])

  if (linhas.length === 0) {
    return (
      <Vazio acao={<BotaoLink tipo="principal" href="#/mercado">Ver os melhores para o time</BotaoLink>}>
        Nenhum jogador observado. Abra um jogador e guarde a prioridade, o preço que você viu no jogo e até quanto pagaria.
      </Vazio>
    )
  }
  return (
    <Tabela
      legenda="Jogadores observados"
      colunas={colunas}
      linhas={linhas}
      idLinha={(l) => l.observado.id}
      ordem={{ chave: 'prioridade', sentido: 'decrescente' }}
      aoAbrir={(l) => aoAbrir({ id: l.jogador.id, posicao: l.jogador.posicoes[0] ?? null })}
    />
  )
}
