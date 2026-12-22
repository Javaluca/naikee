export interface CorsSnippet {
  id: string;
  provider: string;
  language: string;
  instructions: string;
  code: string;
}

export const CORS_SNIPPETS: CorsSnippet[] = [
  {
    id: 'aws-s3',
    provider: 'AWS S3',
    language: 'json',
    instructions: 'Bucket → Permissions → Cross-origin resource sharing (CORS)',
    code: JSON.stringify(
      [
        {
          AllowedOrigins: ['*'],
          AllowedMethods: ['GET', 'PUT', 'POST', 'DELETE', 'HEAD'],
          AllowedHeaders: [
            '*',
            'x-amz-server-side-encryption-customer-algorithm',
            'x-amz-server-side-encryption-customer-key',
            'x-amz-server-side-encryption-customer-key-md5',
            'x-amz-copy-source-server-side-encryption-customer-algorithm',
            'x-amz-copy-source-server-side-encryption-customer-key',
            'x-amz-copy-source-server-side-encryption-customer-key-md5',
          ],
          ExposeHeaders: [
            'ETag',
            'Content-Length',
            'Content-Type',
            'x-amz-request-id',
            'x-amz-version-id',
            'x-amz-server-side-encryption',
            'x-amz-server-side-encryption-customer-algorithm',
            'x-amz-server-side-encryption-customer-key-md5',
          ],
          MaxAgeSeconds: 3600,
        },
      ],
      null,
      2,
    ),
  },
  {
    id: 'minio',
    provider: 'MinIO',
    language: 'bash',
    instructions: 'Set via environment variable on your MinIO server (or container), then restart MinIO. Note: SSE-C requires TLS (HTTPS) unless configured otherwise.',
    code: `MINIO_API_CORS_ALLOW_ORIGIN="*"`,
  },
  {
    id: 'r2',
    provider: 'Cloudflare R2',
    language: 'json',
    instructions: 'R2 Bucket → Settings → CORS Policy',
    code: JSON.stringify(
      [
        {
          AllowedOrigins: ['*'],
          AllowedMethods: ['GET', 'PUT', 'POST', 'DELETE', 'HEAD'],
          AllowedHeaders: ['*'],
          ExposeHeaders: [
            'ETag',
            'Content-Length',
            'Content-Type',
            'x-amz-server-side-encryption-customer-algorithm',
            'x-amz-server-side-encryption-customer-key-md5',
          ],
          MaxAgeSeconds: 3600,
        },
      ],
      null,
      2,
    ),
  },
  {
    id: 'ceph',
    provider: 'Ceph RGW',
    language: 'xml',
    instructions: 'Apply via s3cmd setcors cors.xml s3://<bucket>',
    code: `<CORSConfiguration>
  <CORSRule>
    <AllowedOrigin>*</AllowedOrigin>
    <AllowedMethod>GET</AllowedMethod>
    <AllowedMethod>PUT</AllowedMethod>
    <AllowedMethod>POST</AllowedMethod>
    <AllowedMethod>DELETE</AllowedMethod>
    <AllowedMethod>HEAD</AllowedMethod>
    <AllowedHeader>*</AllowedHeader>
    <ExposeHeader>ETag</ExposeHeader>
    <ExposeHeader>x-amz-server-side-encryption-customer-algorithm</ExposeHeader>
    <ExposeHeader>x-amz-server-side-encryption-customer-key-md5</ExposeHeader>
    <MaxAgeSeconds>3600</MaxAgeSeconds>
  </CORSRule>
</CORSConfiguration>`,
  },
];

export function isLikelyCorsOrNetworkError(err: unknown): boolean {
  if (!err) return false;
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('cors') ||
    msg.includes('load failed') ||
    msg.includes('network request failed')
  );
}
