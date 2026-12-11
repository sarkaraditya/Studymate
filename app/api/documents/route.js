import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { currentUserId, unauthorized, bad } from '@/lib/api';
import { extractDocumentText, sanitizeText } from '@/lib/documents';

export const dynamic = 'force-dynamic';

const VALID_TYPES = new Set(['Notes', 'Books', 'Slides']);

function resolveDocType(requestedType, filename) {
  if (requestedType && VALID_TYPES.has(requestedType)) return requestedType;
  const ext = (filename || '').split('.').pop().toLowerCase();
  return /ppt|pptx/.test(ext) ? 'Slides' : ext === 'pdf' ? 'Books' : 'Notes';
}

const DOC_SELECT = {
  id: true,
  name: true,
  type: true,
  pages: true,
  fileSize: true,
  createdAt: true,
  updatedAt: true,
};

// GET /api/documents?q=search&type=All|Notes|Books|Slides
export async function GET(req) {
  const userId = await currentUserId();
  if (!userId) return unauthorized();

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q')?.trim();
  const type = searchParams.get('type');

  const where = {
    userId,
    ...(type && type !== 'All' ? { type } : {}),
    ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
  };

  const documents = await prisma.document.findMany({
    where,
    orderBy: { updatedAt: 'desc' },
    select: DOC_SELECT,
  });

  return NextResponse.json({ documents });
}

// POST /api/documents (JSON { name, content, pages, type, fileSize } or FormData with 'file' and optional 'type')
export async function POST(req) {
  try {
    const userId = await currentUserId();
    if (!userId) {
      console.warn('[documents] POST unauthorized - user is not signed in');
      return unauthorized();
    }

    const contentType = req.headers.get('content-type') || '';
    let filename = 'document.pdf';
    let docType;
    let pages = '1 page';
    let text = '';
    let fileSize = null;

    if (contentType.includes('application/json')) {
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object') {
        return bad('Invalid document payload.');
      }

      filename = sanitizeText(body.name || 'document.pdf', 255) || 'document.pdf';
      text = sanitizeText(body.content || '');
      pages = sanitizeText(body.pages || '1 page', 64) || '1 page';
      docType = resolveDocType(body.type, filename);
      fileSize = Number.isFinite(Number(body.fileSize)) && Number(body.fileSize) >= 0
        ? Math.round(Number(body.fileSize))
        : null;

      if (!text) {
        text = `Document: ${filename}`;
      }
    } else {
      const formData = await req.formData();
      const file = formData.get('file');

      if (!file || typeof file === 'string') {
        return bad('No file was received. Please select a valid document.');
      }

      filename = sanitizeText(file.name || 'document.pdf', 255) || 'document.pdf';
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);

      if (buffer.length === 0) {
        return bad('The uploaded file is empty.');
      }

      const extracted = await extractDocumentText(buffer, filename);
      text = sanitizeText(extracted.text || '');
      pages = sanitizeText(extracted.pages || '1 page', 64) || '1 page';
      docType = resolveDocType(formData.get('type'), filename);
      fileSize = buffer.length;
    }

    const document = await prisma.document.create({
      data: {
        userId,
        name: filename,
        type: docType,
        pages,
        content: text,
        fileSize,
      },
      select: DOC_SELECT,
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    if (err?.code === 'P2003') {
      return NextResponse.json(
        { error: 'Your session is no longer valid. Please sign in again.' },
        { status: 401 }
      );
    }
    console.error('[documents] Upload error:', err);
    return NextResponse.json({ error: err.message || 'Upload failed.' }, { status: 500 });
  }
}
