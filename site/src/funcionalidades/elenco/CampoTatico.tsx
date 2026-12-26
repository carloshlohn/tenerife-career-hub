import { useEffect, useId, useMemo, useRef, useState, type Ref } from 'react'
import { FORMACOES, type DadosJogador, type Formacao } from '../../dados/modelos'
import { atuaNaPosicao } from '../../dominio/diretor'
import { diaComAno } from '../../dominio/datas'
import type { Lesionados } from '../../dominio/disponiveis'
import { encaixeMedio, nomeDaVaga, type LugarOcupado } from '../../dominio/escalacao'
import { Botao } from '../../ui/Botao'
import { Campo } from '../../ui/Campo'
import { nomeDe, nomesCurtos, umaCasa } from './dadosElenco'

interface Propriedades {
  formacao: Formacao
  ocupados: LugarOcupado[]
  elenco: DadosJogador[]
  /** Número da camisa por `jogadorId`. */
  numeros: Map<number, number | null>
  selecionada: string | null
  /** `jogadorId` de quem o aviso do diretor cita: a camisa dele muda de cor. */
  atencao?: number
  aoEscolher: (chave: string) => void
  aoTrocarFormacao: (formacao: Formacao) => void
  /** Sem ela, não há vaga a preencher. */
  aoPreencher?: () => void
  rotuloPreencher: string
  lesionados: Lesionados
  hoje: string
  /** Recebe o foco quando o botão de preencher some. */
  tituloRef?: Ref<HTMLHeadingElement>
}

/** Pausa, em ms, para gravar a formação escolhida com as setas do teclado. */
const ESPERA_DO_TECLADO = 700

const opcoes = (n: number) => (n === 1 ? '1 opção' : `${n} opções`)

/** O campo em azul, com titular, encaixe e quantos do elenco atuam em cada posição. */
export function CampoTatico(p: Propriedades) {
  const id = useId()
  const lugarDe = (chave: string) => p.ocupados.find((l) => l.vaga.chave === chave)!
  const quantos = (l: LugarOcupado) => p.elenco.filter((j) => !p.lesionados.has(j.id) && atuaNaPosicao(j, l.vaga.posicao)).length
  const lesaoDe = (l: LugarOcupado) => (l.titular ? p.lesionados.get(l.titular.id) : undefined)
  const { media, conhecidos } = encaixeMedio(p.ocupados)
  const nomes = useMemo(() => nomesCurtos(p.elenco), [p.elenco])

  // Com as setas, cada tecla muda o valor do seletor: só a formação em que o usuário parar é gravada.
  const [emEscolha, setEmEscolha] = useState<Formacao | null>(null)
  const comTeclado = useRef(false)
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(espera.current), [])
  function confirmar(formacao: Formacao | null) {
    clearTimeout(espera.current)
    setEmEscolha(null)
    if (formacao !== null && formacao !== p.formacao) p.aoTrocarFormacao(formacao)
  }
  function escolher(formacao: Formacao) {
    if (!comTeclado.current) return confirmar(formacao)
    clearTimeout(espera.current)
    setEmEscolha(formacao)
    espera.current = setTimeout(() => confirmar(formacao), ESPERA_DO_TECLADO)
  }
  return (
    <section className="elenco-campo sobre-azul" aria-label="Campo">
      <div className="campo-cabeca">
        <div>
          <h2 ref={p.tituloRef} tabIndex={-1} className="formacao">{emEscolha ?? p.formacao}</h2>
          <p>
            {media === null ? 'Escolha uma camisa para escalar.' : (
              <>Encaixe médio {umaCasa(media)}{conhecidos < p.ocupados.length && `, de ${conhecidos} titulares`}</>
            )}
          </p>
        </div>
        <div className="acoes">
          {p.aoPreencher && <Botao onClick={p.aoPreencher}>{p.rotuloPreencher}</Botao>}
          <span className="trocar-formacao">
            <label htmlFor={id}>Trocar formação</label>
            <select
              id={id}
              value={emEscolha ?? p.formacao}
              onPointerDown={() => { comTeclado.current = false }}
              onKeyDown={() => { comTeclado.current = true }}
              onChange={(e) => escolher(e.target.value as Formacao)}
              onBlur={() => confirmar(emEscolha)}
            >
              {FORMACOES.map((f) => <option key={f}>{f}</option>)}
            </select>
          </span>
        </div>
      </div>
      <Campo
        formacao={p.formacao}
        selecionada={p.selecionada}
        aoEscolher={(posicao) => p.aoEscolher(posicao.chave)}
        titulo={(posicao) => {
          const l = lugarDe(posicao.chave)
          const encaixe = l.titular ? `, encaixe ${l.nota === null ? 'não informado' : umaCasa(l.nota)}` : ''
          return `${nomeDaVaga(posicao)}: ${l.titular ? nomeDe(l.titular) : 'vaga'}${encaixe}${lesaoDe(l) ? `, lesionado até ${diaComAno(lesaoDe(l)!.retorno, p.hoje)}` : ''}, ${opcoes(quantos(l))}`
        }}
        // Sem número no save, a camisa mostra o overall.
        numero={(posicao) => {
          const { titular } = lugarDe(posicao.chave)
          return titular ? (p.numeros.get(titular.id) ?? titular.overall) : null
        }}
        atencao={(posicao) => lesaoDe(lugarDe(posicao.chave)) !== undefined || p.atencao !== undefined && lugarDe(posicao.chave).titular?.id === p.atencao}
        conteudo={(posicao) => {
          const { titular } = lugarDe(posicao.chave)
          return titular ? nomes.get(titular.id) : <span className="vaga">vaga</span>
        }}
        detalhe={(posicao) => {
          const l = lugarDe(posicao.chave)
          return (
            <>
              {l.titular && !lesaoDe(l) && (l.nota === null
                ? <><span aria-hidden="true">?</span><span className="so-leitor">encaixe não informado</span></>
                : umaCasa(l.nota))}
              {lesaoDe(l) && (
                <><span aria-hidden="true">fora</span><span className="so-leitor">lesionado até {diaComAno(lesaoDe(l)!.retorno, p.hoje)}</span></>
              )}
              <span className="quantas-opcoes">{opcoes(quantos(l))}</span>
            </>
          )
        }}
      />
    </section>
  )
}
