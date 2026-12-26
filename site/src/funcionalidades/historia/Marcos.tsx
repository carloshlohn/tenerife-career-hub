import { diaEMes } from '../../dominio/datas'
import { MARCOS } from '../../dominio/marcos'
import { Rotulo } from '../../ui/Rotulo'

/** A história real do clube, do mais antigo ao mais novo. */
export function Marcos() {
  return (
    <ol className="marcos">
      {MARCOS.map((m) => (
        <li key={m.data + m.titulo}>
          <p className="marcos-data">
            <strong className="placar-numero">{m.data.slice(0, 4)}</strong>
            {m.data.length > 4 && <span>{diaEMes(m.data)}</span>}
          </p>
          <div>
            <h3>{m.titulo}</h3>
            <p>{m.texto}</p>
            <p className="marcos-origem">
              <Rotulo natureza="real" entrada="manual" />
              <a href={m.fonte.url} target="_blank" rel="noreferrer">
                Ver fonte<span className="so-leitor"> de {m.titulo}</span>: {m.fonte.nome}
              </a>
            </p>
          </div>
        </li>
      ))}
    </ol>
  )
}
