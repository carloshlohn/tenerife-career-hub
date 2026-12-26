import { comMaiuscula, diaPorExtenso } from '../../dominio/datas'
import { NOME_DO_RESULTADO, resultadoDe, type Jogado } from '../../dominio/mar'
import { Painel } from '../../ui/Painel'
import { autoresDosGols } from './dadosHoje'
import { Placar } from './Placar'

/** Um jogo encerrado, aberto pela linha do mar. */
export function JogoAberto({ jogo, nomes, aoFechar }: { jogo: Jogado; nomes: Map<string, string>; aoFechar: () => void }) {
  return (
    <Painel titulo={comMaiuscula(NOME_DO_RESULTADO[resultadoDe(jogo)])} aoFechar={aoFechar}>
      <div className="jogo-aberto">
        <Placar jogo={jogo} />
        <dl>
          <div><dt>Quando</dt><dd>{jogo.data ? comMaiuscula(diaPorExtenso(jogo.data)) : 'não informado'}</dd></div>
          <div><dt>Onde</dt><dd>{jogo.mando === 'casa' ? 'Em casa' : 'Fora'}</dd></div>
          <div><dt>Competição</dt><dd>{jogo.competicao}</dd></div>
          {jogo.golsPro > 0 && (
            <div><dt>Gols do Tenerife</dt><dd>{autoresDosGols(jogo, nomes) ?? 'não informado'}</dd></div>
          )}
        </dl>
      </div>
    </Painel>
  )
}
