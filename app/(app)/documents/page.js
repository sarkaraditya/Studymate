'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import { api } from '@/lib/ask';
import { uploadDocumentFile } from '@/lib/client-extract';

const TYPES = ['All', 'Notes', 'Books', 'Slides'];

export default function Documents() {
  const [docs, setDocs] = useState(null);
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [menuOpen, setMenuOpen] = useState(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef(null);

  // Fetch documents from the backend database
  function loadDocs() {
    const params = new URLSearchParams();
    if (filter !== 'All') params.set('type', filter);
    if (q.trim()) params.set('q', q.trim());

    api(`/api/documents?${params.toString()}`)
      .then((r) => setDocs(r.documents || []))
      .catch((err) => {
        console.error(err);
        setDocs([]);
      });
  }

  useEffect(() => {
    const t = setTimeout(loadDocs, 200);
    return () => clearTimeout(t);
  }, [filter, q]);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    function handleClickOutside() {
      setMenuOpen(null);
    }
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  const flash = (msg, duration = 3500) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), duration);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  const count = (t) => (t === 'All' ? docs?.length ?? 0 : docs?.filter((d) => d.type === t).length ?? 0);
  const rows = docs || [];

  async function upload(e) {
    const f = e.target.files?.[0];
    if (!f) return;

    setUploading(true);
    setUploadError('');
    flash(`Uploading & parsing "${f.name}"…`, 15000);

    try {
      const document = await uploadDocumentFile(f, filter !== 'All' ? filter : '');
      setDocs((prev) => [document, ...(prev || []).filter((x) => x.id !== document.id)]);
      flash(`"${f.name}" ready to chat!`);
    } catch (err) {
      console.error('[Upload error]', err);
      const message = err?.message || 'Failed to upload document.';
      setUploadError(message);
      flash(`Error: ${message}`, 6000);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  async function deleteDoc(id, name) {
    if (!confirm(`Are you sure you want to delete "${name}"?`)) return;

    try {
      await api(`/api/documents/${id}`, { method: 'DELETE' });
      setDocs((prev) => (prev || []).filter((d) => d.id !== id));
      setMenuOpen(null);
      flash(`Deleted "${name}"`);
    } catch (err) {
      flash(`Error: ${err.message}`);
    }
  }

  return (
    <>
      <div className="mhead">
        <div>
          <h1>My Documents</h1>
          <p>Upload your notes or PDFs. StudyMate extracts their text so the AI Tutor can chat with them.</p>
        </div>
        <label className="btn pri" style={{ cursor: uploading ? 'wait' : 'pointer', opacity: uploading ? 0.7 : 1 }}>
          <Icon n="plus" size={16} />
          {uploading ? 'Processing…' : 'Upload Document'}
          <input
            type="file"
            hidden
            accept=".pdf,.txt,.md,.ppt,.pptx,.csv"
            disabled={uploading}
            onChange={upload}
          />
        </label>
      </div>

      {uploadError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 16px',
            marginBottom: 14,
            borderRadius: 12,
            background: 'var(--pdf)',
            color: 'var(--pdfc)',
            border: '1px solid var(--pdfc)',
            fontSize: 14,
          }}
        >
          <span>{uploadError}</span>
          <button
            type="button"
            onClick={() => setUploadError('')}
            style={{ background: 'none', border: 0, color: 'inherit', fontWeight: 700 }}
            aria-label="Dismiss error"
          >
            ✕
          </button>
        </div>
      )}

      <div className="card" style={{ padding: '18px 22px' }}>
        <div className="tools">
          {TYPES.map((t) => (
            <button
              key={t}
              className={'pill' + (filter === t ? ' on' : '')}
              onClick={() => setFilter(t)}
            >
              {t} ({count(t)})
            </button>
          ))}
          <label className="search">
            <Icon n="search" size={16} />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search documents…"
              aria-label="Search documents"
            />
          </label>
        </div>

        {docs === null ? (
          <div className="empty">Loading your documents…</div>
        ) : rows.length === 0 ? (
          <div className="empty">
            {q
              ? 'No documents match your search.'
              : 'No documents uploaded yet. Click "Upload Document" above to upload your notes or PDFs!'}
          </div>
        ) : (
          rows.map((d) => (
            <div key={d.id} className="doc">
              <span className="pdf">{d.name.endsWith('.pdf') ? 'PDF' : 'DOC'}</span>
              <div className="t">
                <b>{d.name}</b>
                <span>
                  {d.pages || '1 page'} • Uploaded {new Date(d.createdAt).toLocaleDateString()}
                </span>
              </div>

              <Link className="btn out" href={`/tutor?doc=${d.id}`}>
                <Icon n="chat" size={16} />
                Chat
              </Link>

              <button
                className="btn danger"
                aria-label={`Delete ${d.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  deleteDoc(d.id, d.name);
                }}
              >
                Delete
              </button>

              <div style={{ position: 'relative' }}>
                <button
                  className="iconbtn"
                  aria-label="More options"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(menuOpen === d.id ? null : d.id);
                  }}
                >
                  <Icon n="dots" />
                </button>

                {menuOpen === d.id && (
                  <div
                    className="card"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: '100%',
                      marginTop: 4,
                      zIndex: 50,
                      minWidth: 160,
                      boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                      padding: 6,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Link
                      className="btn"
                      href={`/tutor?doc=${d.id}`}
                      style={{ border: 0, justifyContent: 'flex-start', padding: '8px 12px', fontSize: 13 }}
                    >
                      <Icon n="chat" size={15} />
                      Chat with PDF
                    </Link>
                    <button
                      className="btn"
                      style={{
                        border: 0,
                        justifyContent: 'flex-start',
                        padding: '8px 12px',
                        fontSize: 13,
                        color: 'var(--pdfc)',
                      }}
                      onClick={() => deleteDoc(d.id, d.name)}
                    >
                      Delete Document
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
