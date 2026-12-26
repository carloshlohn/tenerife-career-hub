import { beforeEach, expect, test } from 'vitest'
import paginaInicial from '../../index.html?raw'
import { escolherTema, temaEscolhido } from './tema'

beforeEach(() => escolherTema('automatico'))

test('guarda a escolha e volta ao automático', () => {
  expect(temaEscolhido()).toBe('automatico')
  escolherTema('noturno')
  expect(temaEscolhido()).toBe('noturno')
  expect(localStorage.getItem('tema')).toBe('noturno')
  escolherTema('automatico')
  expect(localStorage.getItem('tema')).toBeNull()
  expect(document.documentElement).not.toHaveAttribute('data-tema')
})

test('o index.html aplica o tema guardado antes de carregar o site, e ignora valor estranho', () => {
  const trecho = /<script>([\s\S]*?)<\/script>/.exec(paginaInicial)![1]!
  const abrirCom = (valor: string) => {
    delete document.documentElement.dataset.tema
    localStorage.setItem('tema', valor)
    new Function(trecho)()
    return temaEscolhido()
  }
  expect(abrirCom('noturno')).toBe('noturno')
  expect(abrirCom('claro')).toBe('claro')
  expect(abrirCom('xyz')).toBe('automatico')
})
