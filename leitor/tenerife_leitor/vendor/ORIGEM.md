# Origem do código em vendor/

Copiado do Scoutlas (https://github.com/Kyroper/scoutlas), licença MIT (ver `LICENSE`),
commit `48292d4f6506ec217e60de253a749b25b0ed0339`.

De `src/scoutlas/`: `fc27_save.py`, `fc27_db.py`, `fc27_container.py`, `container.py`,
`game_data.py`, `game_names.py`, `identity.py`, `schema.py`, `storage.py`, `errors.py`,
`semantic.py` e `resources.py` (os dois últimos são importados pelos anteriores).

De `schemas/`: `fc26_fields.json`, `fc26_structural.json`, `fc27_fields.json`,
`fc27_layout.json` e `fc27_structural.json`, em `vendor/schemas/`.

## Alterações

1. `resources.py`, em `resource_path`: fora do PyInstaller, a raiz dos recursos passou de
   `Path(__file__).resolve().parents[2]` para `Path(__file__).resolve().parent`, porque os
   esquemas ficam em `vendor/schemas/`.
2. `fc27_save.py`, em `_squads_dc_names`: o original lia o `Squads*` direto de
   `%LOCALAPPDATA%\EA SPORTS FC 27\settings`. Agora lê somente a pasta da variável de módulo
   `SQUADS_DIR` (acrescentada antes de `_SQUADS_DC_CACHE`), onde o leitor põe uma cópia. Sem a
   variável, não lê nada.

`__init__.py` é nosso. Nenhum import foi alterado.
