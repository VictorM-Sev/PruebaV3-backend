import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

function resolveDatabaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const envPath = resolve(__dirname, '../.env');
  if (!existsSync(envPath)) {
    return undefined;
  }
  const line = readFileSync(envPath, 'utf-8')
    .split(/\r?\n/)
    .find((entry) => entry.startsWith('DATABASE_URL='));
  return line ? line.slice('DATABASE_URL='.length).trim().replace(/^["']|["']$/g, '') : undefined;
}

// Esta prueba necesita pg_dump y psql instalados. En Windows no vienen por
// defecto: si faltan se salta con aviso en vez de romper la suite.
const existe = (cmd: string): boolean => !spawnSync(cmd, ['--version'], { stdio: 'ignore' }).error;
const hayHerramientas = existe('pg_dump') && existe('psql');
if (!hayHerramientas) {
  console.warn('backup-restore.spec.ts: sin pg_dump/psql; la prueba BKP-02 se salta.');
}

(hayHerramientas ? describe : describe.skip)('Verificación de respaldo y restauración (BKP-02)', () => {
  const repoRoot = resolve(__dirname, '../../..');
  const scriptPath = resolve(repoRoot, 'infra/scripts/verify-backup-restore.sh');
  const tmpDir = resolve(repoRoot, '.tmp-bkp-test');
  const dumpFile = resolve(tmpDir, 'sigce_ci_test.dump');

  afterAll(() => {
    if (existsSync(tmpDir)) {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('debe restaurar un respaldo en una base limpia y coincidir en todos los conteos', () => {
    const dbUrl = resolveDatabaseUrl();
    if (!dbUrl) {
      return;
    }

    const parsed = new URL(dbUrl);
    const sourceDb = parsed.pathname.replace(/^\//, '');
    const pgEnv = {
      ...process.env,
      PGHOST: parsed.hostname || 'localhost',
      PGPORT: parsed.port || '5432',
      PGUSER: decodeURIComponent(parsed.username || 'sigce'),
      PGPASSWORD: decodeURIComponent(parsed.password || 'sigce'),
    };

    mkdirSync(tmpDir, { recursive: true });

    execFileSync('pg_dump', ['-Fc', '-f', dumpFile, sourceDb], {
      env: pgEnv,
      stdio: 'pipe',
    });

    const output = execFileSync('bash', [scriptPath, dumpFile, sourceDb], {
      env: pgEnv,
      encoding: 'utf-8',
    });

    expect(output).toContain('Restauración completada sin errores');
    expect(output).toContain('ÉXITO: Todos los conteos coinciden al 100%');
  });
});
