import { useCallback, useEffect, useState } from 'react';

export type AppRoute =
  | {
      name: 'workbench';
      workspaceId?: string;
      bucket?: string;
      prefix?: string;
      file?: string;
    }
  | { name: 'workspace-new' }
  | { name: 'workspace-edit'; workspaceId: string }
  | { name: 'workspace-unlock'; workspaceId: string };

export function parseHashRoute(hash: string): AppRoute {
  const withoutHash = hash.replace(/^#/, '');
  const queryIdx = withoutHash.indexOf('?');
  const rawPath = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const rawQuery = queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : '';
  const path = rawPath.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(rawQuery);

  if (path === '/workspaces/new') {
    return { name: 'workspace-new' };
  }

  const editMatch = path.match(/^\/workspaces\/([^/]+)\/settings$/);
  if (editMatch) {
    return { name: 'workspace-edit', workspaceId: decodeURIComponent(editMatch[1]) };
  }

  const unlockMatch = path.match(/^\/workspaces\/([^/]+)\/unlock$/);
  if (unlockMatch) {
    return { name: 'workspace-unlock', workspaceId: decodeURIComponent(unlockMatch[1]) };
  }

  const wbBucketMatch = path.match(/^\/w\/([^/]+)\/b\/([^/]+)$/);
  if (wbBucketMatch) {
    return {
      name: 'workbench',
      workspaceId: decodeURIComponent(wbBucketMatch[1]),
      bucket: decodeURIComponent(wbBucketMatch[2]),
      prefix: params.get('prefix') || '',
      file: params.get('file') || undefined,
    };
  }

  const wbMatch = path.match(/^\/w\/([^/]+)$/);
  if (wbMatch) {
    return {
      name: 'workbench',
      workspaceId: decodeURIComponent(wbMatch[1]),
      bucket: params.get('bucket') || undefined,
      prefix: params.get('prefix') || '',
      file: params.get('file') || undefined,
    };
  }

  return {
    name: 'workbench',
    bucket: params.get('bucket') || undefined,
    prefix: params.get('prefix') || '',
    file: params.get('file') || undefined,
  };
}

export function routeToHash(route: AppRoute): string {
  switch (route.name) {
    case 'workbench': {
      const params = new URLSearchParams();
      if (route.prefix) params.set('prefix', route.prefix);
      if (route.file) params.set('file', route.file);
      const qs = params.toString();

      if (route.workspaceId && route.bucket) {
        const base = `#/w/${encodeURIComponent(route.workspaceId)}/b/${encodeURIComponent(route.bucket)}`;
        return qs ? `${base}?${qs}` : base;
      }
      if (route.workspaceId) {
        const base = `#/w/${encodeURIComponent(route.workspaceId)}`;
        return qs ? `${base}?${qs}` : base;
      }
      if (route.bucket) params.set('bucket', route.bucket);
      const rootQs = params.toString();
      return rootQs ? `#/?${rootQs}` : '#/';
    }
    case 'workspace-new':
      return '#/workspaces/new';
    case 'workspace-edit':
      return `#/workspaces/${encodeURIComponent(route.workspaceId)}/settings`;
    case 'workspace-unlock':
      return `#/workspaces/${encodeURIComponent(route.workspaceId)}/unlock`;
  }
}

export function navigateToRoute(route: AppRoute, options?: { replace?: boolean }) {
  const nextHash = routeToHash(route);
  if (window.location.hash === nextHash) return;
  if (options?.replace) {
    window.history.replaceState(null, '', nextHash);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = nextHash;
  }
}

export function useAppRoute() {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((next: AppRoute, options?: { replace?: boolean }) => {
    navigateToRoute(next, options);
  }, []);

  return { route, navigate };
}
