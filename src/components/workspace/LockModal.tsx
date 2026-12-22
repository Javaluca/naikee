import React, { useState } from 'react';
import { Lock, ShieldCheck, Unlock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../ui/Modal';

export function LockModal() {
  const {
    showLockModal,
    setShowLockModal,
    store,
    vaultLocked,
    unlockVault,
    lockVault,
    enableVault,
    disableVault,
  } = useApp();

  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setPassphrase('');
    setConfirmPassphrase('');
    setError(null);
  };

  const handleClose = () => {
    reset();
    setShowLockModal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (store.vault.enabled && vaultLocked) {
        const ok = await unlockVault(passphrase);
        if (!ok) {
          setError('Incorrect master passphrase.');
          return;
        }
        handleClose();
      } else if (!store.vault.enabled) {
        if (passphrase.length < 6) {
          setError('Passphrase must be at least 6 characters.');
          return;
        }
        if (passphrase !== confirmPassphrase) {
          setError('Passphrases do not match.');
          return;
        }
        await enableVault(passphrase);
        handleClose();
      } else {
        const ok = await disableVault(passphrase);
        if (!ok) {
          setError('Incorrect master passphrase.');
          return;
        }
        handleClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const title = store.vault.enabled
    ? vaultLocked
      ? 'Unlock Encrypted Vault'
      : 'Manage Master Passphrase'
    : 'Encrypt Workspace Secrets';

  return (
    <Modal
      open={showLockModal}
      onClose={handleClose}
      size="sm"
      title={title}
      subtitle="Uses Web Crypto PBKDF2-SHA256 (210k iterations) + AES-GCM 256-bit encryption."
    >
      {store.vault.enabled && !vaultLocked ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-success/10 border border-success/30 text-xs text-success">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Your vault is currently unlocked. Stored secrets remain encrypted on disk in this browser.
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              lockVault();
              handleClose();
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg bg-warning/15 border border-warning/40 text-warning text-xs font-semibold hover:bg-warning/25 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Lock Vault Now
          </button>

          <form onSubmit={handleSubmit} className="border-t border-border-subtle pt-4 space-y-3">
            <div className="text-xs font-medium text-text-secondary">
              Remove master passphrase (decrypt stored secrets):
            </div>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Current master passphrase"
              className="w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm text-text-primary focus:outline-none focus:border-accent"
              required
            />
            {error && <div className="text-xs text-danger">{error}</div>}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2 rounded-lg border border-danger/40 text-danger text-xs font-medium hover:bg-danger/10 transition-colors disabled:opacity-50"
            >
              {busy ? 'Decrypting…' : 'Disable Encryption'}
            </button>
          </form>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-text-secondary">
              {vaultLocked ? 'Enter Master Passphrase' : 'New Master Passphrase'}
            </span>
            <input
              type="password"
              autoFocus
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="••••••••••••"
              className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm text-text-primary focus:outline-none focus:border-accent"
              required
            />
          </label>

          {!store.vault.enabled && (
            <label className="block">
              <span className="text-xs font-medium text-text-secondary">Confirm Passphrase</span>
              <input
                type="password"
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="••••••••••••"
                className="mt-1 w-full px-3 py-2 rounded-lg border border-border-strong bg-bg-base text-sm text-text-primary focus:outline-none focus:border-accent"
                required
              />
            </label>
          )}

          {error && (
            <div className="p-2.5 rounded-lg bg-danger/10 border border-danger/30 text-xs text-danger">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full flex items-center justify-center gap-2 py-2 rounded bg-accent text-accent-fg text-xs font-medium hover:bg-accent-hover transition-colors disabled:opacity-50"
          >
            {vaultLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            {busy
              ? 'Working…'
              : vaultLocked
                ? 'Unlock Vault'
                : 'Encrypt Stored Secrets'}
          </button>
        </form>
      )}
    </Modal>
  );
}
