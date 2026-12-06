'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import Icon from '@/components/Icon';

const STORAGE_KEY = 'studymate_recent_accounts';

function readRecentAccounts() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((a) => a && typeof a.email === 'string') : [];
  } catch {
    return [];
  }
}

export default function AccountMenu({ user }) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [recentAccounts, setRecentAccounts] = useState([]);
  const wrapRef = useRef(null);

  const displayName = user?.name || user?.email?.split('@')[0] || 'Student';
  const email = user?.email || '';
  const initial = (displayName || email || '?')[0].toUpperCase();

  // Record active account in localStorage so user can see/switch recent accounts
  useEffect(() => {
    if (!email) return;
    try {
      const prev = readRecentAccounts().filter((a) => a.email !== email);
      const next = [{ name: user?.name || displayName, email, image: user?.image || null }, ...prev].slice(0, 4);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setRecentAccounts(prev);
    } catch {}
  }, [email, user?.name, user?.image, displayName]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    function onMouseDown(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function handleAddAccount(targetEmail) {
    setOpen(false);
    const dest = targetEmail ? `/login?email=${encodeURIComponent(targetEmail)}` : '/login';
    signOut({ callbackUrl: dest });
  }

  function handleSignOutAll() {
    setOpen(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
    signOut({ callbackUrl: '/' });
  }

  return (
    <div ref={wrapRef} className="acct-wrap">
      <button
        type="button"
        className="top-user"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Account menu"
      >
        {user?.image ? (
          <img src={user.image} alt={displayName} className="avatar" style={{ objectFit: 'cover' }} />
        ) : (
          <span className="avatar" aria-hidden="true">{initial}</span>
        )}
        <span className="top-user-name">{displayName}</span>
      </button>

      {open && (
        <div className="acct-pop" role="dialog" aria-label="Account menu">
          <div className="acct-pop-top">
            <button
              type="button"
              className="acct-close"
              onClick={() => setOpen(false)}
              aria-label="Close account menu"
            >
              <Icon n="x" size={18} />
            </button>
          </div>

          <div className="acct-group">
            {/* Active signed-in user */}
            <div className="acct-card acct-active">
              <div className="acct-av-wrap">
                <div className="acct-av-ring">
                  {user?.image ? (
                    <img src={user.image} alt={displayName} className="acct-av" style={{ objectFit: 'cover' }} />
                  ) : (
                    <span className="acct-av acct-av-init" aria-hidden="true">{initial}</span>
                  )}
                </div>
                <Link
                  href="/settings"
                  className="acct-edit"
                  onClick={() => setOpen(false)}
                  aria-label="Edit account details"
                  title="Edit account details"
                >
                  <Icon n="edit" size={12} />
                </Link>
              </div>

              <div className="acct-info">
                <b>{displayName}</b>
                {email && <small>{email}</small>}
                <span className="acct-badge">Student</span>
              </div>

              <button
                type="button"
                className="acct-chev"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-label={expanded ? 'Collapse account options' : 'Expand account options'}
              >
                <Icon n={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
              </button>
            </div>

            {expanded && (
              <>
                {recentAccounts.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    className="acct-card acct-row"
                    onClick={() => handleAddAccount(acc.email)}
                  >
                    {acc.image ? (
                      <img src={acc.image} alt={acc.name || acc.email} className="acct-av-sm" style={{ objectFit: 'cover' }} />
                    ) : (
                      <span className="acct-av-sm acct-av-init" aria-hidden="true">
                        {(acc.name || acc.email || '?')[0].toUpperCase()}
                      </span>
                    )}
                    <span className="acct-row-text">
                      <b>{acc.name || acc.email}</b>
                      <small>{acc.email}</small>
                    </span>
                    <span className="acct-status">Switch</span>
                  </button>
                ))}

                <button
                  type="button"
                  className="acct-card acct-row"
                  onClick={() => handleAddAccount()}
                >
                  <span className="acct-row-ic">
                    <Icon n="plus" size={18} />
                  </span>
                  <span className="acct-row-label">Add another account</span>
                </button>

                <button
                  type="button"
                  className="acct-card acct-row"
                  onClick={handleSignOutAll}
                >
                  <span className="acct-row-ic">
                    <Icon n="logout" size={18} />
                  </span>
                  <span className="acct-row-label">
                    {recentAccounts.length > 0 ? 'Sign out of all accounts' : 'Sign out'}
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="acct-pills">
            <Link href="/settings" className="acct-pill" onClick={() => setOpen(false)}>
              <span className="acct-pill-ic"><Icon n="user" size={18} /></span>
              <span>Manage your StudyMate Account</span>
            </Link>
            <Link href="/dashboard" className="acct-pill" onClick={() => setOpen(false)}>
              <span className="acct-pill-ic"><Icon n="spark" size={18} /></span>
              <span>Go to Dashboard</span>
            </Link>
            <Link href="/settings" className="acct-pill" onClick={() => setOpen(false)}>
              <span className="acct-pill-ic"><Icon n="gear" size={18} /></span>
              <span>Settings</span>
            </Link>
          </div>

          <div className="acct-foot">
            <Link href="/tutor" onClick={() => setOpen(false)}>AI Tutor</Link>
            <span aria-hidden="true">·</span>
            <Link href="/notes" onClick={() => setOpen(false)}>Notes</Link>
            <span aria-hidden="true">·</span>
            <Link href="/history" onClick={() => setOpen(false)}>History</Link>
          </div>
        </div>
      )}
    </div>
  );
}
