# Conferência do leitor

## Já conferido (25/12/2026)

Contra telas do jogo, num save do PSG com oito partidas:

- jogos, gols, assistências e jogos sem sofrer gol de nove jogadores;
- notas médias por competição de um deles (Torneio Champions, UEFA Super Cup e Ligue 1);
- classificação da Ligue 1 (jogos, vitórias, empates, derrotas, gols e pontos). Em empate de pontos,
  saldo e gols, o jogo usa um critério desconhecido e a ordem pode variar.

Contra a tela de finanças do Tenerife (1º/7/2026): orçamento de transferências atual e inicial
(exibidos em "$") e verba semanal de salários (que é a verba dividida por 52).

## Pendente

| Item | Como conferir |
|---|---|
| Execução no Windows | Rodar `tenerife-leitor` (ou `python -m tenerife_leitor` nesta pasta) e anotar o tempo |
| Nomes vindos do jogo instalado | Comparar com o elenco; se vierem poucos, usar `--pasta-jogo "<pasta do FC 27>"` |
| Verbas depois de compras ou de mexer na divisão entre transferências e salários | Comparar as três com a tela de finanças |
| Save com mais de dez partidas | Gerar o arquivo e comparar jogos, gols, assistências e notas de 3 jogadores; repetir depois de 15 |
| Um jogador da base aparece como "Academia" | Academia |
| Atributos do início da temporada (DyYs) | Ver se continuam iguais aos de antes dos jogos; se acompanharem a evolução, a primeira foto importada passa a ser o ponto de partida |

Depois de dez partidas, a nota das mais antigas é a arredondada. Depois de quinze, o jogo não guarda
mais a data das partidas antigas de cada jogador, e o leitor as deixa de fora com um aviso: importe
antes disso para não perder nada.

Jogador com alguma partida que não pôde ser lida aparece com o total "parcial". Uma partida também é
marcada como incompleta quando os gols dos jogadores somam menos que o placar (gol contra, inclusive).

Cartões não são lidos; continuam anotados à mão no site.

Campo que não bater sai do arquivo como `null` e o site mostra "não informado".
