import { useCallback, useEffect, useState } from 'react';

export type AppRoute =
  | { name: 'workbench' }
  | { name: 'workspace-new' }
  | { name: 'workspace-edit'; workspaceId: string }
  | { name: 'workspace-unlock'; workspaceId: string };

export function parseHashRoute(hash: string): AppRoute {
  const path = hash.replace(/^#/, '').split('?')[0].replace(/\/+$/, '') || '/';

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

  return { name: 'workbench' };
}

export function routeToHash(route: AppRoute): string {
  switch (route.name) {
    case 'workbench':
      return '#/';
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
