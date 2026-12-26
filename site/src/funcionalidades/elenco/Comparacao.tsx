import { useId, useState } from 'react'
import { FORMACOES, type DadosJogador, type Formacao, type PesosPorFuncao, type Titulares } from '../../dados/modelos'
import { encaixeMedio, lugares, nomeDaVaga, type LugarOcupado } from '../../dominio/escalacao'
import { Botao } from '../../ui/Botao'
import { Tabela, type Coluna } from '../../ui/Tabela'
import { nomeDe, umaCasa } from './dadosElenco'

const COLUNAS: Coluna<LugarOcupado>[] = [
  { chave: 'posicao', titulo: 'Posição', valor: (l) => nomeDaVaga(l.vaga), largura: 170 },
  {
    chave: 'titular', titulo: 'Titular', valor: (l) => (l.titular ? nomeDe(l.titular) : 'vaga'), largura: 180,
    celula: (l) => (
      <>
        {l.titular ? nomeDe(l.titular) : <span className="ausente">vaga</span>}
        {l.foraDePosicao && <span className="parcial"> fora de posição</span>}
      </>
    ),
  },
  { chave: 'encaixe', titulo: 'Encaixe', valor: (l) => l.nota, celula: (l) => umaCasa(l.nota!), numerica: true, largura: 96 },
]

interface Propriedades {
  atual: Formacao
  elenco: DadosJogador[]
  pesos: PesosPorFuncao
  titularesNa: (formacao: Formacao) => Titulares
  aoUsar: (formacao: Formacao) => void
}

/** Duas formações lado a lado, pelo encaixe dos titulares em cada posição. */
export function Comparacao({ atual, elenco, pesos, titularesNa, aoUsar }: Propriedades) {
  const [primeira, setPrimeira] = useState<Formacao | null>(null)
  const [segunda, setSegunda] = useState<Formacao | null>(null)
  const a = primeira ?? atual
  const b = segunda ?? FORMACOES.find((f) => f !== a)!
  const lado = (formacao: Formacao, aoTrocar: (f: Formacao) => void, rotulo: string) => (
    <Lado
      rotulo={rotulo}
      formacao={formacao}
      ocupados={lugares(formacao, titularesNa(formacao), elenco, pesos)}
      aoTrocar={aoTrocar}
      aoUsar={formacao === atual ? undefined : () => aoUsar(formacao)}
    />
  )
  return (
    <>
      <p className="texto-assunto">
        Sem uma escalação guardada para a formação, a conta usa os titulares de hoje, cada um onde rende mais.
      </p>
      <div className="comparacao">
        {lado(a, setPrimeira, 'Primeira formação')}
        {lado(b, setSegunda, 'Segunda formação')}
      </div>
    </>
  )
}

interface PropriedadesLado {
  rotulo: string
  formacao: Formacao
  ocupados: LugarOcupado[]
  aoTrocar: (f: Formacao) => void
  /** Sem ela, já é a formação em uso. */
  aoUsar?: () => void
}

function Lado({ rotulo, formacao, ocupados, aoTrocar, aoUsar }: PropriedadesLado) {
  const id = useId()
  const { media, conhecidos } = encaixeMedio(ocupados)
  return (
    <div className="lado">
      <div className="lado-topo">
        <label htmlFor={id}>{rotulo}</label>
        <select id={id} className="controle" value={formacao} onChange={(e) => aoTrocar(e.target.value as Formacao)}>
          {FORMACOES.map((f) => <option key={f}>{f}</option>)}
        </select>
        {aoUsar && <Botao onClick={aoUsar}>Usar {formacao}</Botao>}
      </div>
      <p>
        Encaixe médio <span className="overall">{media === null ? 'não informado' : umaCasa(media)}</span>
        {media !== null && conhecidos < ocupados.length && `, só de ${conhecidos} das ${ocupados.length} posições`}
      </p>
      <Tabela
        legenda={`Titulares no ${formacao}, ${rotulo.toLowerCase()}`}
        colunas={COLUNAS}
        linhas={ocupados}
        idLinha={(l) => l.vaga.chave}
      />
    </div>
  )
}
