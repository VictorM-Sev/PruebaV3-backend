import { execFile, spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { conexion, volcar } from './backup';

/** Ida y vuelta real: volcar, restaurar en una base nueva y comparar. Sin DATABASE_URL se salta. */
const origen = process.env.DATABASE_URL;

if (!origen && process.env.CI) {
  throw new Error('backup.pg.spec.ts: DATABASE_URL es obligatoria en CI.');
}

// La prueba necesita pg_dump y psql en el equipo. En Windows sin cliente de
// PostgreSQL no están: se salta y se avisa, en lugar de romper la suite.
const existe = (comando: string): boolean => {
  const resultado = spawnSync(comando, ['--version'], { stdio: 'ignore' });
  return !resultado.error;
};

const hayHerramientas = (): boolean => existe('pg_dump') && existe('psql');

const puedeCorrer = Boolean(origen) && hayHerramientas();
if (origen && !puedeCorrer) {
  console.warn(
    'backup.pg.spec.ts: pg_dump/psql no están instalados; la prueba de restauración se salta.',
  );
}

const describir = puedeCorrer ? describe : describe.skip;
const ejecutar = promisify(execFile);

describir('Respaldos · restauración contra PostgreSQL real', () => {
  const copia = `sigce_restauracion_${process.pid}`;

  async function sql(base: string, consulta: string): Promise<string> {
    const destino = new URL(origen!);
    destino.pathname = `/${base}`;
    const { url, env } = conexion(destino.toString());
    const { stdout } = await ejecutar('psql', [url, '-v', 'ON_ERROR_STOP=1', '-tAc', consulta], {
      env,
    });
    return stdout.trim();
  }

  afterAll(async () => {
    await sql('postgres', `DROP DATABASE IF EXISTS ${copia}`);
  });

  it('restaura el volcado con las mismas tablas', async () => {
    const carpeta = await mkdtemp(join(tmpdir(), 'sigce-prueba-'));
    try {
      const archivo = join(carpeta, 'respaldo.dump');
      await volcar(origen!, archivo);
      await sql('postgres', `CREATE DATABASE ${copia}`);

      const destino = new URL(origen!);
      destino.pathname = `/${copia}`;
      const { url, env } = conexion(destino.toString());
      await ejecutar('pg_restore', ['--exit-on-error', '--no-owner', `--dbname=${url}`, archivo], {
        env,
      });

      const tablas =
        "SELECT string_agg(tablename, ',' ORDER BY tablename) FROM pg_tables WHERE schemaname='public'";
      const nombreOrigen = new URL(origen!).pathname.slice(1);
      expect(await sql(copia, tablas)).toBe(await sql(nombreOrigen, tablas));
    } finally {
      await rm(carpeta, { recursive: true, force: true });
    }
  }, 60_000);
});
