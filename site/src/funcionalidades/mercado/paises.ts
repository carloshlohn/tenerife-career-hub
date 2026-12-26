// Código da nacionalidade no save para o nome do país. Conferido com jogadores conhecidos de cada um.
// Código fora da lista aparece como "não informado".
const NOMES = `1 Albânia|2 Andorra|3 Armênia|4 Áustria|5 Azerbaijão|6 Belarus|7 Bélgica|8 Bósnia e Herzegovina|9 Bulgária
10 Croácia|11 Chipre|12 Tchéquia|13 Dinamarca|14 Inglaterra|15 Montenegro|16 Ilhas Faroé|17 Finlândia|18 França
19 Macedônia do Norte|20 Geórgia|21 Alemanha|22 Grécia|23 Hungria|24 Islândia|25 Irlanda|26 Israel|27 Itália|28 Letônia
29 Liechtenstein|30 Lituânia|31 Luxemburgo|32 Malta|33 Moldávia|34 Países Baixos|35 Irlanda do Norte|36 Noruega|37 Polônia
38 Portugal|39 Romênia|40 Rússia|42 Escócia|43 Eslováquia|44 Eslovênia|45 Espanha|46 Suécia|47 Suíça|48 Turquia|49 Ucrânia
50 País de Gales|51 Sérvia|52 Argentina|53 Bolívia|54 Brasil|55 Chile|56 Colômbia|57 Equador|58 Paraguai|59 Peru|60 Uruguai
61 Venezuela|70 Canadá|72 Costa Rica|76 El Salvador|78 Guatemala|80 Haiti|81 Honduras|82 Jamaica|83 México|85 Curaçao
87 Panamá|92 Suriname|93 Trinidad e Tobago|95 Estados Unidos|97 Argélia|98 Angola|99 Benim|101 Burkina Faso|103 Camarões
104 Cabo Verde|105 República Centro-Africana|107 Congo|108 Costa do Marfim|110 RD Congo|111 Egito|112 Guiné Equatorial
115 Gabão|116 Gâmbia|117 Gana|118 Guiné|119 Guiné-Bissau|120 Quênia|122 Libéria|124 Madagascar|125 Malaui|126 Mali
127 Mauritânia|129 Marrocos|130 Moçambique|133 Nigéria|136 Senegal|138 Serra Leoa|140 África do Sul|143 Tanzânia|144 Togo
145 Tunísia|146 Uganda|147 Zâmbia|148 Zimbábue|155 China|158 Hong Kong|159 Índia|160 Indonésia|161 Irã|162 Iraque|163 Japão
164 Jordânia|167 Coreia do Sul|171 Líbano|180 Palestina|181 Filipinas|183 Arábia Saudita|186 Síria|188 Tailândia
190 Emirados Árabes Unidos|191 Uzbequistão|195 Austrália|198 Nova Zelândia|207 República Dominicana|208 Estônia|214 Comores
219 Kosovo`

export const PAISES: ReadonlyMap<number, string> = new Map(
  NOMES.split(/[|\n]/).map((item) => {
    const espaco = item.indexOf(' ')
    return [Number(item.slice(0, espaco)), item.slice(espaco + 1)]
  }),
)
