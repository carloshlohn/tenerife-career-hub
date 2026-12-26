// Os modelos da crônica. Nenhum afirma o que não está no registro: nada de "no fim", "virada", torcida ou
// escalação. O que vem a mais é só tom. {chaves} são preenchidas em narrativa.ts:
// {placar}; {o} e {do} são o adversário com artigo; {onde} é "em casa" ou "fora de casa" (pode faltar);
// {n} e {nm}, o tamanho da sequência (feminino e masculino); {nome}, o jogador; {motivo}, a regra quebrada; {meta}; {marco}; {temporada}.
export const MODELOS = {
  'resultado.V': [
    'O Tenerife venceu {o} por {placar} {onde}.',
    'Deu Tenerife: {placar} sobre {o}, {onde}.',
    'Vitória do Tenerife {onde}, {placar} em cima {do}.',
    'O Tenerife levou a melhor sobre {o}: {placar}, {onde}.',
    '{placar} para o Tenerife diante {do}, {onde}.',
    'Dia bom para quem torce pelo Tenerife: vitória por {placar} contra {o}, {onde}.',
  ],
  'resultado.E': [
    'O Tenerife ficou no empate com {o}, {placar}, {onde}.',
    'Tudo igual entre o Tenerife e {o}: {placar}, {onde}.',
    'Terminou {placar} o duelo com {o}, {onde}.',
    'O Tenerife e {o} ficaram no {placar}, {onde}.',
    'Empate {onde}: {placar} diante {do}.',
    'Ninguém saiu na frente no placar entre o Tenerife e {o}: {placar}, {onde}.',
  ],
  'resultado.D': [
    'O Tenerife perdeu para {o} por {placar} {onde}.',
    'Derrota {onde}: {placar} para {o}.',
    '{o} levou a melhor sobre o Tenerife: {placar}, {onde}.',
    'Não foi o dia do Tenerife: {placar} para {o}, {onde}.',
    'Melhor para {o}, que fez {placar} no Tenerife, {onde}.',
    '{o} fez {placar} no Tenerife, {onde}.',
  ],
  'sequencia.V': [
    'São {n} vitórias seguidas do Tenerife.',
    'O Tenerife emendou {n} vitórias em sequência.',
    'O Tenerife embalou: {n} vitórias nos últimos {nm} jogos oficiais.',
    'A série chegou a {n} vitórias consecutivas.',
    'O Tenerife ganhou os últimos {nm} jogos oficiais.',
    'Uma atrás da outra: já são {n} vitórias seguidas.',
  ],
  'sequencia.D': [
    'São {n} derrotas seguidas do Tenerife.',
    'O Tenerife acumulou {n} derrotas em sequência.',
    'A série ruim chegou a {n} derrotas consecutivas.',
    'Os últimos {nm} jogos oficiais terminaram em derrota.',
    'Fase dura: {n} derrotas, uma atrás da outra.',
    'Sinal amarelo: o Tenerife perdeu {nm} jogos seguidos.',
  ],
  'transferencia.entrada': [
    '{nome} chegou ao Tenerife.',
    'O elenco do Tenerife ganhou {nome}.',
    'Camisa azul e branca para {nome}.',
    '{treinador} ganhou mais uma opção: {nome}.',
    'Novidade no vestiário do Tenerife: {nome}.',
    'O Tenerife acertou a chegada de {nome}.',
  ],
  'transferencia.saida': [
    '{nome} deixou o Tenerife.',
    'O Tenerife se despediu de {nome}.',
    'Saída no Tenerife: {nome}.',
    'Hora do adeus para {nome}.',
    '{treinador} perdeu uma opção no elenco: {nome}.',
    '{nome} seguiu outro caminho, longe do Heliodoro.',
  ],
  /** Saída por empréstimo: sem tom de despedida. */
  'transferencia.emprestado': [
    '{nome} deixou o Tenerife.',
    'Saída no Tenerife: {nome}.',
    '{treinador} perdeu uma opção no elenco: {nome}.',
    '{nome} seguiu outro caminho, longe do Heliodoro.',
    '{nome} vai vestir outra camisa.',
    'O elenco do Tenerife ficou sem {nome}.',
  ],
  alerta: [
    'A diretoria torceu o nariz porque {motivo}.',
    '{treinador} foi em frente apesar do aviso de que {motivo}.',
    'Nos corredores do clube, o comentário era um só: {motivo}.',
    'A diretoria deixou a ressalva por escrito: {motivo}.',
    'Houve aviso, a decisão foi mantida: {motivo}.',
    'O plano do clube levou um drible: {motivo}.',
  ],
  'meta.cumprida': [
    'Meta cumprida: {meta}. A diretoria agradece.',
    '{treinador} já pode riscar da lista a meta "{meta}".',
  ],
  'meta.naoCumprida': [
    'Ficou pelo caminho a meta "{meta}".',
    'A meta não veio: {meta}. A diretoria esperava mais.',
  ],
  marco: ['Um marco para a carreira: {marco}.', 'Para o álbum do treinador: {marco}.'],
  fimDeTemporada: ['Fim da temporada {temporada}.', 'A temporada {temporada} está encerrada.'],
} as const

export type Familia = keyof typeof MODELOS
