/**
 * Respaldo de PostgreSQL hacia un S3 externo (BKP-01).
 * Cómo restaurar: infra/runbook-restauracion.md
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const ejecutar = promisify(execFile);
const DIA_MS = 24 * 60 * 60 * 1000;
const NOMBRE = /^sigce-(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z\.dump$/;

export const PREFIJO = 'respaldos/';

/** Lo mínimo que se le pide al almacenamiento; en producción es S3. */
export interface Almacen {
  listar(prefijo: string): Promise<string[]>;
  subir(clave: string, archivo: string): Promise<void>;
  descargar(clave: string, archivo: string): Promise<void>;
  borrar(clave: string): Promise<void>;
}

export function claveDe(fecha: Date): string {
  const marca = fecha.toISOString().slice(0, 19).replace(/:/g, '');
  return `${PREFIJO}sigce-${marca}Z.dump`;
}

/** Fecha codificada en el nombre; null si el objeto no es un respaldo nuestro. */
export function fechaDe(clave: string): Date | null {
  const partes = NOMBRE.exec(clave.slice(PREFIJO.length));
  if (!clave.startsWith(PREFIJO) || !partes) {
    return null;
  }
  const [, dia, hora, minuto, segundo] = partes;
  return new Date(`${dia}T${hora}:${minuto}:${segundo}Z`);
}

/** Respaldos existentes, del más antiguo al más reciente. */
export async function respaldos(almacen: Almacen): Promise<string[]> {
  const claves = await almacen.listar(PREFIJO);
  return claves.filter((clave) => fechaDe(clave) !== null).sort();
}

/** Los que superan la retención. El más reciente nunca se borra. */
export function vencidos(claves: string[], ahora: Date, dias: number): string[] {
  const limite = ahora.getTime() - dias * DIA_MS;
  return [...claves]
    .sort()
    .slice(0, -1)
    .filter((clave) => (fechaDe(clave)?.getTime() ?? Infinity) < limite);
}

/**
 * libpq no entiende `?schema=` de Prisma, y la clave va por PGPASSWORD para que
 * no aparezca en la lista de procesos ni en los mensajes de error.
 */
export function conexion(databaseUrl: string): { url: string; env: NodeJS.ProcessEnv } {
  const url = new URL(databaseUrl);
  const clave = decodeURIComponent(url.password);
  url.password = '';
  url.searchParams.delete('schema');
  return { url: url.toString(), env: { ...process.env, ...(clave && { PGPASSWORD: clave }) } };
}

export async function volcar(databaseUrl: string, archivo: string): Promise<void> {
  const { url, env } = conexion(databaseUrl);
  await ejecutar('pg_dump', ['--format=custom', '--no-owner', '--no-acl', `--file=${archivo}`, url], {
    env,
  });
  // Un volcado truncado o ilegible no debe subirse como respaldo bueno.
  await ejecutar('pg_restore', ['--list', archivo]);
}

export interface Opciones {
  databaseUrl: string;
  almacen: Almacen;
  dias: number;
  ahora?: Date;
  volcado?: typeof volcar;
}

/** Vuelca, sube y solo después aplica la retención: si algo falla, no se borra nada. */
export async function respaldar(opciones: Opciones) {
  const { databaseUrl, almacen, dias, ahora = new Date(), volcado = volcar } = opciones;
  const carpeta = await mkdtemp(join(tmpdir(), 'sigce-respaldo-'));

  try {
    const archivo = join(carpeta, 'respaldo.dump');
    await volcado(databaseUrl, archivo);
    const { size } = await stat(archivo);
    if (size === 0) {
      throw new Error('El volcado quedó vacío; no se sube.');
    }

    const clave = claveDe(ahora);
    await almacen.subir(clave, archivo);

    const borrados = vencidos(await respaldos(almacen), ahora, dias);
    for (const vieja of borrados) {
      await almacen.borrar(vieja);
    }
    return { clave, bytes: size, borrados };
  } finally {
    await rm(carpeta, { recursive: true, force: true });
  }
}

/** Falla si no hay un respaldo reciente. Sirve de healthcheck y de comprobación manual. */
export async function comprobar(almacen: Almacen, ahora = new Date(), maxHoras = 26) {
  const ultima = (await respaldos(almacen)).at(-1);
  if (!ultima) {
    throw new Error('No hay ningún respaldo en el almacenamiento.');
  }
  const horas = (ahora.getTime() - fechaDe(ultima)!.getTime()) / (60 * 60 * 1000);
  if (horas > maxHoras) {
    throw new Error(`El último respaldo (${ultima}) tiene ${Math.floor(horas)} h.`);
  }
  return ultima;
}

/** Milisegundos hasta la próxima vez que el reloj UTC marque `hora`:00. */
export function esperaHasta(hora: number, ahora: Date): number {
  const proxima = new Date(ahora);
  proxima.setUTCHours(hora, 0, 0, 0);
  if (proxima <= ahora) {
    proxima.setUTCDate(proxima.getUTCDate() + 1);
  }
  return proxima.getTime() - ahora.getTime();
}
