import type { Acontecimento, Moeda } from '../../dados/modelos'
import { comMaiuscula, diaPorExtenso } from '../../dominio/datas'
import { Painel } from '../../ui/Painel'
import { formatarDinheiro } from '../../ui/dinheiro'
import type { DadosDaHistoria } from './dadosHistoria'

const TITULOS: Record<Acontecimento['tipo'], string> = {
  resultado: 'Resultado', sequencia: 'Sequência', transferencia: 'Transferência', alerta: 'Alerta ignorado',
  meta: 'Meta', marco: 'Marco da carreira', fimDeTemporada: 'Fim de temporada',
}

const CAMPOS: Record<string, string> = {
  nome: 'Jogador', sentido: 'Movimento', tipo: 'Tipo', clube: 'Clube', valor: 'Valor', justificativa: 'Justificativa',
  resultado: 'Resultado', jogos: 'Jogos', descricao: 'Descrição', situacao: 'Situação', temporada: 'Temporada',
  posicao: 'Posição', vitorias: 'Vitórias', empates: 'Empates', derrotas: 'Derrotas', golsPro: 'Gols a favor',
  golsContra: 'Gols contra',
}

const PALAVRAS: Record<string, string> = {
  entrada: 'Chegada', saida: 'Saída', compra: 'Compra', venda: 'Venda', emprestimo: 'Empréstimo',
  livre: 'Sem custo', cumprida: 'Cumprida', naoCumprida: 'Não cumprida', V: 'Vitórias seguidas', D: 'Derrotas seguidas',
}

function valorDe(campo: string, valor: unknown, moeda: Moeda): string {
  if (valor === null || valor === undefined || valor === '') return 'não informado'
  if (campo === 'valor' && typeof valor === 'number') return formatarDinheiro(valor, moeda)
  if (['sentido', 'tipo', 'situacao', 'resultado'].includes(campo)) return PALAVRAS[String(valor)] ?? String(valor)
  return String(valor)
}

/** O registro que gerou um texto. Jogos abrem pelo painel de jogo. */
export function Registro({ acontecimento: a, dados, aoFechar }: {
  acontecimento: Acontecimento
  dados: DadosDaHistoria
  aoFechar: () => void
}) {
  const alerta = a.tipo === 'alerta' ? dados.alertas.find((x) => x.id === a.refId) : undefined
  const fatos = Object.entries(a.dados).filter(([campo]) => campo in CAMPOS)
  return (
    <Painel titulo={TITULOS[a.tipo]} aoFechar={aoFechar}>
      <dl className="registro">
        <div><dt>Quando</dt><dd>{comMaiuscula(diaPorExtenso(a.data))}</dd></div>
        {alerta && <div><dt>Aviso</dt><dd>{alerta.mensagem}</dd></div>}
        {fatos.map(([campo, valor]) => (
          <div key={campo}><dt>{CAMPOS[campo]}</dt><dd>{valorDe(campo, valor, dados.moeda)}</dd></div>
        ))}
      </dl>
    </Painel>
  )
}
