"""Dados inventados compartilhados pelos testes: tabelas e um save já decodificado."""


class TabelaFalsa:
    """Imita vendor.fc27_db.Table: campos por código e linhas ativas."""

    def __init__(self, *linhas):
        self.linhas = linhas
        self.fields = dict.fromkeys(linhas[0]) if linhas else {}

    def active(self):
        yield from enumerate(self.linhas)

    def get(self, linha, campo):
        return linha[campo]


def link(team_id, **outros):
    return dict(team_id=team_id, team_name="Clube Inventado", league_name="Liga Inventada",
                league_key=55, gender="MEN") | outros


def jogador_falso(links, player_id=900, **campos):
    fields = dict(
        birthdate="2000-01-02", nationality_id=45, preferred_position_1_label="CDM",
        preferred_position_2_label="CM", preferred_position_3_label=None, overall_rating=66,
        potential=74, preferred_foot="left", height_cm=181, weekly_wage=3000, release_clause=None,
        contract_end_year=2029, is_retiring=0, playstyles=[{"name": "Block"}],
        playstyles_plus=[{"name": "Intercept+"}], acceleration=61,
    ) | campos
    return {"player_id": player_id, "display_name": "Unknown Player", "name_status": "UNKNOWN",
            "fields": fields, "links": links}


def save_falso(**outros):
    """O que decode_fc27_save devolve, com um jogador no elenco e um fora."""
    tabelas = {"DyYs": TabelaFalsa(dict(ykFq=900, VvuV=64, SPge=58))}
    return {
        "managed_club_raw_id": 261, "calendar": {"date": "2026-09-14"}, "payload": b"",
        "teams": {261: "CD Tenerife"}, "dbs": [tabelas],
        "players": [jogador_falso([link(261)]), jogador_falso([link(1001)], player_id=950)],
    } | outros


def pasta_de_jogo(pasta):
    """Cria o mínimo que game_names.is_game_folder reconhece como o FC 27 instalado."""
    pasta.joinpath("Data", "Win32", "superbundlelayout", "installpackage_00").mkdir(parents=True)
    for arquivo in ("FC27.exe", "oo2core_9_win64.dll"):
        (pasta / arquivo).write_bytes(b"")
    return pasta
