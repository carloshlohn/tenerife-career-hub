"""Transforma uma cópia do save do FC 27 nos dados (DadosSave) do arquivo de importação."""
from __future__ import annotations

import json
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .clube import ler_contas, ler_lesoes, ler_negocios
from .estatisticas import MAXIMO_AVISOS, ler_estatisticas, ler_financas, ler_proximos_jogos
from .vendor import fc27_save
from .vendor.fc27_db import find_table, parse_dbs
from .vendor.game_data import VERIFIED_TEAM_OVERRIDES
from .vendor.resources import resource_path
from .vendor.storage import read_shared

CLUBE_ID = 260
# Na tabela de carreira e nos vínculos, o ID de clube é o ID real mais 1. Em DyYs o ID do jogador é direto.
DESLOCAMENTO_ID = 1
CLUBE_BRUTO = CLUBE_ID + DESLOCAMENTO_ID
ACADEMIA = "Academia"

ATRIBUTOS = (
    "acceleration", "sprint_speed", "agility", "balance", "jumping", "strength", "stamina", "aggression",
    "interceptions", "attacking_position", "reactions", "vision", "composure", "ball_control", "crossing",
    "curve", "defensive_awareness", "dribbling", "finishing", "free_kick_accuracy", "heading_accuracy",
    "long_passing", "long_shots", "penalties", "short_passing", "shot_power", "sliding_tackle",
    "standing_tackle", "volleys", "gk_diving", "gk_handling", "gk_kicking", "gk_positioning", "gk_reflexes",
)
COLUNAS = (
    "id", "nome", "nascimento", "genero", "aposentado", "nacionalidadeId", "posicoes", "overall", "potencial",
    "atributos", "playstyles", "playstylesPlus", "pe", "altura", "salario", "clausula", "contratoAte",
    "clubeId", "clube", "liga", "donoId",
)

CAMPO_OVERALL_DYYS = "VvuV"
GENEROS = {"MEN": "M", "WOMEN": "F"}
PES = {"right": "direito", "left": "esquerdo"}
POSICOES_DE_BANCO = {"SUB", "RES"}
# O Scoutlas renomeia os times de agentes livres e a base: os IDs não são do save e não são clubes.
TIMES_SEM_CLUBE = set(fc27_save.LEGACY_FREE_AGENT_TEAM_IDS.values())
LIGAS_DE_SELECOES = {77, 79, 2135, 2137}


class SaveNaoSuportado(Exception):
    """O arquivo não é um save de carreira do FC 27 com o CD Tenerife que o leitor saiba ler."""


def copiar_save(original: Path, destino: Path) -> Path:
    """Copia o save `original` para o diretório `destino` e devolve a cópia."""
    if destino.resolve() == original.parent.resolve():
        raise ValueError("A cópia não pode ficar na pasta do jogo.")
    destino.mkdir(parents=True, exist_ok=True)
    copia = destino / original.name
    # read_shared não impede o jogo de substituir o arquivo enquanto ele é lido (Windows).
    copia.write_bytes(read_shared(original))
    return copia


def ler_clube(copia: Path) -> int:
    """ID bruto do clube da carreira, sem decodificar os jogadores."""
    try:
        conteudo = fc27_save.load_payload_bytes(copia.read_bytes())
        clube = fc27_save.managed_club_raw_id(parse_dbs(conteudo)) if conteudo else None
    except Exception as erro:  # qualquer falha ao interpretar é estrutura desconhecida
        raise SaveNaoSuportado(f"Não foi possível ler o save {copia.name}: {erro!r}") from erro
    if clube is None:
        raise SaveNaoSuportado(f"Não foi possível ler o save {copia.name}: o leitor não conhece este formato.")
    return clube


def conferir_clube(copia: Path) -> None:
    """Recusa o save de outro clube antes da leitura completa, que procura os nomes no jogo."""
    validar_clube(ler_clube(copia))


def escolher_save(pasta: Path, destino: Path) -> tuple[Path, int]:
    """Copia para `destino` o save mais novo de `pasta` que é do Tenerife.

    Devolve a cópia e quantos saves mais novos foram pulados por serem de outro clube. Um save ilegível
    também é pulado, com aviso, porque pode haver um mais antigo que sirva.
    """
    if destino.resolve().is_relative_to(pasta.resolve()):
        raise ValueError("A cópia não pode ficar dentro da pasta do jogo.")
    saves = sorted((arquivo for arquivo in pasta.glob("CmMgrC*") if arquivo.is_file()),
                   key=lambda arquivo: arquivo.stat().st_mtime_ns, reverse=True)
    outros_clubes = 0
    for original in saves:
        try:
            copia = copiar_save(original, destino)
            clube = ler_clube(copia)
        except (SaveNaoSuportado, OSError) as erro:
            print(f"Aviso: pulei o save {original.name}, que não consegui ler ({erro}).", file=sys.stderr)
            (destino / original.name).unlink(missing_ok=True)
            continue
        if clube == CLUBE_BRUTO:
            return copia, outros_clubes
        outros_clubes += 1
        copia.unlink()
    raise SaveNaoSuportado(
        f"Nenhum save do CD Tenerife que o leitor consiga ler em {pasta}. "
        "Para indicar o arquivo, use --save.")


def validar_clube(clube_bruto: int | None) -> None:
    if clube_bruto != CLUBE_BRUTO:
        raise SaveNaoSuportado("Este save não é de uma carreira com o CD Tenerife.")


def _campos_dyys() -> dict[str, str]:
    """atributo -> código do campo. DyYs usa os mesmos códigos da tabela de jogadores."""
    manifesto = json.loads(resource_path("schemas", "fc27_fields.json").read_text(encoding="utf-8"))
    return {spec["name"]: codigo for codigo, spec in manifesto["players"].items() if spec.get("name") in ATRIBUTOS}


def ler_inicio_temporada(tabela: Any, elenco_ids: set[int]) -> list[dict[str, Any]]:
    """Overall e atributos do elenco no começo da temporada (DyYs). Zero significa sem dado."""
    campos = _campos_dyys()

    def valor(linha: Any, campo: str) -> int | None:
        return (tabela.get(linha, campo) or None) if campo in tabela.fields else None

    inicios = []
    for _, linha in tabela.active():
        jogador = tabela.get(linha, "ykFq")
        overall = valor(linha, CAMPO_OVERALL_DYYS)
        if jogador not in elenco_ids or overall is None:
            continue
        atributos = {atributo: valor(linha, campos[atributo]) for atributo in ATRIBUTOS}
        inicios.append({"id": jogador, "overall": overall, "atributos": atributos})
    return inicios


def _e_selecao(vinculo: dict[str, Any]) -> bool:
    # A liga 77 também reúne clubes de verdade ("Rest of World Men"), como Dynamo Kyiv e Panathinaikos.
    nome = vinculo.get("league_name") or ""
    return vinculo.get("league_key") in LIGAS_DE_SELECOES and not nome.startswith("Rest of World")


def _clube_do_jogador(vinculos: list[dict[str, Any]]) -> dict[str, Any] | None:
    # A ordem entre seleção e clube depende do save. Quem está nos agentes livres não tem clube.
    if any(vinculo["team_id"] in TIMES_SEM_CLUBE for vinculo in vinculos):
        return None
    return next((vinculo for vinculo in vinculos if not _e_selecao(vinculo)), None)


def _genero(vinculos: list[dict[str, Any]]) -> str | None:
    if not vinculos:
        return None
    # Agentes livres chegam sem gênero: o Scoutlas renomeia o time depois de classificar o vínculo.
    fixo = VERIFIED_TEAM_OVERRIDES.get(vinculos[0]["team_id"], {})
    return GENEROS.get(fixo.get("gender") or vinculos[0].get("gender"))


def converter_jogador(jogador: dict[str, Any]) -> dict[str, Any]:
    """Um jogador decodificado pelo Scoutlas no formato JogadorSave."""
    campos, vinculos = jogador["fields"], jogador["links"]
    clube = _clube_do_jogador(vinculos)
    academia = bool(clube) and clube["team_id"] == fc27_save.LEGACY_YOUTH_POOL_TEAM_ID
    if academia:
        clube = None
    dono = campos.get("parent_club_id")
    posicoes = [campos.get(f"preferred_position_{i}_label") for i in range(1, 5)]
    return {
        "id": jogador["player_id"],
        "nome": jogador["display_name"] if jogador.get("name_status") == "VERIFIED" else None,
        "nascimento": campos.get("birthdate"),
        "genero": _genero(vinculos),
        "aposentado": bool(campos.get("is_retiring")),
        "nacionalidadeId": campos.get("nationality_id"),
        "posicoes": [posicao for posicao in posicoes if posicao and posicao not in POSICOES_DE_BANCO],
        "overall": campos.get("overall_rating"),
        "potencial": campos.get("potential"),
        "atributos": {atributo: campos.get(atributo) for atributo in ATRIBUTOS},
        "playstyles": [item["name"] for item in campos.get("playstyles") or [] if item.get("name")],
        "playstylesPlus": [item["name"] for item in campos.get("playstyles_plus") or [] if item.get("name")],
        "pe": PES.get(campos.get("preferred_foot")),
        "altura": campos.get("height_cm"),
        "salario": campos.get("weekly_wage") or None,
        "clausula": campos.get("release_clause") or None,
        "contratoAte": campos.get("contract_end_year") or None,
        "clubeId": clube["team_id"] - DESLOCAMENTO_ID if clube else None,
        "clube": ACADEMIA if academia else clube.get("team_name") if clube else None,
        "liga": clube.get("league_name") if clube else None,
        "donoId": dono - DESLOCAMENTO_ID if dono else None,
    }


def ler_numeros(tabela: Any, elenco_ids: set[int]) -> list[dict[str, int]]:
    """Número da camisa do elenco (RrqT.JFiY, gravado menos 1). Sem a tabela ou o campo, lista vazia."""
    if tabela is None or not {"mCXg", "ykFq", "JFiY"} <= set(tabela.fields):
        return []
    numeros = {}
    for _, linha in tabela.active():
        jogador = tabela.get(linha, "ykFq") - DESLOCAMENTO_ID
        numero = tabela.get(linha, "JFiY") + 1
        if tabela.get(linha, "mCXg") == CLUBE_BRUTO and jogador in elenco_ids and 1 <= numero <= 99:
            numeros[jogador] = numero
    return [{"id": jogador, "numero": numero} for jogador, numero in sorted(numeros.items())]


def _estatisticas(save: dict[str, Any]) -> dict[str, Any]:
    """Partidas e classificação. Se a área não for reconhecida, saem vazias e a leitura continua."""
    try:
        lidas = ler_estatisticas(save["payload"], save["dbs"], CLUBE_ID, save["teams"])
    except Exception as erro:  # nenhuma falha nas estatísticas pode impedir a leitura dos jogadores
        print("Aviso: não reconheci as estatísticas deste save; o arquivo sai sem partidas e sem "
              f"classificação ({erro}).", file=sys.stderr)
        return {"partidas": [], "classificacao": [], "incompletos": [], "estatisticasLidas": False,
                "jogosNaoLidos": getattr(erro, "nao_lidos", []),
                "avisos": ["Não reconheci as estatísticas deste save: ele veio sem partidas e sem classificação."]}
    for aviso in lidas.avisos:
        print(f"Aviso: {aviso}", file=sys.stderr)
    return {"partidas": lidas.partidas, "classificacao": lidas.classificacao, "incompletos": lidas.incompletos,
            "jogosNaoLidos": lidas.nao_lidos, "estatisticasLidas": True,
            "avisos": list(lidas.avisos)}


def _avisar(avisos: list[str], aviso: str) -> None:
    if len(avisos) >= MAXIMO_AVISOS:        # abre lugar sem tirar o aviso anterior, que também é de uma área
        del avisos[MAXIMO_AVISOS - 2]
    avisos.append(aviso)


def _financas(save: dict[str, Any], avisos: list[str]) -> dict[str, int | None]:
    """Verbas do clube. Se o bloco não for reconhecido, saem nulas e a leitura continua."""
    try:
        lidas = ler_financas(save["payload"], CLUBE_ID)
    except Exception as erro:
        print(f"Aviso: não reconheci o orçamento deste save; o arquivo sai sem as verbas ({erro}).",
              file=sys.stderr)
        _avisar(avisos, "Não reconheci o orçamento deste save: ele veio sem as verbas.")
        return {"verba": None, "verbaInicial": None, "verbaSalarial": None}
    return {"verba": lidas.verba, "verbaInicial": lidas.verba_inicial, "verbaSalarial": lidas.verba_salarial}


def _clube(save: dict[str, Any], jogadores: list[dict[str, Any]], elenco: set[int],
           avisos: list[str]) -> dict[str, Any]:
    """Calendário, contas, lesões, negócios e propostas.

    Null quer dizer que a área não foi reconhecida; lista vazia, que foi lida e não tem nada.
    """
    payload, nomes, hoje = save["payload"], save["teams"], save["calendar"]["date"]
    falhas = []

    def tentar(area: str, leitura: Callable[[], Any], vazio: Any = None) -> Any:
        try:
            return leitura()
        except Exception as erro:  # uma área desconhecida não pode impedir a leitura das outras
            print(f"Aviso: não reconheci {area} deste save ({erro}).", file=sys.stderr)
            falhas.append(area)
            return vazio

    por_id = {jogador["id"]: jogador for jogador in jogadores}
    negocios, propostas = tentar(
        "as transferências", lambda: ler_negocios(payload, CLUBE_ID, por_id, nomes, hoje), (None, None))
    dados = {
        "proximosJogos": tentar("o calendário", lambda: ler_proximos_jogos(payload, CLUBE_ID, nomes, hoje)),
        "contas": tentar("as contas do clube", lambda: ler_contas(payload)),
        "lesoes": tentar("as lesões", lambda: ler_lesoes(payload, elenco, hoje)),
        "negocios": negocios, "propostas": propostas,
    }
    if falhas:
        _avisar(avisos, f"Não reconheci neste save: {', '.join(falhas)}.")
    return dados


def _montar(save: dict[str, Any]) -> dict[str, Any]:
    """Save decodificado pelo Scoutlas no formato DadosSave."""
    validar_clube(save["managed_club_raw_id"])
    data_carreira = save["calendar"]["date"]
    if data_carreira is None:
        raise SaveNaoSuportado("Não foi possível ler a data da carreira no save.")

    dbs = save["dbs"]
    elenco = {jogador["player_id"] for jogador in save["players"]
              if any(vinculo["team_id"] == CLUBE_BRUTO for vinculo in jogador["links"])}
    jogadores = [converter_jogador(jogador) for jogador in save["players"]]
    # A tabela de atributos na temporada pode faltar; a lista fica vazia.
    inicio = find_table(dbs, "DyYs")
    estatisticas = _estatisticas(save)
    return {
        "dataCarreira": data_carreira,
        "clubeId": CLUBE_ID,
        "colunas": list(COLUNAS),
        "linhas": [[jogador[coluna] for coluna in COLUNAS] for jogador in jogadores],
        "elencoIds": sorted(elenco),
        "numeros": ler_numeros(find_table(dbs, "RrqT"), elenco),
        "inicioTemporada": ler_inicio_temporada(inicio, elenco) if inicio else [],
        **estatisticas,
        **_financas(save, estatisticas["avisos"]),
        **_clube(save, jogadores, elenco, estatisticas["avisos"]),
    }


def extrair(caminho_copia: Path) -> dict[str, Any]:
    """Lê uma cópia do save (veja `copiar_save`) e devolve os dados no formato DadosSave."""
    bruto = Path(caminho_copia).read_bytes()
    try:
        return _montar(fc27_save.decode_fc27_save(bruto))
    except SaveNaoSuportado:
        raise
    except Exception as erro:  # campo, tabela ou formato que o leitor não conhece
        raise SaveNaoSuportado(
            f"Não foi possível ler o save: o leitor não conhece este formato ({erro!r}).") from erro
