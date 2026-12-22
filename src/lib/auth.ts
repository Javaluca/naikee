import type { AuthConfig, AuthType } from '../types/workspace';

export interface AuthProviderDescriptor {
  type: AuthType;
  label: string;
  description: string;
  available: boolean;
  badge?: string;
}

export const AUTH_PROVIDERS: AuthProviderDescriptor[] = [
  {
    type: 'access-key',
    label: 'Access Key & Secret Key',
    description: 'Standard SigV4 credentials with optional temporary session token.',
    available: true,
  },
  {
    type: 'anonymous',
    label: 'Anonymous (Public Bucket)',
    description: 'Unsigned requests for public buckets or open endpoints.',
    available: true,
  },
  {
    type: 'sts-oidc',
    label: 'AWS STS / OIDC Web Identity',
    description: 'Pluggable provider slot for role assumption via OIDC/SSO tokens.',
    available: false,
    badge: 'Planned',
  },
];

export interface ResolvedS3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
}

/**
 * Resolves an AuthConfig into AWS SDK v3 credentials (or undefined for anonymous unsigned requests).
 * New auth mechanisms (STS, OIDC, Cognito) plug in cleanly here.
 */
export function resolveAuthCredentials(auth: AuthConfig): ResolvedS3Credentials | undefined {
  switch (auth.type) {
    case 'access-key':
      return {
        accessKeyId: auth.accessKeyId.trim(),
        secretAccessKey: auth.secretAccessKey,
        sessionToken: auth.sessionToken?.trim() || undefined,
      };
    case 'anonymous':
      return undefined;
    case 'sts-oidc':
      throw new Error('STS / OIDC Web Identity provider is not enabled yet. Please use Access Key or Anonymous auth.');
  }
}

export function getAccessKeyHint(auth: AuthConfig): string | undefined {
  if (auth.type === 'access-key') {
    const key = auth.accessKeyId.trim();
    if (!key) return undefined;
    if (key.length <= 6) return `${key.slice(0, 2)}***`;
    return `${key.slice(0, 4)}…${key.slice(-4)}`;
  }
  if (auth.type === 'anonymous') return 'anonymous';
  return undefined;
}
