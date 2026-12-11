import zlib from 'zlib';

const MAX_EXTRACTED_CHARS = 250_000;

/**
 * Strip null bytes, invalid UTF-16 surrogates, and control characters
 * that PostgreSQL UTF-8 text columns reject (e.g. 0x00).
 */
export function sanitizeText(input, maxLength = MAX_EXTRACTED_CHARS) {
  if (input === null || input === undefined) return '';
  let str = String(input);

  // Remove NULL bytes and non-printable control chars (keep \t, \n, \r)
  str = str.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  // Fix any unpaired UTF-16 surrogates so PostgreSQL UTF-8 encoding never fails
  if (typeof str.toWellFormed === 'function') {
    str = str.toWellFormed();
  } else {
    str = str.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?:[^\uD800-\uDBFF]|^)[\uDC00-\uDFFF]/g, (m) =>
      m.length === 2 ? m[0] : ''
    );
  }

  // Collapse runs of 3+ blank lines and trailing spaces per line
  str = str.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

  if (str.length > maxLength) {
    str = str.slice(0, maxLength);
  }
  return str;
}

export function formatPages(count) {
  const n = Math.max(1, Number.isFinite(count) ? Math.round(count) : 1);
  return `${n} ${n === 1 ? 'page' : 'pages'}`;
}

function decodePdfLiteral(rawStr) {
  // Handle UTF-16BE BOM (\xFE\xFF)
  if (rawStr.startsWith('\xFE\xFF')) {
    const bytes = Buffer.from(rawStr.slice(2), 'latin1');
    const swapped = Buffer.alloc(bytes.length - (bytes.length % 2));
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      swapped[i] = bytes[i + 1];
      swapped[i + 1] = bytes[i];
    }
    return swapped.toString('utf16le');
  }
  return rawStr
    .replace(/\\([()\\])/g, '$1')
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '\t')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function parsePdfStreams(buffer) {
  const content = buffer.toString('latin1');
  const fullText = [];

  // Match stream ... endstream blocks with flexible line endings
  const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]*endstream/g;
  let match;

  while ((match = streamRegex.exec(content)) !== null) {
    const streamData = Buffer.from(match[1], 'latin1');

    let decompressed;
    try {
      decompressed = zlib.inflateSync(streamData).toString('latin1');
    } catch {
      try {
        decompressed = zlib.inflateRawSync(streamData).toString('latin1');
      } catch {
        decompressed = streamData.toString('latin1');
      }
    }

    const btRegex = /BT\s+([\s\S]*?)\s+ET/g;
    let btMatch;
    while ((btMatch = btRegex.exec(decompressed)) !== null) {
      const block = btMatch[1];

      const tjRegex = /\(((?:\\[\s\S]|[^)])*)\)\s*(?:Tj|'|")/g;
      let tjMatch;
      while ((tjMatch = tjRegex.exec(block)) !== null) {
        const str = sanitizeText(decodePdfLiteral(tjMatch[1]));
        if (str) fullText.push(str);
      }

      const arrayRegex = /\[((?:\\[\s\S]|[^\]])*)\]\s*TJ/g;
      let arrMatch;
      while ((arrMatch = arrayRegex.exec(block)) !== null) {
        const inner = arrMatch[1];
        const innerStrRegex = /\(((?:\\[\s\S]|[^)])*)\)/g;
        let innerMatch;
        const arrParts = [];
        while ((innerMatch = innerStrRegex.exec(inner)) !== null) {
          const s = sanitizeText(decodePdfLiteral(innerMatch[1]));
          if (s) arrParts.push(s);
        }
        if (arrParts.length) fullText.push(arrParts.join(''));
      }
    }
  }

  const pageMatches = content.match(/\/Type\s*\/Page[^s]/g);
  const pages = pageMatches ? pageMatches.length : Math.max(1, Math.ceil(fullText.length / 60));

  return {
    text: sanitizeText(fullText.join(' ')),
    pages: formatPages(pages),
  };
}

export async function extractDocumentText(buffer, filename) {
  const ext = (filename || '').split('.').pop().toLowerCase();

  // Plain text / Markdown / Source code
  if (['txt', 'md', 'json', 'csv', 'js', 'py', 'java', 'cpp', 'c', 'html'].includes(ext)) {
    const text = sanitizeText(buffer.toString('utf-8'));
    const wordCount = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const estPages = Math.max(1, Math.ceil(wordCount / 350));
    return {
      text: text || `Document: ${filename}`,
      pages: formatPages(estPages),
    };
  }

  // PDF extraction
  if (ext === 'pdf') {
    // 1. Primary: pdf-parse (handles FlateDecode, CID fonts, ToUnicode CMaps, UTF-16, etc.)
    let parser;
    try {
      const { PDFParse } = await import('pdf-parse');
      parser = new PDFParse({ data: new Uint8Array(buffer) });
      const result = await parser.getText({ pageJoiner: '' });
      const clean = sanitizeText(result?.text || '');
      const total = Number(result?.total) || 1;
      return {
        text: clean || `Document: ${filename}. (Scanned or image-based PDF — no selectable text found)`,
        pages: formatPages(total),
      };
    } catch (err) {
      if (err?.name === 'PasswordException' || /password/i.test(err?.message || '')) {
        throw new Error('This PDF is password-protected. Please unlock it before uploading.');
      }
      console.warn('[extractDocumentText] pdf-parse failed, using fallback:', err?.message || err);
    } finally {
      if (parser) {
        await parser.destroy().catch(() => {});
      }
    }

    // 2. Fallback: stream regex parser
    try {
      const result = parsePdfStreams(buffer);
      if (result.text && result.text.length > 20) {
        return result;
      }
    } catch (err) {
      console.warn('[extractDocumentText] PDF stream fallback error:', err?.message || err);
    }

    // 3. Last-resort fallback: printable strings from buffer
    const raw = buffer.toString('latin1');
    const matches = raw.match(/[A-Za-z0-9\s.,;:'"?!()\-]{4,}/g) || [];
    const filteredText = sanitizeText(
      matches
        .map((s) => s.trim())
        .filter((s) => s.length > 5 && !s.startsWith('/'))
        .join(' '),
      50_000
    );

    const pageCountMatch = raw.match(/\/Type\s*\/Page[^s]/g);
    const pages = formatPages(pageCountMatch ? pageCountMatch.length : 1);

    return {
      text: filteredText || `Document: ${filename}. (Scanned or image-based PDF)`,
      pages,
    };
  }

  // Generic fallback
  const rawText = sanitizeText(buffer.toString('utf-8').replace(/[^\x20-\x7E\n\r\t]/g, ' '));
  const wordCount = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
  const estPages = Math.max(1, Math.ceil(wordCount / 350));
  return {
    text: rawText || `Uploaded document: ${filename}`,
    pages: formatPages(estPages),
  };
}
