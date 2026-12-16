import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const DEFAULT_TTL_SECONDS = 900;

/**
 * Envoltura mínima de S3 (SeaweedFS en local, cualquier S3 en producción).
 * La aplicación nunca escribe archivos en su propio disco: recibe los bytes en
 * memoria, los sube y en la base guarda solo la clave del objeto.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  /** Cliente solo para firmar enlaces: usa la dirección que el navegador sí puede alcanzar. */
  private readonly presignClient: S3Client;
  private readonly bucket: string;
  private readonly ttlSeconds: number;
  private bucketReady = false;

  constructor(config: ConfigService) {
    this.bucket = config.get<string>('S3_BUCKET') ?? 'sigce';
    this.ttlSeconds = Number(config.get<string>('S3_URL_TTL') ?? DEFAULT_TTL_SECONDS);
    const endpoint = config.get<string>('S3_ENDPOINT') ?? 'http://localhost:8333';
    // Dentro de Docker la API habla con `http://s3:8333`, un nombre que el navegador
    // no resuelve. Los enlaces firmados deben llevar la dirección pública.
    const publicEndpoint = config.get<string>('S3_PUBLIC_ENDPOINT') || endpoint;
    const opciones = {
      region: config.get<string>('S3_REGION') ?? 'us-east-1',
      forcePathStyle: (config.get<string>('S3_FORCE_PATH_STYLE') ?? 'true') !== 'false',
      credentials: {
        accessKeyId: config.get<string>('S3_ACCESS_KEY') ?? 'any',
        secretAccessKey: config.get<string>('S3_SECRET_KEY') ?? 'any',
      },
    };
    this.client = new S3Client({ ...opciones, endpoint });
    this.presignClient =
      publicEndpoint === endpoint ? this.client : new S3Client({ ...opciones, endpoint: publicEndpoint });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.ensureBucket();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  /** Enlace temporal; se firma en cada llamada para poder regenerarlo siempre. */
  presignGet(key: string, ttlSeconds: number = this.ttlSeconds): Promise<string> {
    return getSignedUrl(
      this.presignClient,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: ttlSeconds },
    );
  }

  /** En local el bucket puede no existir todavía; se crea al primer uso. */
  private async ensureBucket(): Promise<void> {
    if (this.bucketReady) {
      return;
    }

    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (error) {
        this.logger.warn(
          `No se pudo crear el bucket ${this.bucket}: ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    this.bucketReady = true;
  }
}
