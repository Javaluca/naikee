import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { ResolvedSseC, S3ObjectMeta, SearchResultItem, TreeNode } from '../types/s3';
import type { SseCKeyConfig, WorkspaceConfig, WorkspaceSecrets } from '../types/workspace';
import { resolveAuthCredentials } from './auth';
import { getFileName, guessContentType } from './fileTypes';
import { copySourceSseCParams, resolveSseC, sseCParams } from './ssec';

/**
 * Custom unsigned signer for anonymous/public bucket access in browser SDK v3.
 */
const anonymousSigner = {
  sign: async <T>(req: T): Promise<T> => req,
};

export function createS3Client(config: WorkspaceConfig, secrets: WorkspaceSecrets): S3Client {
  const credentials = resolveAuthCredentials(secrets.auth);
  const endpoint = config.endpoint.trim().replace(/\/+$/, '');
  const region = config.region.trim() || 'us-east-1';

  const clientConfig: S3ClientConfig = {
    endpoint: endpoint || undefined,
    region,
    forcePathStyle: config.forcePathStyle,
    // Crucial for browser compatibility with MinIO, R2, Ceph, and CORS:
    // AWS SDK v3.729+ defaults to WHEN_SUPPORTED which injects x-amz-checksum-crc32
    // headers that many S3-compatible servers reject or omit in CORS AllowedHeaders.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  };

  if (credentials) {
    clientConfig.credentials = credentials;
  } else {
    clientConfig.credentials = { accessKeyId: '', secretAccessKey: '' };
    clientConfig.signer = anonymousSigner as S3ClientConfig['signer'];
  }

  return new S3Client(clientConfig);
}

export async function listBuckets(client: S3Client): Promise<TreeNode[]> {
  const res = await client.send(new ListBucketsCommand({}));
  const buckets = res.Buckets ?? [];
  return buckets
    .filter((b): b is { Name: string; CreationDate?: Date } => Boolean(b.Name))
    .sort((a, b) => a.Name.localeCompare(b.Name))
    .map((b) => ({
      id: `b:${b.Name}`,
      kind: 'bucket' as const,
      name: b.Name,
      bucket: b.Name,
      key: '',
      lastModified: b.CreationDate?.getTime(),
      loaded: false,
    }));
}

export async function listFolderContents(
  client: S3Client,
  bucket: string,
  prefix: string,
  continuationToken?: string,
  maxKeys = 200,
): Promise<{
  folders: TreeNode[];
  files: TreeNode[];
  hasMore: boolean;
  continuationToken?: string;
}> {
  const res = await client.send(
    new ListObjectsV2Command({
      Bucket: bucket,
      Prefix: prefix,
      Delimiter: '/',
      MaxKeys: maxKeys,
      ContinuationToken: continuationToken,
    }),
  );

  const folders: TreeNode[] = (res.CommonPrefixes ?? [])
    .filter((cp): cp is { Prefix: string } => Boolean(cp.Prefix))
    .map((cp) => ({
      id: `p:${bucket}/${cp.Prefix}`,
      kind: 'folder' as const,
      name: getFileName(cp.Prefix),
      bucket,
      key: cp.Prefix,
      loaded: false,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const files: TreeNode[] = (res.Contents ?? [])
    .filter((obj) => obj.Key && obj.Key !== prefix && !obj.Key.endsWith('/'))
    .map((obj) => ({
      id: `f:${bucket}/${obj.Key!}`,
      kind: 'file' as const,
      name: getFileName(obj.Key!),
      bucket,
      key: obj.Key!,
      size: obj.Size ?? 0,
      lastModified: obj.LastModified?.getTime(),
      etag: obj.ETag?.replace(/"/g, ''),
      storageClass: obj.StorageClass,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    folders,
    files,
    hasMore: Boolean(res.IsTruncated),
    continuationToken: res.NextContinuationToken,
  };
}

export async function searchBucketRecursive(
  client: S3Client,
  bucket: string,
  query: string,
  prefix: string,
  options: {
    signal?: AbortSignal;
    maxResults?: number;
    maxScanned?: number;
    onProgress?: (scanned: number, matches: SearchResultItem[]) => void;
  } = {},
): Promise<{ matches: SearchResultItem[]; scanned: number; truncated: boolean }> {
  const needle = query.trim().toLowerCase();
  const maxResults = options.maxResults ?? 300;
  const maxScanned = options.maxScanned ?? 25_000;
  const matches: SearchResultItem[] = [];
  let scanned = 0;
  let token: string | undefined;
  let truncated = false;

  do {
    if (options.signal?.aborted) break;
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix || undefined,
        MaxKeys: 1000,
        ContinuationToken: token,
      }),
      { abortSignal: options.signal },
    );

    const contents = res.Contents ?? [];
    for (const obj of contents) {
      if (!obj.Key || obj.Key.endsWith('/')) continue;
      scanned++;
      const name = getFileName(obj.Key);
      if (!needle || name.toLowerCase().includes(needle) || obj.Key.toLowerCase().includes(needle)) {
        matches.push({
          bucket,
          key: obj.Key,
          name,
          size: obj.Size ?? 0,
          lastModified: obj.LastModified?.getTime(),
          etag: obj.ETag?.replace(/"/g, ''),
        });
        if (matches.length >= maxResults) {
          truncated = true;
          break;
        }
      }
    }

    options.onProgress?.(scanned, [...matches]);

    if (truncated || scanned >= maxScanned) {
      if (res.IsTruncated) truncated = true;
      break;
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);

  return { matches, scanned, truncated };
}

export async function headObjectMeta(
  client: S3Client,
  bucket: string,
  key: string,
  sseC?: ResolvedSseC,
): Promise<S3ObjectMeta> {
  const res = await client.send(
    new HeadObjectCommand({
      Bucket: bucket,
      Key: key,
      ...sseCParams(sseC),
    }),
  );

  return {
    bucket,
    key,
    contentType: res.ContentType || guessContentType(key),
    contentLength: res.ContentLength ?? 0,
    etag: res.ETag?.replace(/"/g, ''),
    lastModified: res.LastModified?.getTime(),
    cacheControl: res.CacheControl,
    contentDisposition: res.ContentDisposition,
    contentEncoding: res.ContentEncoding,
    storageClass: res.StorageClass,
    serverSideEncryption: res.ServerSideEncryption,
    sseCustomerAlgorithm: res.SSECustomerAlgorithm,
    sseCustomerKeyMD5: res.SSECustomerKeyMD5,
    versionId: res.VersionId,
    metadata: res.Metadata ?? {},
  };
}

export async function getObjectBytes(
  client: S3Client,
  bucket: string,
  key: string,
  sseC?: ResolvedSseC,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; meta: S3ObjectMeta }> {
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ...sseCParams(sseC),
    }),
    signal ? { abortSignal: signal } : undefined,
  );

  if (!res.Body) {
    throw new Error('Empty response body from S3.');
  }
  const bytes = await res.Body.transformToByteArray();

  const meta: S3ObjectMeta = {
    bucket,
    key,
    contentType: res.ContentType || guessContentType(key),
    contentLength: res.ContentLength ?? bytes.byteLength,
    etag: res.ETag?.replace(/"/g, ''),
    lastModified: res.LastModified?.getTime(),
    cacheControl: res.CacheControl,
    contentDisposition: res.ContentDisposition,
    contentEncoding: res.ContentEncoding,
    storageClass: res.StorageClass,
    serverSideEncryption: res.ServerSideEncryption,
    sseCustomerAlgorithm: res.SSECustomerAlgorithm,
    sseCustomerKeyMD5: res.SSECustomerKeyMD5,
    versionId: res.VersionId,
    metadata: res.Metadata ?? {},
  };

  return { bytes, meta };
}

export async function putTextObject(
  client: S3Client,
  bucket: string,
  key: string,
  content: string,
  options: {
    contentType?: string;
    cacheControl?: string;
    contentDisposition?: string;
    metadata?: Record<string, string>;
    sseC?: ResolvedSseC;
  } = {},
): Promise<{ etag?: string }> {
  const body = new TextEncoder().encode(content);
  const res = await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: options.contentType || guessContentType(key),
      CacheControl: options.cacheControl,
      ContentDisposition: options.contentDisposition,
      Metadata: options.metadata,
      ...sseCParams(options.sseC),
    }),
  );
  return { etag: res.ETag?.replace(/"/g, '') };
}

export async function createEmptyFolder(
  client: S3Client,
  bucket: string,
  folderKey: string,
): Promise<void> {
  const key = folderKey.endsWith('/') ? folderKey : `${folderKey}/`;
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: new Uint8Array(0),
      ContentType: 'application/x-directory',
    }),
  );
}

export async function uploadFileMultipart(
  client: S3Client,
  bucket: string,
  key: string,
  file: Blob,
  options: {
    contentType?: string;
    sseC?: ResolvedSseC;
    onProgress?: (loaded: number, total: number) => void;
    abortController?: AbortController;
  } = {},
): Promise<void> {
  const uploader = new Upload({
    client,
    params: {
      Bucket: bucket,
      Key: key,
      Body: file,
      ContentType: options.contentType || file.type || guessContentType(key),
      ...sseCParams(options.sseC),
    },
    queueSize: 4,
    partSize: 5 * 1024 * 1024,
    leavePartsOnError: false,
  });

  if (options.abortController) {
    options.abortController.signal.addEventListener(
      'abort',
      () => {
        void uploader.abort();
      },
      { once: true },
    );
  }

  uploader.on('httpUploadProgress', (progress) => {
    options.onProgress?.(progress.loaded ?? 0, progress.total ?? file.size);
  });

  await uploader.done();
}

function encodeCopySource(bucket: string, key: string): string {
  const encodedKey = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${bucket}/${encodedKey}`;
}

export async function copyObjectS3(
  client: S3Client,
  sourceBucket: string,
  sourceKey: string,
  destBucket: string,
  destKey: string,
  options: {
    sourceSseC?: ResolvedSseC;
    destSseC?: ResolvedSseC;
  } = {},
): Promise<void> {
  await client.send(
    new CopyObjectCommand({
      Bucket: destBucket,
      Key: destKey,
      CopySource: encodeCopySource(sourceBucket, sourceKey),
      MetadataDirective: 'COPY',
      ...copySourceSseCParams(options.sourceSseC),
      ...sseCParams(options.destSseC),
    }),
  );
}

export async function deleteObjectsS3(
  client: S3Client,
  bucket: string,
  keys: string[],
): Promise<void> {
  if (keys.length === 0) return;
  if (keys.length === 1) {
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keys[0] }));
    return;
  }

  // Batch into chunks of 1000
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: chunk.map((Key) => ({ Key })),
          Quiet: true,
        },
      }),
    );
  }
}

export async function listAllKeysUnderPrefix(
  client: S3Client,
  bucket: string,
  prefix: string,
): Promise<string[]> {
  const keys: string[] = [];
  let token: string | undefined;
  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        MaxKeys: 1000,
        ContinuationToken: token,
      }),
    );
    for (const obj of res.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key);
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

export async function moveObjectS3(
  client: S3Client,
  sourceBucket: string,
  sourceKey: string,
  destBucket: string,
  destKey: string,
  options: {
    sourceSseC?: ResolvedSseC;
    destSseC?: ResolvedSseC;
  } = {},
): Promise<void> {
  if (sourceBucket === destBucket && sourceKey === destKey) return;
  await copyObjectS3(client, sourceBucket, sourceKey, destBucket, destKey, options);
  await deleteObjectsS3(client, sourceBucket, [sourceKey]);
}

export async function moveFolderS3(
  client: S3Client,
  bucket: string,
  sourcePrefix: string,
  destPrefix: string,
  options: {
    sourceSseC?: ResolvedSseC;
    destSseC?: ResolvedSseC;
  } = {},
): Promise<void> {
  const src = sourcePrefix.endsWith('/') ? sourcePrefix : `${sourcePrefix}/`;
  const dst = destPrefix.endsWith('/') ? destPrefix : `${destPrefix}/`;
  if (src === dst) return;
  const keys = await listAllKeysUnderPrefix(client, bucket, src);
  if (keys.length === 0) {
    await createEmptyFolder(client, bucket, dst);
    return;
  }
  for (const key of keys) {
    const rel = key.slice(src.length);
    await copyObjectS3(client, bucket, key, bucket, `${dst}${rel}`, options);
  }
  await deleteObjectsS3(client, bucket, keys);
}

export async function generatePresignedGetUrl(
  client: S3Client,
  bucket: string,
  key: string,
  expiresInSeconds: number,
  sseCConfig?: SseCKeyConfig,
): Promise<string> {
  const sseC = await resolveSseC(sseCConfig);
  const cmd = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ...sseCParams(sseC),
  });
  return getSignedUrl(client, cmd, { expiresIn: expiresInSeconds });
}

export async function testWorkspaceConnection(
  config: WorkspaceConfig,
  secrets: WorkspaceSecrets,
): Promise<{ ok: boolean; bucketCount?: number; message: string }> {
  const client = createS3Client(config, secrets);
  if (config.defaultBucket?.trim()) {
    await client.send(
      new ListObjectsV2Command({
        Bucket: config.defaultBucket.trim(),
        Prefix: config.defaultPrefix?.trim() || undefined,
        MaxKeys: 1,
      }),
    );
    return {
      ok: true,
      message: `Connected to bucket "${config.defaultBucket.trim()}" successfully.`,
    };
  }
  const buckets = await listBuckets(client);
  return {
    ok: true,
    bucketCount: buckets.length,
    message: `Connected! Found ${buckets.length} accessible bucket${buckets.length === 1 ? '' : 's'}.`,
  };
}

export function formatS3Error(err: unknown): string {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  const e = err as {
    name?: string;
    message?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  const status = e.$metadata?.httpStatusCode;
  const code = e.Code || (e.name !== 'Error' ? e.name : undefined);
  const msg = e.message || String(err);
  const prefix = [status ? `HTTP ${status}` : '', code || ''].filter(Boolean).join(' ');
  return prefix ? `${prefix}: ${msg}` : msg;
}
