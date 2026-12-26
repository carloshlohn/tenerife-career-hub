"""Grava o arquivo de importação: gzip com o cabeçalho na primeira linha e os dados na segunda."""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def _json(valor: Any) -> bytes:
    return json.dumps(valor, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf-8")


def gravar(dados: dict[str, Any], destino: Path) -> Path:
    """Grava `dados` na pasta `destino` e devolve o caminho. Se falhar, não sobra arquivo pela metade."""
    corpo = _json(dados)
    cabecalho = _json({
        "formato": "tenerife-save",
        "versao": 2,
        "edicao": "FC27",
        "geradoEm": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "sha256": hashlib.sha256(corpo).hexdigest(),
    })
    conteudo = gzip.compress(cabecalho + b"\n" + corpo)
    destino.mkdir(parents=True, exist_ok=True)
    caminho = destino / f"tenerife-{dados['dataCarreira']}.json.gz"
    descritor, temporario = tempfile.mkstemp(suffix=".parcial", dir=destino)
    try:
        with os.fdopen(descritor, "wb") as saida:
            saida.write(conteudo)
        os.replace(temporario, caminho)
    finally:
        Path(temporario).unlink(missing_ok=True)
    return caminho
