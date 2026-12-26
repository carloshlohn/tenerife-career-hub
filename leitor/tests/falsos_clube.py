"""Construtor das seções inventadas de contas (mnft), lesões (mtif) e propostas (mfrt)."""
import struct

from falsos_estatisticas import _secao
from tenerife_leitor.clube import POSICAO_DOS_TOTAIS

LIVRO_VAZIO = struct.pack("<IIIIB", 0, 0, 0xFFFFFFFF, 0, 0xFF)


def corpo_das_contas(lancamentos, anteriores=None, vendas=(), totais_zerados=False):
    """`lancamentos` é [(AAAAMMDD, código, valor, receita)] em ordem; o livro só guarda os 20 últimos.

    `anteriores` é {código: valor} do que já saiu do livro, e `vendas`, os negócios lançados: [(data, valor, outro clube, jogador)].
    """
    totais = dict(anteriores or {})
    livro = [LIVRO_VAZIO] * 20
    for i, (quando, codigo, valor, receita) in enumerate(lancamentos):
        if codigo in POSICAO_DOS_TOTAIS:
            totais[codigo] = totais.get(codigo, 0) + valor
        livro[i % 20] = struct.pack("<IIIIB", i % 20, valor, codigo, quando, receita)
    corpo = bytearray(191)
    struct.pack_into("<BIB", corpo, 0, 1, len(lancamentos) % 20, 1)
    corpo[190] = 1
    for codigo, valor in (() if totais_zerados else totais.items()):
        struct.pack_into("<Q", corpo, POSICAO_DOS_TOTAIS[codigo], valor)
    fim = b"".join(b"\x01" + struct.pack("<IIIII", *venda, 0xFFFFFFFF) + b"\x00" for venda in vendas)
    return bytes(corpo) + b"".join(livro) + fim


def contas(*args, **outros):
    return _secao(b"mnft", corpo_das_contas(*args, **outros))


def condicao(registros, lesoes=()):
    """`registros` é [(jogador, condição, gravidade, tipo, retorno)]; `lesoes`, [(jogador, gravidade, tipo, início)]."""
    corpo = struct.pack("<BIBBI", 1, 1, 0, 1, len(registros))
    for jogador, valor, gravidade, tipo, retorno in registros:
        corpo += struct.pack("<BIIBBBBIBBB", 1, jogador, 0xFFFFFFFF, valor, gravidade, 0, tipo, retorno, 0, 0, 0)
    corpo += struct.pack("<BI", 1, len(lesoes))
    for jogador, gravidade, tipo, inicio in lesoes:
        corpo += struct.pack("<BIBBIBB", 1, jogador, gravidade, tipo, inicio, 5, 9)
    return _secao(b"mtif", corpo)


def proposta(jogador, comprador, vendedor, valor, quando, do_usuario=True):
    n = (jogador + 1) | (comprador + 1) << 19 | (vendedor + 1) << 37 | valor << 88
    if do_usuario:
        n |= 0b10 << 118 | 0x80 << 120 | quando * 25 << 528
        return b"\x01" + n.to_bytes(92, "little")
    n |= 0b01 << 118 | 0x40 << 144 | 0xC0 << 176 | quando * 25 << 199
    return b"\x01" + n.to_bytes(31, "little")


def propostas(*registros, hoje=20260820, sobra=20):
    """A data da carreira fica no cabeçalho da seção."""
    return _secao(b"mfrt", bytes(41) + struct.pack("<I", hoje) + b"\x01" + b"".join(registros) + bytes(sobra))
