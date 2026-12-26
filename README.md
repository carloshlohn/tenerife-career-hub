# CD Tenerife Career Hub

Site pessoal para planejar e registrar uma carreira de treinador com o CD Tenerife no EA SPORTS FC 27 (PC): elenco e evolução, busca de contratações com o motivo, jogos, estatísticas e a história do clube.

Projeto de torcedor. Não tem vínculo com o CD Tenerife nem com a EA.

## Como usar

1. No PC com o jogo, rode o leitor (pasta `leitor`). Ele copia o save mais recente do Tenerife, lê só a cópia e grava um arquivo `tenerife-AAAA-MM-DD.json.gz` em Downloads, na pasta "Tenerife Career Hub".
2. Abra o site no Chrome ou no Edge e escolha **Importar save**.
3. Repita a cada dez jogos, ou antes disso: o save guarda só os jogos mais recentes de cada jogador.

Depois da primeira visita, o site também abre sem rede. Uma versão nova chega na visita seguinte.

Em **Hoje**, nas opções, dá para informar o nome do treinador, que a História usa nos textos, e desligar o atalho R, que abre o registro.

Sem o leitor, dá para cadastrar tudo à mão. Só a busca na base completa depende dele.

### Rodar o leitor com Python

```
cd leitor
py -m pip install .
tenerife-leitor
```

## Seus dados

Tudo fica no seu navegador. O site não tem login, não envia dados e não usa rastreamento. Faça backup em **Hoje**: limpar os dados do navegador apaga a carreira.

## Limites

- O formato do save não é público, e uma atualização do jogo pode quebrar o leitor. Nesse caso, ele para e avisa.
- Não verificamos se o contrato da EA permite ler o save. O leitor nunca altera o save nem toca no jogo aberto.
- Valor de mercado, cartões e gols de jogos não importados não vêm do save.

## Desenvolvimento

```
cd site
npm ci
npm run dev
npm test
npm run build
npm run e2e
```

`npm run e2e` abre o site construído num navegador. Na primeira vez, baixe o navegador com `npx playwright install chromium`, ou aponte a variável `CHROMIUM` para um já instalado.

## Créditos

A leitura do save usa código do [Scoutlas](https://github.com/Kyroper/scoutlas), licença MIT, em `leitor/tenerife_leitor/vendor`. Fontes Anybody, Asap e Asap Condensed, licença OFL.
