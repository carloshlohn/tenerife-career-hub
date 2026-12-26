// Entrada do save: escolher ou soltar o arquivo, conferir a prévia e confirmar.
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { baixavel } from '../../dados/backup'
import { copiasDeAntes, type CopiaNaPasta } from '../../dados/copiaAutomatica'
import type { Moeda } from '../../dados/modelos'
import { obterMoeda } from '../../dados/preferencias'
import { repos } from '../../dados/repositorios'
import { useRepo } from '../../dados/useRepo'
import { aplicar, prepararPrevia, ultimaImportacao } from '../../importadores/aplicar'
import type { Escolhas, Previa as Dados } from '../../importadores/comparar'
import { useAtenderImportacao } from '../../estrutura/importacao'
import { lerArquivo } from '../../importadores/lerArquivo'
import { Botao } from '../../ui/Botao'
import { Painel } from '../../ui/Painel'
import { baixar, comSegundos as quando, mensagemDe } from './Backup'
import './Importar.css'
import { EscolhaDaPasta } from './PastaDoSave'
import { dataCurta, Previa } from './Previa'

const COPIA: Record<CopiaNaPasta, string> = {
  semPasta: '',
  gravada: ' A cópia na pasta também foi gravada.',
  semPermissao: ' A cópia na pasta não foi feita: o navegador pede permissão de novo. Use “Salvar cópia na pasta”.',
  falhou:
    ' A cópia na pasta falhou, mas os dados importados estão salvos. Tente “Salvar cópia na pasta” ou baixe uma cópia.',
}

interface Aberta {
  previa: Dados
  moeda: Moeda
  corrigidos: Map<string, string>
}

interface Propriedades {
  /** Depois de gravar e de o painel fechar. */
  aoImportar?: () => void
}

export function Importar({ aoImportar }: Propriedades = {}) {
  const { dados: ultima, erro: erroDeLeitura } = useRepo(ultimaImportacao)
  const { dados: copias } = useRepo(copiasDeAntes)
  const [situacao, setSituacao] = useState<'parado' | 'lendo' | 'gravando'>('parado')
  const [aviso, setAviso] = useState('')
  const [alertas, setAlertas] = useState(0)
  const [erro, setErro] = useState('')
  const [aberta, setAberta] = useState<Aberta | null>(null)
  const [escolhas, setEscolhas] = useState<Escolhas>({ transferenciasAceitas: [], arquivarPosteriores: false })
  const [importacoes, setImportacoes] = useState(0)
  const [arrastando, setArrastando] = useState(false)
  const seletor = useRef<HTMLInputElement>(null)
  // Vale na hora, antes de a tela redesenhar: dois cliques seguidos não gravam duas vezes.
  const ocupado = useRef(false)

  async function executar(nova: 'lendo' | 'gravando', acao: () => Promise<void>) {
    if (ocupado.current) return
    ocupado.current = true
    setSituacao(nova)
    setAviso('')
    setAlertas(0)
    setErro('')
    try {
      await acao()
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      ocupado.current = false
      setSituacao('parado')
    }
  }

  const ler = (arquivo: File) =>
    executar('lendo', async () => {
      const previa = await prepararPrevia(await lerArquivo(arquivo))
      const jogadores = await repos.jogadores.listar()
      // A que pode não ser o negócio já digitado vem desmarcada.
      const aceitas = [...previa.propostas, ...previa.propostasDaVolta].filter((p) => previa.ligacoes[p.id]?.certa !== false)
      setEscolhas({ transferenciasAceitas: aceitas.map((p) => p.id), arquivarPosteriores: false })
      setAberta({
        previa,
        moeda: await obterMoeda(),
        corrigidos: new Map(jogadores.flatMap((j) => (j.nomeCorrigido ? [[j.id, j.nomeCorrigido] as const] : []))),
      })
    })

  const secao = useRef<HTMLDivElement>(null)
  useAtenderImportacao((arquivo) => {
    // O resultado aparece aqui, no pé da página.
    secao.current?.scrollIntoView?.({ block: 'center' })
    if (arquivo) void ler(arquivo)
    else seletor.current?.click()
  })

  const confirmar = ({ previa }: Aberta) =>
    executar('gravando', async () => {
      const { copiaNaPasta, arquivou, alertas } = await aplicar(previa, escolhas)
      setAberta(null)
      setImportacoes((n) => n + 1)
      setAviso(
        `Save de ${dataCurta(previa.arquivo.dados.dataCarreira)} importado.` +
          (arquivou ? ' O que veio depois foi arquivado, e a cópia de antes está pronta para baixar.' : '') +
          COPIA[copiaNaPasta],
      )
      setAlertas(alertas)
    })

  // Num efeito, para o painel já ter devolvido o foco.
  useEffect(() => {
    if (importacoes > 0) aoImportar?.()
  }, [importacoes, aoImportar])

  function escolher(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0]
    // Permite escolher o mesmo arquivo outra vez.
    evento.target.value = ''
    if (arquivo) void ler(arquivo)
  }

  // O arquivo pode ser solto em qualquer lugar da página; sem isto, o navegador sairia do site para abri-lo.
  const aoSoltar = useRef<(arquivo: File) => void>(undefined)
  const bloqueado = aberta !== null
  useEffect(() => {
    aoSoltar.current = bloqueado ? undefined : (arquivo) => void ler(arquivo)
  })
  useEffect(() => {
    const temArquivo = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const sobre = (e: DragEvent) => {
      if (!temArquivo(e)) return
      e.preventDefault()
      setArrastando(aoSoltar.current !== undefined)
    }
    // Só quando sai da janela; passar de um elemento a outro também dispara.
    const saiu = (e: DragEvent) => e.relatedTarget === null && setArrastando(false)
    const soltou = (e: DragEvent) => {
      if (!temArquivo(e)) return
      e.preventDefault()
      setArrastando(false)
      const arquivo = e.dataTransfer?.files[0]
      if (arquivo) aoSoltar.current?.(arquivo)
    }
    window.addEventListener('dragover', sobre)
    window.addEventListener('dragleave', saiu)
    window.addEventListener('drop', soltou)
    return () => {
      window.removeEventListener('dragover', sobre)
      window.removeEventListener('dragleave', saiu)
      window.removeEventListener('drop', soltou)
    }
  }, [])

  const fechar = () => {
    if (ocupado.current) return
    setAberta(null)
    setErro('')
  }
  const falha = (erro || erroDeLeitura) && (
    <p className="importar-erro" role="alert">
      {erro || mensagemDe(erroDeLeitura)}
    </p>
  )

  return (
    <div ref={secao} className={arrastando ? 'importar importar-soltar' : 'importar'}>
      {ultima && <p>Última importação: carreira em {dataCurta(ultima.dataCarreira)}.</p>}
      {ultima === null && (
        <p>
          Abra o leitor no computador do jogo: ele copia o save e gera um arquivo que começa com “tenerife-”. Escolha
          esse arquivo aqui ou arraste-o para a página.
        </p>
      )}
      <div className="importar-acoes">
        <Botao
          tipo={ultima === null ? 'principal' : 'comum'}
          ocupado={situacao !== 'parado'}
          onClick={() => seletor.current?.click()}
        >
          Importar save
        </Botao>
        {copias?.map((copia) => (
          <Botao
            key={copia.em}
            onClick={() =>
              baixar(new Blob([copia.texto], { type: 'application/json' }), baixavel(new Date(copia.em), 'antes-de-voltar'))
            }
          >
            Baixar dados de antes da volta de {quando(copia.em)}
          </Botao>
        ))}
        <input ref={seletor} type="file" accept=".gz" aria-label="Arquivo do save" hidden onChange={escolher} />
      </div>
      <EscolhaDaPasta />
      <p role="status">{situacao === 'lendo' ? 'Lendo o arquivo…' : aviso}</p>
      {alertas > 0 && (
        <p>
          {alertas === 1 ? 'Uma transferência registrada gerou um alerta' : `As transferências registradas geraram ${alertas} alertas`}{' '}
          da filosofia do clube. Nada foi bloqueado. <a href="#/mercado/negociacoes">Ver os alertas</a>
        </p>
      )}
      {!aberta && falha}

      {aberta && (
        <Painel
          titulo="Conferir importação"
          aoFechar={fechar}
          rodape={
            <>
              <Botao tipo="principal" ocupado={situacao !== 'parado'} onClick={() => void confirmar(aberta)}>
                {situacao === 'gravando' ? 'Importando…' : 'Importar'}
              </Botao>
              <Botao ocupado={situacao !== 'parado'} onClick={fechar}>
                Cancelar
              </Botao>
            </>
          }
        >
          {falha}
          <Previa {...aberta} escolhas={escolhas} aoMudar={setEscolhas} />
        </Painel>
      )}
    </div>
  )
}
