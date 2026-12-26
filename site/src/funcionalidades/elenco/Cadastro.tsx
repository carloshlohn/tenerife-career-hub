// Cadastro à mão: quatro campos obrigatórios; o que ficar em branco é "não informado", nunca zero.
import { useId, useRef, useState, type ReactNode } from 'react'
import { z } from 'zod'
import { ATRIBUTOS, POSICOES, type Atributo, type Posicao } from '../../contrato/arquivoSave'
import type { Jogador } from '../../dados/modelos'
import { POSICAO } from '../../dominio/formacoes'
import { NOMES_ATRIBUTOS } from '../../dominio/nomesAtributos'
import { Botao } from '../../ui/Botao'
import { salvarJogadorManual } from './dadosElenco'
import './elenco.css'

const POSICOES_DO_JOGO: Posicao[] = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RM', 'LM', 'RW', 'LW', 'ST']

/** Texto do campo para inteiro. Vazio vira `null`, ou o erro `obrigatorio`. */
const inteiro = (minimo: number, maximo: number, obrigatorio?: string) =>
  z.string().trim().transform((texto, contexto) => {
    if (texto === '' && !obrigatorio) return null
    if (/^\d+$/.test(texto) && Number(texto) >= minimo && Number(texto) <= maximo) return Number(texto)
    contexto.addIssue({
      code: 'custom',
      message: texto === '' ? obrigatorio! : `Use um número inteiro de ${minimo} a ${maximo}.`,
    })
    return z.NEVER
  })

const porAtributo = <T,>(valor: (a: Atributo) => T) =>
  Object.fromEntries(ATRIBUTOS.map((a) => [a, valor(a)])) as Record<Atributo, T>

const CAMPOS = {
  nome: z.string().trim().min(1, 'Informe o nome.').max(80, 'Use até 80 letras.'),
  posicao: z.enum(POSICOES, 'Escolha a posição.'),
  idade: inteiro(14, 50, 'Informe a idade.'),
  overall: inteiro(1, 99, 'Informe o overall.'),
  segunda: z.union([z.literal(''), z.enum(POSICOES)]),
  potencial: inteiro(1, 99),
  contratoAte: inteiro(2026, 2060),
  salario: inteiro(0, 10_000_000),
  ...porAtributo(() => inteiro(0, 99)),
}
const ESQUEMA = z.object(CAMPOS)
type Nome = keyof typeof CAMPOS
const NOMES = Object.keys(CAMPOS) as Nome[]
const OBRIGATORIOS: Nome[] = ['nome', 'posicao', 'idade', 'overall']

function textos(existente?: Jogador): Record<Nome, string> {
  const j = existente?.jogador
  const texto = (valor: string | number | null | undefined) => String(valor ?? '')
  return {
    nome: texto(existente?.nomeCorrigido ?? j?.nome), posicao: texto(j?.posicoes[0]), segunda: texto(j?.posicoes[1]),
    idade: texto(j?.idadeInformada), overall: texto(j?.overall), potencial: texto(j?.potencial),
    contratoAte: texto(j?.contratoAte), salario: texto(j?.salario), ...porAtributo((a) => texto(j?.atributos[a])),
  }
}

interface Propriedades {
  /** O jogador cadastrado à mão que se está editando. */
  existente?: Jogador
  aoSalvar: () => void
  /** Outra ação ao lado de "Salvar jogador". */
  acao?: ReactNode
}

export function Cadastro({ existente, aoSalvar, acao }: Propriedades) {
  const id = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const [texto, setTexto] = useState(() => textos(existente))
  const [erros, setErros] = useState<Partial<Record<Nome, string>>>({})
  const [falha, setFalha] = useState<string | null>(null)
  const [maisDados, setMaisDados] = useState(existente !== undefined)

  async function salvar() {
    const resultado = ESQUEMA.safeParse(texto)
    if (!resultado.success) {
      const novos: typeof erros = {}
      for (const problema of resultado.error.issues) novos[problema.path[0] as Nome] ??= problema.message
      const primeiro = NOMES.find((n) => novos[n])!
      setErros(novos)
      if (!OBRIGATORIOS.includes(primeiro)) setMaisDados(true)
      // Depois de desenhar: o campo pode estar na parte que acabou de abrir.
      setTimeout(() => formulario.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus())
      return
    }
    const { nome, posicao, segunda, idade, overall, potencial, contratoAte, salario, ...atributos } = resultado.data
    try {
      await salvarJogadorManual(
        {
          nascimento: null, genero: null, aposentado: false, nacionalidadeId: null, playstyles: [], playstylesPlus: [],
          pe: null, altura: null, clausula: null, clubeId: 260, clube: 'CD Tenerife', liga: null, donoId: null,
          ...existente?.jogador,
          nome, posicoes: segunda && segunda !== posicao ? [posicao, segunda] : [posicao],
          idadeInformada: idade, overall: overall!, potencial, contratoAte, salario, atributos,
        },
        existente && { ...existente, nomeCorrigido: null },
      )
      aoSalvar()
    } catch (erro) {
      setFalha(`O jogador não foi salvo. ${(erro as Error).message}`)
    }
  }

  const comum = (nome: Nome) => ({
    id: `${id}-${nome}`,
    name: nome,
    className: 'controle',
    value: texto[nome],
    'aria-invalid': erros[nome] ? true : undefined,
    'aria-describedby': erros[nome] ? `${id}-${nome}-erro` : undefined,
    onBlur: () => {
      if (texto[nome].trim() === '') return
      setErros((atuais) => ({ ...atuais, [nome]: CAMPOS[nome].safeParse(texto[nome]).error?.issues[0]?.message }))
    },
    onChange: (e: { target: { value: string } }) => {
      const { value } = e.target
      setTexto((atual) => ({ ...atual, [nome]: value }))
      setErros((atuais) => ({ ...atuais, [nome]: undefined }))
    },
  })
  const campo = (nome: Nome, rotulo: string, controle?: ReactNode) => (
    <div key={nome} className="campo-formulario">
      <label htmlFor={`${id}-${nome}`}>{rotulo}</label>
      {controle ?? <input inputMode="numeric" autoComplete="off" {...comum(nome)} />}
      {erros[nome] && <p id={`${id}-${nome}-erro`} className="falha">{erros[nome]}</p>}
    </div>
  )
  const posicoes = [...new Set([...POSICOES_DO_JOGO, ...(existente?.jogador.posicoes ?? [])])].map((p) => (
    <option key={p} value={p}>{POSICAO[p].nome}</option>
  ))

  return (
    <form ref={formulario} className="formulario" noValidate onSubmit={(e) => { e.preventDefault(); void salvar() }}>
      {falha && <p className="falha" role="alert">{falha}</p>}
      {campo('nome', 'Nome', <input autoComplete="off" data-foco-inicial {...comum('nome')} />)}
      {campo('posicao', 'Posição', (
        <select {...comum('posicao')}><option value="">Escolher posição</option>{posicoes}</select>
      ))}
      <div className="par">
        {campo('idade', 'Idade')}
        {campo('overall', 'Overall')}
      </div>
      <details open={maisDados} onToggle={(e) => setMaisDados(e.currentTarget.open)}>
        <summary>Mais dados, opcionais</summary>
        <div className="par">
          {campo('segunda', 'Segunda posição', (
            <select {...comum('segunda')}><option value="">Nenhuma</option>{posicoes}</select>
          ))}
          {campo('potencial', 'Potencial')}
          {campo('contratoAte', 'Contrato até (ano)')}
          {campo('salario', 'Salário semanal')}
        </div>
        <h3>Atributos</h3>
        <p className="ausente">Sem eles, o encaixe fica “não informado”.</p>
        <div className="par">{ATRIBUTOS.map((a) => campo(a, NOMES_ATRIBUTOS[a].nome))}</div>
      </details>
      <div className="acoes">
        <Botao type="submit" tipo="principal">Salvar jogador</Botao>
        {acao}
      </div>
    </form>
  )
}
