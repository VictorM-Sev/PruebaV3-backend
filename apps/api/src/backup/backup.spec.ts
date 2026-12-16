import { writeFile } from 'node:fs/promises';

import { Almacen, claveDe, comprobar, conexion, esperaHasta, respaldar } from './backup';

const AHORA = new Date('2026-12-21T06:00:00Z');
const haceDias = (dias: number) => claveDe(new Date(AHORA.getTime() - dias * 86_400_000));

function enMemoria(...iniciales: string[]) {
  const claves = new Set(iniciales);
  const almacen: Almacen = {
    listar: async (prefijo) => [...claves].filter((c) => c.startsWith(prefijo)),
    subir: async (clave) => void claves.add(clave),
    descargar: async () => undefined,
    borrar: async (clave) => void claves.delete(clave),
  };
  return { almacen, claves };
}

const volcado = async (_url: string, archivo: string) => writeFile(archivo, 'datos');
const base = { databaseUrl: 'postgresql://u:p@host/db', dias: 30, ahora: AHORA };

describe('Respaldos', () => {
  it('sube el respaldo y borra solo los de más de 30 días', async () => {
    const ajeno = 'respaldos/notas.txt';
    const { almacen, claves } = enMemoria(haceDias(31), haceDias(29), ajeno);

    await respaldar({ ...base, almacen, volcado });

    expect([...claves].sort()).toEqual([ajeno, haceDias(29), haceDias(0)].sort());
  });

  it('no borra nada si el volcado falla', async () => {
    const { almacen, claves } = enMemoria(haceDias(90));
    const roto = async () => {
      throw new Error('pg_dump falló');
    };

    await expect(respaldar({ ...base, almacen, volcado: roto })).rejects.toThrow('pg_dump falló');
    expect([...claves]).toEqual([haceDias(90)]);
  });

  it('no sube un volcado vacío', async () => {
    const { almacen, claves } = enMemoria();
    const vacio = async (_url: string, archivo: string) => writeFile(archivo, '');

    await expect(respaldar({ ...base, almacen, volcado: vacio })).rejects.toThrow('vacío');
    expect(claves.size).toBe(0);
  });

  it('comprobar acepta uno reciente y falla si falta o está viejo', async () => {
    await expect(comprobar(enMemoria(haceDias(1)).almacen, AHORA)).resolves.toBe(haceDias(1));
    await expect(comprobar(enMemoria(haceDias(2)).almacen, AHORA)).rejects.toThrow('48 h');
    await expect(comprobar(enMemoria().almacen, AHORA)).rejects.toThrow('No hay');
  });

  it('quita la clave y el ?schema= de la URL que recibe pg_dump', () => {
    const { url, env } = conexion('postgresql://sigce:s%40creta@db:5432/sigce?schema=public');

    expect(url).toBe('postgresql://sigce@db:5432/sigce');
    expect(env.PGPASSWORD).toBe('s@creta');
  });

  it('programa la siguiente ejecución a la hora indicada', () => {
    expect(esperaHasta(6, new Date('2026-12-21T05:00:00Z'))).toBe(3_600_000);
    expect(esperaHasta(6, AHORA)).toBe(86_400_000);
  });
});
