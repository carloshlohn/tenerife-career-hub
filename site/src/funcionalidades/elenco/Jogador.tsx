// Página de um jogador: ficha em azul, evolução e números da temporada, na mesma tela em 1280x800.
import { useMemo, useState, type ReactNode } from 'react'
import type { Jogador as Registro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { diaComAno } from '../../dominio/datas'
import { encaixe, idade, rotuloPotencial } from '../../dominio/encaixe'
import { fotosEmOrdem } from '../../dominio/estatisticas'
import { POSICAO } from '../../dominio/formacoes'
import { funcaoDe } from '../../dominio/perfis'
import { Botao, BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Painel } from '../../ui/Painel'
import { Valor } from '../../ui/Valor'
import { Cadastro } from './Cadastro'
import { dadosDe, nomeDe, umaCasa, type DadosDoElenco } from './dadosElenco'
import { Estatisticas } from './Estatisticas'
import { Evolucao } from './Evolucao'

const TENERIFE = 260

export function Jogador({ registro, dados }: { registro: Registro; dados: DadosDoElenco }) {
  const [editando, setEditando] = useState(false)
  const j = dadosDe(registro)
  const { hoje, moeda } = dados
  const lesao = dados.lesionados.get(registro.jogadorId)
  const manual = registro.jogadorId < 0
  const principal = j.posicoes[0]
  const conta = principal && encaixe(j, funcaoDe(principal), dados.pesos)
  const potencial = rotuloPotencial(j, hoje)
  const fotos = useMemo(
    () => fotosEmOrdem(dados.fotos.filter((f) => f.jogadorChave === registro.id)),
    [dados, registro.id],
  )
  const emprestado = registro.noElenco && j.donoId !== null && j.donoId !== TENERIFE
  const resumo = [
    j.posicoes.map((p, i) => (i === 0 ? POSICAO[p].nome : POSICAO[p].nome.toLowerCase())).join(', ') || 'Posição não informada',
    !registro.noElenco && 'fora do elenco',
    emprestado && 'emprestado ao Tenerife',
  ].filter(Boolean).join(', ')

  return (
    <div className="elenco">
      <header className="ficha-jogador sobre-azul">
        <p className="jogador-overall"><span className="so-leitor">Overall </span>{j.overall}</p>
        <div className="jogador-nome">
          <h1 tabIndex={-1}>{nomeDe(j)}</h1>
          <p>{resumo}</p>
          {lesao && registro.noElenco && <p className="jogador-lesao">Lesionado até {diaComAno(lesao.retorno, hoje)}</p>}
        </div>
        <div className="acoes">
          <Botao onClick={() => setEditando(true)}>{manual ? 'Editar dados' : 'Corrigir nome'}</Botao>
          <BotaoLink href="#/elenco">Ver elenco</BotaoLink>
        </div>
        <dl>
          <Dado nome={potencial === 'margem' ? 'Potencial, pode crescer' : potencial === 'pico' ? 'Potencial, pico' : 'Potencial'}>{j.potencial}</Dado>
          <Dado nome={principal ? `Encaixe como ${POSICAO[principal].nome.toLowerCase()}` : 'Encaixe'}>
            {conta && conta.nota !== null ? <>{umaCasa(conta.nota)}{conta.confianca < 80 && <small> poucos dados</small>}</> : null}
          </Dado>
          <Dado nome="Idade">{idade(j, hoje)}</Dado>
          <Dado nome="Contrato até">{j.contratoAte}</Dado>
          <Dado nome="Salário semanal">{j.salario === null ? null : formatarDinheiro(j.salario, moeda)}</Dado>
          <Dado nome="Cláusula">{j.clausula === null ? null : formatarDinheiro(j.clausula, moeda)}</Dado>
          <Dado nome="Pé">{j.pe}</Dado>
          <Dado nome="Altura">{j.altura === null ? null : `${j.altura} cm`}</Dado>
        </dl>
      </header>
      <div className="jogador">
        <Evolucao jogador={registro.jogador} fotos={fotos} />
        <Estatisticas registro={registro} dados={dados} />
      </div>
      {editando && (
        <Painel titulo={manual ? 'Editar jogador' : 'Corrigir nome'} aoFechar={() => setEditando(false)}>
          {manual
            ? <Cadastro existente={registro} aoSalvar={() => setEditando(false)} />
            : <CorrigirNome registro={registro} aoSalvar={() => setEditando(false)} />}
        </Painel>
      )}
    </div>
  )
}

const Dado = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <div><dt>{nome}</dt><dd><Valor>{children}</Valor></dd></div>
)

function CorrigirNome({ registro, aoSalvar }: { registro: Registro; aoSalvar: () => void }) {
  const [nome, setNome] = useState(registro.nomeCorrigido ?? registro.jogador.nome ?? '')
  const [erro, setErro] = useState<string | null>(null)
  async function salvar() {
    const limpo = nome.trim()
    try {
      await repos.jogadores.salvar({
        ...registro, nomeCorrigido: limpo === '' || limpo === registro.jogador.nome ? null : limpo,
      })
      aoSalvar()
    } catch (e) {
      setErro(`O nome não foi salvo. ${(e as Error).message}`)
    }
  }
  return (
    <form className="formulario" onSubmit={(e) => { e.preventDefault(); void salvar() }}>
      {erro && <p className="falha" role="alert">{erro}</p>}
      <label htmlFor="nome-corrigido">Nome</label>
      <input
        id="nome-corrigido"
        className="controle"
        data-foco-inicial
        autoComplete="off"
        maxLength={80}
        value={nome}
        onChange={(e) => setNome(e.target.value)}
      />
      <p className="ausente">Vale também nas próximas importações. Em branco, volta o nome que veio do save.</p>
      <div className="acoes"><Botao type="submit" tipo="principal">Salvar nome</Botao></div>
    </form>
  )
}
