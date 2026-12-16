/**
 * node dist/backup/cli.js <run | check | list | fetch | schedule>
 */
import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as dormir } from 'node:timers/promises';

import { Almacen, comprobar, esperaHasta, respaldar, respaldos } from './backup';

function requerida(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable ${nombre}.`);
  }
  return valor;
}

function almacenS3(): Almacen {
  // Variables propias: el respaldo debe vivir fuera del servidor de la aplicación.
  const Bucket = requerida('BACKUP_S3_BUCKET');
  const s3 = new S3Client({
    endpoint: requerida('BACKUP_S3_ENDPOINT'),
    region: process.env.BACKUP_S3_REGION || 'us-east-1',
    forcePathStyle: process.env.BACKUP_S3_FORCE_PATH_STYLE !== 'false',
    credentials: {
      accessKeyId: requerida('BACKUP_S3_ACCESS_KEY'),
      secretAccessKey: requerida('BACKUP_S3_SECRET_KEY'),
    },
  });

  return {
    async listar(Prefix) {
      const claves: string[] = [];
      let ContinuationToken: string | undefined;
      do {
        const pagina = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }),
        );
        claves.push(...(pagina.Contents ?? []).map((objeto) => objeto.Key!));
        ContinuationToken = pagina.NextContinuationToken;
      } while (ContinuationToken);
      return claves;
    },
    async subir(Key, archivo) {
      const { size } = await stat(archivo);
      await s3.send(
        new PutObjectCommand({
          Bucket,
          Key,
          Body: createReadStream(archivo),
          ContentLength: size,
        }),
      );
    },
    async descargar(Key, archivo) {
      const { Body } = await s3.send(new GetObjectCommand({ Bucket, Key }));
      await pipeline(Body as Readable, createWriteStream(archivo));
    },
    async borrar(Key) {
      await s3.send(new DeleteObjectCommand({ Bucket, Key }));
    },
  };
}

async function main() {
  const [orden, argumento, destino] = process.argv.slice(2);
  const almacen = almacenS3();
  const correr = async () => {
    const { clave, bytes, borrados } = await respaldar({
      databaseUrl: requerida('DATABASE_URL'),
      almacen,
      dias: Number(process.env.BACKUP_RETENTION_DAYS || 30),
    });
    console.log(`Respaldo subido: ${clave} (${bytes} bytes). Vencidos borrados: ${borrados.length}.`);
  };

  switch (orden) {
    case 'run':
      return correr();
    case 'check':
      return console.log(`Respaldo vigente: ${await comprobar(almacen)}`);
    case 'list':
      return console.log((await respaldos(almacen)).join('\n'));
    case 'fetch':
      if (!argumento || !destino) {
        throw new Error('Uso: fetch <clave> <archivo-destino>');
      }
      await almacen.descargar(argumento, destino);
      return console.log(`Descargado en ${destino}`);
    case 'schedule': {
      const hora = Number(process.env.BACKUP_HOUR_UTC || 6);
      // Al arrancar, si falta el respaldo del día, se hace sin esperar a la hora.
      let pendiente = await comprobar(almacen).then(
        () => false,
        () => true,
      );
      for (;;) {
        if (!pendiente) {
          await dormir(esperaHasta(hora, new Date()));
        }
        pendiente = false;
        // Un fallo no detiene el programador; `check` lo delata.
        await correr().catch((error) => console.error('Falló el respaldo:', error));
      }
    }
    default:
      throw new Error('Órdenes: run | check | list | fetch | schedule');
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
