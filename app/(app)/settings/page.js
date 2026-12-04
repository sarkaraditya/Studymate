'use client';

import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import Icon from '@/components/Icon';
import { api } from '@/lib/ask';

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '—';

export default function SettingsPage() {
  const { data: session, update } = useSession();
  const sessionUser = session?.user;

  const [account, setAccount] = useState(null);
  const [name, setName] = useState(sessionUser?.name || '');
  const [savingName, setSavingName] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2800);
  };

  useEffect(() => {
    let live = true;
    api('/api/account')
      .then((res) => {
        if (!live) return;
        setAccount(res.account);
        setName(res.account.name || '');
      })
      .catch((err) => {
        if (live) setError(err.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, []);

  async function handleSaveName(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Display name cannot be empty.');
      return;
    }
    setError('');
    setSavingName(true);
    try {
      const res = await api('/api/account', {
        method: 'PATCH',
        body: { name: trimmed },
      });
      setAccount((prev) => (prev ? { ...prev, name: res.account.name } : res.account));
      await update({ name: res.account.name });
      flash('Account details updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingName(false);
    }
  }

  const displayUser = account || sessionUser;
  const initial = (displayUser?.name || displayUser?.email || '?')[0].toUpperCase();

  return (
    <>
      <div className="mhead">
        <div>
          <h1>Settings</h1>
          <p>Manage your account details.</p>
        </div>
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--pdfc)', margin: '0 0 14px', fontSize: 14 }}>
          {error}
        </p>
      )}

      <div className="settings-grid">
        <section className="card settings-card">
          <div className="settings-card-head">
            <span className="settings-ic">
              <Icon n="user" />
            </span>
            <div>
              <h2>Account Details</h2>
              <p>Your profile information and sign-in details.</p>
            </div>
          </div>

          <div className="settings-profile">
            {displayUser?.image ? (
              <img
                src={displayUser.image}
                alt={displayUser.name || 'Account'}
                className="avatar"
                style={{ width: 52, height: 52, objectFit: 'cover' }}
              />
            ) : (
              <span className="avatar" style={{ width: 52, height: 52, fontSize: 20 }} aria-hidden="true">
                {initial}
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <b style={{ display: 'block', fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayUser?.name || 'Student'}
              </b>
              <small style={{ color: 'var(--muted)', fontSize: 13, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {displayUser?.email || '—'}
              </small>
            </div>
          </div>

          <form onSubmit={handleSaveName} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label className="pl-field" htmlFor="settings-name">
              <span>Display Name</span>
              <div style={{ display: 'flex', gap: 10 }}>
                <input
                  id="settings-name"
                  type="text"
                  className="pl-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  maxLength={80}
                  disabled={loading || savingName}
                />
                <button
                  type="submit"
                  className="btn pri"
                  disabled={loading || savingName || name.trim() === (account?.name || '').trim()}
                  style={{ flexShrink: 0 }}
                >
                  {savingName ? 'Saving…' : 'Save'}
                </button>
              </div>
            </label>
          </form>

          <div className="settings-meta">
            <div className="settings-meta-row">
              <span>Email</span>
              <b>{displayUser?.email || '—'}</b>
            </div>
            <div className="settings-meta-row">
              <span>Sign-in Method</span>
              <b>{loading ? 'Loading…' : account?.providers?.join(', ') || 'Account'}</b>
            </div>
            <div className="settings-meta-row">
              <span>Member Since</span>
              <b>{loading ? 'Loading…' : fmtDate(account?.createdAt)}</b>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
            <button type="button" className="btn danger" onClick={() => signOut({ callbackUrl: '/' })}>
              Sign out
            </button>
          </div>
        </section>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
