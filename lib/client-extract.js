'use client';

const MAX_SERVER_FORM_BYTES = 4 * 1024 * 1024; // Keep below Vercel's 4.5 MB serverless limit
const MAX_CLIENT_TEXT_CHARS = 250_000;
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'json', 'csv', 'js', 'py', 'java', 'cpp', 'c', 'html']);

function sanitizeClientText(input, maxLength = MAX_CLIENT_TEXT_CHARS) {
  if (!input) return '';
  let str = String(input)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (str.length > maxLength) {
    str = str.slice(0, maxLength);
  }
  return str;
}

function formatPages(count) {
  const n = Math.max(1, Number.isFinite(count) ? Math.round(count) : 1);
  return `${n} ${n === 1 ? 'page' : 'pages'}`;
}

async function readErrorMessage(res) {
  if (res.status === 401) {
    if (typeof window !== 'undefined') window.location.href = '/login';
    return 'Please sign in again.';
  }
  if (res.status === 413) {
    return 'File is too large for direct server upload. Please try a smaller file or a standard PDF.';
  }

  const raw = await res.text().catch(() => '');
  if (raw) {
    try {
      const data = JSON.parse(raw);
      if (data?.error) return data.error;
    } catch {
      return raw.replace(/<[^>]+>/g, ' ').trim().slice(0, 140) || `Upload failed (${res.status})`;
    }
  }
  return `Upload failed (${res.status})`;
}

async function extractPdfClientSide(file) {
  const { PDFParse } = await import('pdf-parse');
  PDFParse.setWorker('/pdf.worker.mjs');

  const arrayBuffer = await file.arrayBuffer();
  const parser = new PDFParse({ data: new Uint8Array(arrayBuffer) });

  try {
    const result = await parser.getText({ pageJoiner: '' });
    const text = sanitizeClientText(result?.text || '');
    const total = Number(result?.total) || 1;
    return {
      text: text || `Document: ${file.name}. (Scanned or image-based PDF — no selectable text found)`,
      pages: formatPages(total),
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

/**
 * Extracts text client-side for PDFs & plain-text files so large files
 * never hit Vercel's 4.5 MB body limit, falling back to FormData for small
 * non-PDF files or edge cases.
 */
export async function uploadDocumentFile(file, type = '') {
  if (!file) throw new Error('No file selected.');
  if (file.size === 0) throw new Error('The selected file is empty.');

  const filename = file.name || 'document.pdf';
  const ext = filename.split('.').pop().toLowerCase();
  const isPdf = ext === 'pdf' || file.type === 'application/pdf';

  let extracted = null;

  if (TEXT_EXTENSIONS.has(ext)) {
    const raw = sanitizeClientText(await file.text());
    const wordCount = raw ? raw.split(/\s+/).filter(Boolean).length : 0;
    extracted = {
      text: raw || `Document: ${filename}`,
      pages: formatPages(Math.ceil(wordCount / 350)),
    };
  } else if (isPdf) {
    try {
      extracted = await extractPdfClientSide(file);
    } catch (err) {
      if (err?.name === 'PasswordException' || /password/i.test(err?.message || '')) {
        throw new Error('This PDF is password-protected. Please unlock it before uploading.');
      }
      console.warn('[uploadDocumentFile] Client PDF parse failed, checking server fallback:', err);
      if (file.size > MAX_SERVER_FORM_BYTES) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        throw new Error(
          `Could not extract text from "${filename}" (${mb} MB). Please verify it is a valid, unencrypted PDF.`
        );
      }
    }
  } else if (file.size > MAX_SERVER_FORM_BYTES) {
    throw new Error('Files larger than 4 MB are only supported for PDF and text documents.');
  }

  let res;
  if (extracted) {
    res = await fetch('/api/documents', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: filename,
        type,
        pages: extracted.pages,
        content: extracted.text,
        fileSize: file.size,
      }),
    });
  } else {
    const formData = new FormData();
    formData.append('file', file);
    if (type) formData.append('type', type);
    res = await fetch('/api/documents', {
      method: 'POST',
      body: formData,
    });
  }

  if (!res.ok) {
    throw new Error(await readErrorMessage(res));
  }

  const data = await res.json();
  return data.document;
}
