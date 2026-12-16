/**
 * Guardia del esquema (ticket DB-06).
 *
 * Estas pruebas existen porque el CI aplica el esquema con `db push`, que no revisa
 * las migraciones. Sin esto, alguien puede agregar una tabla al schema.prisma y
 * olvidarse del archivo de migración: la base de pruebas seguiría funcionando y la
 * de producción no.
 *
 * Se comprueban las tres cosas que el ticket da por buenas:
 *   1. la tabla de archivos guarda solo la referencia, nunca el archivo;
 *   2. plantillas y firmantes tienen los campos del contrato v0.2.0;
 *   3. los enums de la base y los del contrato dicen lo mismo.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR_PRISMA = join(__dirname, '..', '..', 'prisma');
const RUTA_CONTRATO = join(__dirname, '..', '..', '..', '..', 'packages', 'contracts', 'openapi.yaml');

const esquema = readFileSync(join(DIR_PRISMA, 'schema.prisma'), 'utf8');
const contrato = readFileSync(RUTA_CONTRATO, 'utf8');

const migracionesSql = readdirSync(join(DIR_PRISMA, 'migrations'), { withFileTypes: true })
  .filter((entrada) => entrada.isDirectory())
  .map((entrada) => readFileSync(join(DIR_PRISMA, 'migrations', entrada.name, 'migration.sql'), 'utf8'))
  .join('\n');

/** Devuelve el cuerpo de un `model` o `enum` del schema.prisma. */
function bloque(tipo: 'model' | 'enum', nombre: string): string {
  const encontrado = new RegExp(`${tipo}\\s+${nombre}\\s*\\{([\\s\\S]*?)\\n\\}`, 'm').exec(esquema);
  if (!encontrado) throw new Error(`No existe ${tipo} ${nombre} en schema.prisma`);
  return encontrado[1];
}

/** Valores de un enum del schema.prisma, en orden. */
function enumPrisma(nombre: string): string[] {
  return bloque('enum', nombre)
    .split('\n')
    .map((linea) => linea.trim())
    .filter((linea) => linea.length > 0 && !linea.startsWith('//') && !linea.startsWith('@@'));
}

/** Valores de un enum del contrato: `Nombre:\n  type: string\n  enum: [A, B]`. */
function enumContrato(nombre: string): string[] {
  const encontrado = new RegExp(`${nombre}:\\s*\\n\\s*type: string\\s*\\n\\s*enum: \\[([^\\]]*)\\]`).exec(contrato);
  if (!encontrado) throw new Error(`No existe el enum ${nombre} en openapi.yaml`);
  return encontrado[1].split(',').map((valor) => valor.trim());
}

describe('Media: solo la referencia al archivo', () => {
  it('no tiene ninguna columna binaria', () => {
    expect(bloque('model', 'Media')).not.toMatch(/\bBytes\b/);
    expect(migracionesSql).not.toMatch(/\bbytea\b/i);
  });

  it('guarda la clave del objeto en S3', () => {
    const media = bloque('model', 'Media');
    expect(media).toMatch(/storageKey\s+String/);
    expect(media).toMatch(/@map\("storage_key"\)/);
  });

  it('crea la tabla con sus reglas de tamano y tipo', () => {
    expect(migracionesSql).toMatch(/CREATE TABLE "media"/);
    expect(migracionesSql).toMatch(/media_content_type_permitido/);
    expect(migracionesSql).toMatch(/media_size_bytes_max_5mb/);
  });

  it('sus usos son los del contrato', () => {
    expect(enumPrisma('MediaUsage')).toEqual(enumContrato('MediaUsage'));
  });
});

describe('Firmantes y plantillas alineados al contrato v0.2.0', () => {
  it('Signer tiene los campos de SignerInput', () => {
    const firmante = bloque('model', 'Signer');
    for (const campo of ['fullName', 'position', 'institution', 'signatureMediaId', 'userId', 'status']) {
      expect(firmante).toContain(campo);
    }
    expect(enumPrisma('SignerStatus')).toEqual(enumContrato('SignerStatus'));
  });

  it('CertificateTemplate tiene los campos de TemplateInput', () => {
    const plantilla = bloque('model', 'CertificateTemplate');
    for (const campo of ['status', 'width', 'height', 'backgroundMediaId', 'elements']) {
      expect(plantilla).toContain(campo);
    }
    expect(enumPrisma('TemplateStatus')).toEqual(enumContrato('TemplateStatus'));
  });
});

describe('Las migraciones cubren el esquema', () => {
  it('cada tabla del esquema se crea en alguna migracion', () => {
    const tablas = [...esquema.matchAll(/@@map\("([a-z_]+)"\)/g)].map((m) => m[1]);
    expect(tablas.length).toBeGreaterThan(10);
    const faltantes = tablas.filter((tabla) => !migracionesSql.includes(`CREATE TABLE "${tabla}"`));
    expect(faltantes).toEqual([]);
  });
});
