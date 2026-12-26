import { useId, useState } from 'react'
import { ATRIBUTOS, type Atributo } from '../../contrato/arquivoSave'
import type { Funcao, PesosPorFuncao } from '../../dados/modelos'
import { salvarPesos } from '../../dados/preferencias'
import { NOMES_ATRIBUTOS } from '../../dominio/nomesAtributos'
import { PERFIS } from '../../dominio/perfis'
import { Botao } from '../../ui/Botao'
import { Painel } from '../../ui/Painel'

const NOMES_FUNCOES: Record<Funcao, string> = {
  goleiro: 'Goleiro', zagueiro: 'Zagueiro', lateral: 'Lateral', volante: 'Volante', meiaCentral: 'Meia central',
  meiaAberto: 'Meia aberto e ponta', meiaOfensivo: 'Meia ofensivo', atacante: 'Atacante',
}
const FUNCOES = Object.keys(NOMES_FUNCOES) as Funcao[]
type Rascunho = Partial<Record<Atributo, string>>

const paraTexto = (pesos: PesosPorFuncao[Funcao]): Rascunho =>
  Object.fromEntries(Object.entries(pesos).map(([a, peso]) => [a, String(peso).replace('.', ',')]))
/** Vazio vale zero: o atributo não conta. */
const numero = (texto = '') => (texto.trim() === '' ? 0 : Number(texto.replace(',', '.')))
const valido = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100
const paraPesos = (rascunho: Rascunho): PesosPorFuncao[Funcao] =>
  Object.fromEntries(Object.entries(rascunho).map(([a, t]) => [a, numero(t)] as const).filter(([, n]) => n > 0))

/** Editor dos pesos de cada função. Nada muda até salvar. */
export function Pesos({ pesos, aoFechar }: { pesos: PesosPorFuncao; aoFechar: () => void }) {
  const id = useId()
  const [funcao, setFuncao] = useState<Funcao>('volante')
  const [rascunho, setRascunho] = useState(
    () => Object.fromEntries(FUNCOES.map((f) => [f, paraTexto(pesos[f])])) as Record<Funcao, Rascunho>,
  )
  const [erro, setErro] = useState<string | null>(null)
  const daFuncao = rascunho[funcao]
  const atributos = Object.keys(daFuncao) as Atributo[]
  const total = atributos.map((a) => numero(daFuncao[a])).filter(valido).reduce((soma, n) => soma + n, 0)

  function mudar(novos: Rascunho) {
    setRascunho({ ...rascunho, [funcao]: novos })
    setErro(null)
  }

  async function salvar() {
    for (const f of FUNCOES) {
      const valores = Object.values(rascunho[f]).map(numero)
      const problema = !valores.every(valido)
        ? `Em ${NOMES_FUNCOES[f]}, use pesos de 0 a 100.`
        : !valores.some((n) => n > 0) && `${NOMES_FUNCOES[f]} precisa de pelo menos um atributo com peso.`
      if (!problema) continue
      setFuncao(f)
      setErro(problema)
      return
    }
    try {
      await salvarPesos(Object.fromEntries(FUNCOES.map((f) => [f, paraPesos(rascunho[f])])) as PesosPorFuncao)
      aoFechar()
    } catch (e) {
      setErro(`Os pesos não foram salvos. ${(e as Error).message}`)
    }
  }

  return (
    <Painel
      titulo="Pesos do encaixe"
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao tipo="principal" onClick={() => void salvar()}>Salvar pesos</Botao>
          <Botao onClick={() => mudar(paraTexto(PERFIS[funcao]))}>Restaurar pesos</Botao>
        </>
      }
    >
      <div className="formulario">
        {erro && <p className="falha" role="alert">{erro}</p>}
        <label htmlFor={`${id}-funcao`}>Função</label>
        <select
          id={`${id}-funcao`}
          className="controle"
          data-foco-inicial
          value={funcao}
          onChange={(e) => setFuncao(e.target.value as Funcao)}
        >
          {FUNCOES.map((f) => <option key={f} value={f}>{NOMES_FUNCOES[f]}</option>)}
        </select>
        <p className="ausente">
          Só a proporção entre os pesos importa. Soma atual: {total.toLocaleString('pt-BR')}. “Restaurar pesos” volta esta
          função aos valores iniciais.
        </p>
        <div className="pesos">
          {atributos.map((a) => (
            <label key={a}>
              <span>{NOMES_ATRIBUTOS[a].nome}</span>
              <input
                className="controle numeros"
                inputMode="decimal"
                value={daFuncao[a]}
                aria-invalid={!valido(numero(daFuncao[a])) || undefined}
                onChange={(e) => mudar({ ...daFuncao, [a]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <label htmlFor={`${id}-novo`}>Acrescentar atributo</label>
        <select
          id={`${id}-novo`}
          className="controle"
          value=""
          onChange={(e) => e.target.value && mudar({ ...daFuncao, [e.target.value]: '5' })}
        >
          <option value="">Escolher atributo</option>
          {ATRIBUTOS.filter((a) => !(a in daFuncao)).map((a) => (
            <option key={a} value={a}>{NOMES_ATRIBUTOS[a].nome}</option>
          ))}
        </select>
      </div>
    </Painel>
  )
}
