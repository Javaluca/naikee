import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AUTH_PROVIDERS, getAccessKeyHint } from '../../lib/auth';
import { generateId } from '../../lib/crypto';
import { isLikelyCorsOrNetworkError } from '../../lib/corsSnippets';
import { formatS3Error, testWorkspaceConnection } from '../../lib/s3Client';
import { generateRandomSseCBase64, isInsecureEndpointForSseC, resolveSseC } from '../../lib/ssec';
import { WORKSPACE_COLORS } from '../../lib/storage';
import type {
  AuthConfig,
  AuthType,
  SseCKeyConfig,
  SseCKeyFormat,
  WorkspaceConfig,
  WorkspaceSecrets,
} from '../../types/workspace';

type SectionId = 'general' | 'connection' | 'auth' | 'ssec' | 'danger';

export function WorkspaceSettingsPage() {
  const {
    route,
    navigate,
    workspaces,
    saveWorkspace,
    deleteWorkspace,
    provideSessionSecrets,
    openCorsHelp,
    setShowLockModal,
  } = useApp();

  const isUnlockMode = route.name === 'workspace-unlock';
  const editingId =
    route.name === 'workspace-edit' || route.name === 'workspace-unlock'
      ? route.workspaceId
      : undefined;
  const existing = editingId ? workspaces.find((w) => w.config.id === editingId) : undefined;
  const isNew = route.name === 'workspace-new';

  const [activeSection, setActiveSection] = useState<SectionId>(
    isUnlockMode ? 'auth' : 'general',
  );

  const [name, setName] = useState('');
  const [color, setColor] = useState(WORKSPACE_COLORS[0]);
  const [endpoint, setEndpoint] = useState('https://');
  const [region, setRegion] = useState('us-east-1');
  const [forcePathStyle, setForcePathStyle] = useState(true);
  const [defaultBucket, setDefaultBucket] = useState('');
  const [defaultPrefix, setDefaultPrefix] = useState('');
  const [maxPreviewSizeMB, setMaxPreviewSizeMB] = useState(5);
  const [sessionOnlySecrets, setSessionOnlySecrets] = useState(false);

  const [authType, setAuthType] = useState<AuthType>('access-key');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  const [useDefaultSseC, setUseDefaultSseC] = useState(false);
  const [sseCLabel, setSseCLabel] = useState('Default Key');
  const [sseCFormat, setSseCFormat] = useState<SseCKeyFormat>('base64');
  const [sseCValue, setSseCValue] = useState('');
  const [showSseCValue, setShowSseCValue] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    cors?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const goBack = () => navigate({ name: 'workbench' });

  // Hydrate form when route changes
  useEffect(() => {
    setTestResult(null);
    setError(null);
    setShowSecret(false);
    setShowSseCValue(false);
    setActiveSection(isUnlockMode ? 'auth' : 'general');

    if (existing) {
      const { config, secrets } = existing;
      setName(config.name);
      setColor(config.color);
      setEndpoint(config.endpoint);
      setRegion(config.region);
      setForcePathStyle(config.forcePathStyle);
      setDefaultBucket(config.defaultBucket || '');
      setDefaultPrefix(config.defaultPrefix || '');
      setMaxPreviewSizeMB(config.maxPreviewSizeMB || 5);
      setSessionOnlySecrets(config.sessionOnlySecrets);
      setAuthType(secrets?.auth.type ?? config.authType);

      if (secrets?.auth.type === 'access-key') {
        setAccessKeyId(secrets.auth.accessKeyId);
        setSecretAccessKey(secrets.auth.secretAccessKey);
        setSessionToken(secrets.auth.sessionToken || '');
      } else {
        setAccessKeyId('');
        setSecretAccessKey('');
        setSessionToken('');
      }

      if (secrets?.defaultSseCKey) {
        setUseDefaultSseC(true);
        setSseCLabel(secrets.defaultSseCKey.label);
        setSseCFormat(secrets.defaultSseCKey.format);
        setSseCValue(secrets.defaultSseCKey.value);
      } else {
        setUseDefaultSseC(Boolean(config.hasDefaultSseC));
        setSseCLabel(config.defaultSseCLabel || 'Default Key');
        setSseCFormat('base64');
        setSseCValue('');
      }
    } else if (isNew) {
      setName('');
      setColor(WORKSPACE_COLORS[workspaces.length % WORKSPACE_COLORS.length]);
      setEndpoint('https://');
      setRegion('us-east-1');
      setForcePathStyle(true);
      setDefaultBucket('');
      setDefaultPrefix('');
      setMaxPreviewSizeMB(5);
      setSessionOnlySecrets(false);
      setAuthType('access-key');
      setAccessKeyId('');
      setSecretAccessKey('');
      setSessionToken('');
      setUseDefaultSseC(false);
      setSseCLabel('Default Key');
      setSseCFormat('base64');
      setSseCValue('');
    }
  }, [route.name, editingId, isNew, isUnlockMode, existing?.config.id, workspaces.length]);

  // Escape key returns to workbench
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        goBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Unknown workspace ID guard
  if (!isNew && !existing) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 bg-bg-base text-center gap-3">
        <div className="text-sm font-medium text-text-primary">Workspace not found</div>
        <button
          type="button"
          onClick={goBack}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-border-strong bg-bg-input text-xs text-text-primary hover:bg-bg-hover"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Explorer
        </button>
      </div>
    );
  }

  const buildPayload = async (): Promise<{ config: WorkspaceConfig; secrets: WorkspaceSecrets }> => {
    const cleanEndpoint = endpoint.trim().replace(/\/+$/, '');
    if (!cleanEndpoint) {
      throw new Error('Endpoint URL is required.');
    }
    try {
      new URL(cleanEndpoint);
    } catch {
      throw new Error('Endpoint must be a valid URL including https:// or http://');
    }

    if (!isUnlockMode && !name.trim()) {
      throw new Error('Workspace name is required.');
    }

    let auth: AuthConfig;
    if (authType === 'access-key') {
      if (!accessKeyId.trim() || !secretAccessKey) {
        throw new Error('Access Key ID and Secret Access Key are required.');
      }
      auth = {
        type: 'access-key',
        accessKeyId: accessKeyId.trim(),
        secretAccessKey,
        sessionToken: sessionToken.trim() || undefined,
      };
    } else if (authType === 'anonymous') {
      auth = { type: 'anonymous' };
    } else {
      throw new Error('STS/OIDC provider is planned for a future update.');
    }

    let defaultSseCKey: SseCKeyConfig | undefined;
    if (useDefaultSseC && sseCValue.trim()) {
      defaultSseCKey = {
        id: existing?.secrets?.defaultSseCKey?.id ?? generateId(),
        label: sseCLabel.trim() || 'Default Key',
        format: sseCFormat,
        value: sseCValue.trim(),
      };
      await resolveSseC(defaultSseCKey);
    }

    const now = Date.now();
    const config: WorkspaceConfig = {
      id: existing?.config.id ?? generateId(),
      name: name.trim() || existing?.config.name || 'Workspace',
      color,
      endpoint: cleanEndpoint,
      region: region.trim() || 'us-east-1',
      forcePathStyle,
      defaultBucket: defaultBucket.trim() || undefined,
      defaultPrefix: defaultPrefix.trim() || undefined,
      sessionOnlySecrets,
      maxPreviewSizeMB: Math.max(1, Number(maxPreviewSizeMB) || 5),
      authType,
      accessKeyHint: getAccessKeyHint(auth),
      hasDefaultSseC: Boolean(defaultSseCKey),
      defaultSseCLabel: defaultSseCKey?.label,
      createdAt: existing?.config.createdAt ?? now,
      updatedAt: now,
    };

    const secrets: WorkspaceSecrets = {
      auth,
      defaultSseCKey,
      sseCKeyring: existing?.secrets?.sseCKeyring ?? [],
    };

    return { config, secrets };
  };

  const handleTest = async () => {
    setError(null);
    setTestResult(null);
    setTesting(true);
    try {
      const { config, secrets } = await buildPayload();
      const res = await testWorkspaceConnection(config, secrets);
      setTestResult({ ok: true, message: res.message });
    } catch (err) {
      const msg = formatS3Error(err);
      setTestResult({ ok: false, message: msg, cors: isLikelyCorsOrNetworkError(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const { config, secrets } = await buildPayload();
      if (isUnlockMode && existing) {
        provideSessionSecrets(existing.config.id, secrets);
      } else {
        await saveWorkspace(config, secrets, isNew);
      }
      goBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const applyPreset = (preset: 'aws' | 'minio' | 'r2' | 'wasabi') => {
    if (preset === 'aws') {
      setEndpoint('https://s3.us-east-1.amazonaws.com');
      setRegion('us-east-1');
      setForcePathStyle(false);
    } else if (preset === 'minio') {
      setEndpoint('https://localhost:9000');
      setRegion('us-east-1');
      setForcePathStyle(true);
    } else if (preset === 'r2') {
      setEndpoint('https://<account-id>.r2.cloudflarestorage.com');
      setRegion('auto');
      setForcePathStyle(true);
    } else if (preset === 'wasabi') {
      setEndpoint('https://s3.wasabisys.com');
      setRegion('us-east-1');
      setForcePathStyle(false);
    }
  };

  const scrollToSection = (id: SectionId) => {
    setActiveSection(id);
    const el = document.getElementById(`nk-ws-section-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const httpWarning = useDefaultSseC && isInsecureEndpointForSseC(endpoint);
  const isLockedEdit = Boolean(existing?.isLocked && !isUnlockMode);

  const navItems: { id: SectionId; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; hidden?: boolean }[] = [
    { id: 'general', label: 'General', icon: Sliders, hidden: isUnlockMode },
    { id: 'connection', label: 'Connection', icon: Globe, hidden: isUnlockMode },
    { id: 'auth', label: 'Authentication', icon: Shield },
    { id: 'ssec', label: 'SSE-C Encryption', icon: KeyRound },
    { id: 'danger', label: 'Danger Zone', icon: Trash2, hidden: isNew || isUnlockMode },
  ];

  const visibleNav = navItems.filter((n) => !n.hidden);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-bg-base text-text-primary">
      {/* Top sticky header bar */}
      <header className="h-11 shrink-0 px-4 flex items-center justify-between gap-4 border-b border-border-subtle bg-bg-surface select-none">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={goBack}
            className="flex items-center gap-1.5 px-2 py-1 rounded text-[12px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            Back
          </button>

          <span className="h-4 w-px bg-border-subtle" />

          <nav className="flex items-center gap-1.5 text-[12px] min-w-0 truncate">
            <span className="text-text-muted">Workspaces</span>
            <span className="text-text-muted/60">/</span>
            {existing && (
              <>
                <span className="text-text-secondary truncate">{existing.config.name}</span>
                <span className="text-text-muted/60">/</span>
              </>
            )}
            <span className="font-medium text-text-primary">
              {isUnlockMode ? 'Session credentials' : isNew ? 'New workspace' : 'Settings'}
            </span>
          </nav>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || isLockedEdit}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded border border-border-strong bg-bg-input text-[12px] text-text-secondary hover:text-text-primary hover:bg-bg-hover transition-colors disabled:opacity-40"
          >
            {testing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            <span className="hidden sm:inline">Test connection</span>
          </button>

          <button
            type="button"
            onClick={goBack}
            className="px-2.5 py-1 rounded text-[12px] text-text-muted hover:text-text-primary hover:bg-bg-hover transition-colors"
          >
            Cancel
          </button>

          <button
            type="submit"
            form="workspace-settings-form"
            disabled={saving || isLockedEdit}
            className="flex items-center gap-1.5 px-3 py-1 rounded bg-accent text-accent-fg text-[12px] font-medium hover:bg-accent-hover transition-colors disabled:opacity-40"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isUnlockMode ? 'Connect' : isNew ? 'Create workspace' : 'Save changes'}
          </button>
        </div>
      </header>

      {/* Main two-column body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Section sidebar */}
        <aside className="hidden md:flex w-52 shrink-0 flex-col border-r border-border-subtle bg-bg-surface/50 p-3 gap-0.5 select-none">
          <div className="px-2.5 pb-2 text-[11px] font-medium text-text-muted">
            {isUnlockMode ? 'Unlock session' : isNew ? 'Setup' : 'Configuration'}
          </div>
          {visibleNav.map(({ id, label, icon: Icon }) => {
            const active = activeSection === id;
            const isDanger = id === 'danger';
            return (
              <button
                key={id}
                type="button"
                onClick={() => scrollToSection(id)}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded text-[12px] text-left transition-colors ${
                  active
                    ? 'bg-bg-active text-text-primary font-medium'
                    : isDanger
                      ? 'text-danger/80 hover:bg-danger/10 hover:text-danger'
                      : 'text-text-secondary hover:bg-bg-hover hover:text-text-primary'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                {label}
              </button>
            );
          })}

          {!isNew && !isUnlockMode && workspaces.length > 1 && (
            <div className="mt-6 pt-3 border-t border-border-subtle space-y-0.5">
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-text-muted">
                All workspaces
              </div>
              {workspaces.map((ws) => {
                const current = ws.config.id === existing?.config.id;
                return (
                  <button
                    key={ws.config.id}
                    type="button"
                    onClick={() =>
                      navigate({ name: 'workspace-edit', workspaceId: ws.config.id })
                    }
                    className={`w-full flex items-center gap-2 px-2.5 py-1 rounded text-[12px] text-left truncate transition-colors ${
                      current
                        ? 'text-text-primary font-medium'
                        : 'text-text-muted hover:text-text-primary hover:bg-bg-hover'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: ws.config.color }}
                    />
                    <span className="truncate">{ws.config.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Scrollable form canvas */}
        <main className="flex-1 overflow-y-auto px-6 sm:px-10 py-8">
          <form
            id="workspace-settings-form"
            onSubmit={handleSubmit}
            className="max-w-2xl mx-auto space-y-10 pb-16"
          >
            {/* Page title */}
            <div>
              <h1 className="text-lg font-semibold text-text-primary tracking-tight">
                {isUnlockMode
                  ? `Unlock ${existing?.config.name}`
                  : isNew
                    ? 'New S3 workspace'
                    : existing?.config.name}
              </h1>
              <p className="text-[12.5px] text-text-muted mt-1 leading-relaxed">
                {isUnlockMode
                  ? 'Credentials are kept in memory only and cleared when you close or reload the tab.'
                  : 'Requests are sent directly from your browser to the S3 endpoint. Make sure CORS is enabled on the target bucket or server.'}
              </p>
            </div>

            {isLockedEdit && (
              <div className="p-3.5 rounded-md border border-warning/40 bg-warning/10 text-[12px] text-warning flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>
                    Secrets for this workspace are encrypted in your locked vault. Unlock it before saving changes.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLockModal(true)}
                  className="px-2.5 py-1 rounded border border-warning/50 text-[11.5px] font-medium hover:bg-warning/15 shrink-0"
                >
                  Unlock vault
                </button>
              </div>
            )}

            {/* Status / Test / Error banners */}
            {testResult && (
              <div
                className={`p-3 rounded-md border text-[12px] flex flex-col gap-1.5 ${
                  testResult.ok
                    ? 'border-success/40 bg-success/10 text-success'
                    : 'border-danger/40 bg-danger/10 text-danger'
                }`}
              >
                <div className="font-medium break-words">{testResult.message}</div>
                {testResult.cors && (
                  <button
                    type="button"
                    onClick={() => openCorsHelp(testResult.message)}
                    className="self-start underline font-medium hover:opacity-80"
                  >
                    Open CORS setup guide →
                  </button>
                )}
              </div>
            )}

            {error && (
              <div className="p-3 rounded-md border border-danger/40 bg-danger/10 text-danger text-[12px]">
                {error}
              </div>
            )}

            {/* General */}
            {!isUnlockMode && (
              <section id="nk-ws-section-general" className="space-y-4 scroll-mt-6">
                <div className="border-b border-border-subtle pb-2">
                  <h2 className="text-[13px] font-semibold text-text-primary">General</h2>
                  <p className="text-[11.5px] text-text-muted mt-0.5">
                    Display name, accent marker, and browser storage behavior.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="sm:col-span-2 block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Workspace name
                    </span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Production Assets"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[13px] text-text-primary focus:outline-none focus:border-accent"
                      required
                    />
                  </label>

                  <div>
                    <span className="text-[12px] font-medium text-text-secondary">Marker color</span>
                    <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                      {WORKSPACE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setColor(c)}
                          aria-label={`Color ${c}`}
                          className={`w-5 h-5 rounded-full transition-transform ${
                            color === c
                              ? 'ring-2 ring-offset-2 ring-offset-bg-base ring-text-primary scale-105'
                              : 'opacity-80 hover:opacity-100'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <label className="block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Preview size warning (MB)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={maxPreviewSizeMB}
                      onChange={(e) => setMaxPreviewSizeMB(Number(e.target.value))}
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[13px] tabular-nums text-text-primary focus:outline-none focus:border-accent"
                    />
                    <span className="block text-[11px] text-text-muted mt-1">
                      Prompts before loading larger objects into memory.
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 pt-6 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sessionOnlySecrets}
                      onChange={(e) => setSessionOnlySecrets(e.target.checked)}
                      className="mt-0.5 accent-accent"
                    />
                    <span>
                      <span className="block text-[12px] font-medium text-text-primary">
                        Session-only credentials
                      </span>
                      <span className="block text-[11px] text-text-muted mt-0.5">
                        Never save keys in browser storage; prompt on each reload.
                      </span>
                    </span>
                  </label>
                </div>
              </section>
            )}

            {/* Connection */}
            {!isUnlockMode && (
              <section id="nk-ws-section-connection" className="space-y-4 scroll-mt-6">
                <div className="border-b border-border-subtle pb-2 flex items-end justify-between gap-4 flex-wrap">
                  <div>
                    <h2 className="text-[13px] font-semibold text-text-primary">Connection</h2>
                    <p className="text-[11.5px] text-text-muted mt-0.5">
                      S3-compatible endpoint URL, region, and optional default scope.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['aws', 'minio', 'r2', 'wasabi'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => applyPreset(p)}
                        className="px-2 py-0.5 rounded border border-border-strong bg-bg-surface hover:bg-bg-hover text-[11px] text-text-secondary hover:text-text-primary transition-colors"
                      >
                        {p === 'aws' ? 'AWS S3' : p === 'minio' ? 'MinIO' : p === 'r2' ? 'Cloudflare R2' : 'Wasabi'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="sm:col-span-2 block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Endpoint URL
                    </span>
                    <input
                      type="url"
                      value={endpoint}
                      onChange={(e) => setEndpoint(e.target.value)}
                      placeholder="https://s3.amazonaws.com"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                      required
                    />
                    <span className="block text-[11px] text-text-muted mt-1">
                      For MinIO Playground use <code>https://play.min.io</code> (no <code>:9000</code>).
                    </span>
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-text-secondary">Region</span>
                    <input
                      type="text"
                      value={region}
                      onChange={(e) => setRegion(e.target.value)}
                      placeholder="us-east-1"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Pinned bucket <span className="text-text-muted font-normal">(optional)</span>
                    </span>
                    <input
                      type="text"
                      value={defaultBucket}
                      onChange={(e) => setDefaultBucket(e.target.value)}
                      placeholder="Leave empty to list all buckets"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Default prefix <span className="text-text-muted font-normal">(optional)</span>
                    </span>
                    <input
                      type="text"
                      value={defaultPrefix}
                      onChange={(e) => setDefaultPrefix(e.target.value)}
                      placeholder="app/configs/"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </label>
                </div>

                <label className="flex items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={forcePathStyle}
                    onChange={(e) => setForcePathStyle(e.target.checked)}
                    className="mt-0.5 accent-accent"
                  />
                  <span>
                    <span className="block text-[12px] font-medium text-text-primary">
                      Force path-style addressing
                    </span>
                    <span className="block text-[11px] text-text-muted mt-0.5">
                      Recommended for MinIO, Ceph, and most custom endpoints (<code>endpoint/bucket</code> instead of <code>bucket.endpoint</code>).
                    </span>
                  </span>
                </label>
              </section>
            )}

            {/* Authentication */}
            <section id="nk-ws-section-auth" className="space-y-4 scroll-mt-6">
              <div className="border-b border-border-subtle pb-2">
                <h2 className="text-[13px] font-semibold text-text-primary">Authentication</h2>
                <p className="text-[11.5px] text-text-muted mt-0.5">
                  Choose how requests are signed against the S3 endpoint.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {AUTH_PROVIDERS.map((p) => (
                  <button
                    key={p.type}
                    type="button"
                    disabled={!p.available}
                    onClick={() => setAuthType(p.type)}
                    className={`text-left p-3 rounded border transition-colors ${
                      authType === p.type
                        ? 'border-accent bg-accent-soft'
                        : 'border-border-subtle bg-bg-surface/50 hover:border-border-strong'
                    } ${!p.available ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[12px] font-medium text-text-primary">{p.label}</span>
                      {p.badge && (
                        <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-bg-elevated text-text-muted">
                          {p.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-text-muted mt-1 leading-snug">{p.description}</p>
                  </button>
                ))}
              </div>

              {authType === 'access-key' && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-[12px] font-medium text-text-secondary">
                        Access Key ID
                      </span>
                      <input
                        type="text"
                        value={accessKeyId}
                        onChange={(e) => setAccessKeyId(e.target.value)}
                        placeholder="AKIA..."
                        autoComplete="off"
                        className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                        required
                      />
                    </label>

                    <label className="block">
                      <span className="text-[12px] font-medium text-text-secondary">
                        Secret Access Key
                      </span>
                      <div className="relative mt-1.5">
                        <input
                          type={showSecret ? 'text' : 'password'}
                          value={secretAccessKey}
                          onChange={(e) => setSecretAccessKey(e.target.value)}
                          placeholder="••••••••••••••••"
                          autoComplete="off"
                          className="w-full pr-9 pl-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowSecret((s) => !s)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                          aria-label={showSecret ? 'Hide secret key' : 'Show secret key'}
                        >
                          {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </label>
                  </div>

                  <label className="block">
                    <span className="text-[12px] font-medium text-text-secondary">
                      Session Token{' '}
                      <span className="text-text-muted font-normal">(optional, temporary STS credentials)</span>
                    </span>
                    <input
                      type="password"
                      value={sessionToken}
                      onChange={(e) => setSessionToken(e.target.value)}
                      placeholder="Optional temporary token"
                      autoComplete="off"
                      className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* SSE-C */}
            <section id="nk-ws-section-ssec" className="space-y-4 scroll-mt-6">
              <div className="border-b border-border-subtle pb-2 flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-[13px] font-semibold text-text-primary">SSE-C Encryption</h2>
                  <p className="text-[11.5px] text-text-muted mt-0.5">
                    Default customer-provided AES-256 key applied to uploads, previews, downloads, and saves.
                  </p>
                </div>
                <label className="flex items-center gap-2 text-[12px] text-text-secondary cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={useDefaultSseC}
                    onChange={(e) => setUseDefaultSseC(e.target.checked)}
                    className="accent-accent"
                  />
                  Enable default key
                </label>
              </div>

              {useDefaultSseC && (
                <div className="space-y-4 pt-1">
                  {httpWarning && (
                    <div className="flex items-start gap-2 text-[12px] text-warning bg-warning/10 border border-warning/30 rounded-md p-3">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        This endpoint uses plain <code>http://</code>. S3-compatible servers typically reject SSE-C without TLS (HTTPS).
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-[12px] font-medium text-text-secondary">Key label</span>
                      <input
                        type="text"
                        value={sseCLabel}
                        onChange={(e) => setSseCLabel(e.target.value)}
                        placeholder="Prod AES Key"
                        className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] text-text-primary focus:outline-none focus:border-accent"
                      />
                    </label>

                    <label className="block">
                      <span className="text-[12px] font-medium text-text-secondary">
                        Input format
                      </span>
                      <select
                        value={sseCFormat}
                        onChange={(e) => setSseCFormat(e.target.value as SseCKeyFormat)}
                        className="mt-1.5 w-full px-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] text-text-primary focus:outline-none focus:border-accent"
                      >
                        <option value="base64">Base64 (32 bytes / 256-bit)</option>
                        <option value="hex">Hex (64 characters)</option>
                        <option value="passphrase">Passphrase (SHA-256 derived)</option>
                      </select>
                    </label>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-medium text-text-secondary">Key value</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSseCFormat('base64');
                          setSseCValue(generateRandomSseCBase64());
                          setShowSseCValue(true);
                        }}
                        className="flex items-center gap-1 text-[11.5px] text-accent hover:text-accent-hover"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Generate 256-bit key
                      </button>
                    </div>
                    <div className="relative mt-1.5">
                      <input
                        type={showSseCValue ? 'text' : 'password'}
                        value={sseCValue}
                        onChange={(e) => setSseCValue(e.target.value)}
                        placeholder={
                          sseCFormat === 'base64'
                            ? '44-character base64 string…'
                            : sseCFormat === 'hex'
                              ? '64 hexadecimal characters…'
                              : 'Passphrase derived via SHA-256…'
                        }
                        className="w-full pr-9 pl-3 py-1.5 rounded border border-border-strong bg-bg-input text-[12.5px] font-mono text-text-primary focus:outline-none focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSseCValue((s) => !s)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                        aria-label={showSseCValue ? 'Hide key' : 'Show key'}
                      >
                        {showSseCValue ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Danger Zone */}
            {!isNew && !isUnlockMode && existing && (
              <section id="nk-ws-section-danger" className="space-y-4 scroll-mt-6">
                <div className="border-b border-danger/30 pb-2">
                  <h2 className="text-[13px] font-semibold text-danger">Danger zone</h2>
                </div>

                <div className="flex items-center justify-between gap-4 p-4 rounded-md border border-danger/30 bg-danger/5">
                  <div>
                    <div className="text-[12.5px] font-medium text-text-primary">
                      Delete this workspace
                    </div>
                    <div className="text-[11.5px] text-text-muted mt-0.5">
                      Removes the saved configuration and credentials from this browser. Does not affect files in S3.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Delete workspace "${existing.config.name}"?`)) {
                        deleteWorkspace(existing.config.id);
                        goBack();
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded border border-danger/40 text-danger text-[12px] font-medium hover:bg-danger/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </section>
            )}
          </form>
        </main>
      </div>
    </div>
  );
}
