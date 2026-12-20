/* Mesin ZIP 100% Offline, Parser Impor Excel (.xlsx), & Builder Workbook OOXML (.xlsx) Multi-Sheet + Foto JPEG Tertanam */
(function (global) {
  'use strict';

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  const UTF8_ENC = new TextEncoder();
  const UTF8_DEC = new TextDecoder('utf-8', { fatal: false });

  function strToUtf8(s) {
    return UTF8_ENC.encode(String(s ?? ''));
  }

  function utf8ToStr(u8) {
    return UTF8_DEC.decode(u8);
  }

  function dataUrlToUint8Array(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const b64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    if (!b64) return null;
    try {
      const bin = atob(b64);
      const arr = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return arr;
    } catch (_) {
      return null;
    }
  }

  function uint8ArrayToBase64(u8) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  /* ====== RFC 1951 Pure-JS Inflate Fallback (untuk Safari iOS < 16.4 tanpa DecompressionStream) ====== */
  function inflateRawJs(src) {
    let bitPos = 0;
    const readBits = (n) => {
      let val = 0;
      for (let i = 0; i < n; i++) {
        const byteIdx = bitPos >> 3;
        const bit = byteIdx < src.length ? ((src[byteIdx] >> (bitPos & 7)) & 1) : 0;
        val |= bit << i;
        bitPos++;
      }
      return val;
    };
    const buildTree = (lengths) => {
      const maxBits = Math.max(0, ...lengths);
      if (maxBits === 0) return { codes: new Map(), maxBits: 0 };
      const blCount = new Int32Array(maxBits + 1);
      for (const l of lengths) if (l > 0) blCount[l]++;
      const nextCode = new Int32Array(maxBits + 1);
      let code = 0;
      for (let b = 1; b <= maxBits; b++) {
        code = (code + blCount[b - 1]) << 1;
        nextCode[b] = code;
      }
      const codes = new Map();
      for (let sym = 0; sym < lengths.length; sym++) {
        const l = lengths[sym];
        if (l > 0) {
          codes.set((l << 16) | nextCode[l], sym);
          nextCode[l]++;
        }
      }
      return { codes, maxBits };
    };
    const decodeSym = (tree) => {
      let code = 0;
      for (let len = 1; len <= tree.maxBits; len++) {
        code = (code << 1) | readBits(1);
        const sym = tree.codes.get((len << 16) | code);
        if (sym !== undefined) return sym;
      }
      throw new Error('Invalid deflate Huffman code');
    };
    const fixedLit = buildTree([
      ...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8),
    ]);
    const fixedDist = buildTree(Array(32).fill(5));
    const lenBase = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const lenExtra = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const distBase = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const distExtra = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    const clOrder = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

    const out = [];
    let bfinal = 0;
    while (!bfinal) {
      bfinal = readBits(1);
      const btype = readBits(2);
      if (btype === 0) {
        bitPos = (bitPos + 7) & ~7;
        const pos = bitPos >> 3;
        const len = src[pos] | (src[pos + 1] << 8);
        const start = pos + 4;
        for (let i = 0; i < len; i++) out.push(src[start + i]);
        bitPos = (start + len) << 3;
      } else if (btype === 1 || btype === 2) {
        let litTree = fixedLit;
        let distTree = fixedDist;
        if (btype === 2) {
          const hlit = readBits(5) + 257;
          const hdist = readBits(5) + 1;
          const hclen = readBits(4) + 4;
          const clLens = new Array(19).fill(0);
          for (let i = 0; i < hclen; i++) clLens[clOrder[i]] = readBits(3);
          const clTree = buildTree(clLens);
          const allLens = [];
          while (allLens.length < hlit + hdist) {
            const sym = decodeSym(clTree);
            if (sym < 16) {
              allLens.push(sym);
            } else if (sym === 16) {
              const rep = readBits(2) + 3;
              const prev = allLens[allLens.length - 1] || 0;
              for (let r = 0; r < rep; r++) allLens.push(prev);
            } else if (sym === 17) {
              const rep = readBits(3) + 3;
              for (let r = 0; r < rep; r++) allLens.push(0);
            } else if (sym === 18) {
              const rep = readBits(7) + 11;
              for (let r = 0; r < rep; r++) allLens.push(0);
            }
          }
          litTree = buildTree(allLens.slice(0, hlit));
          distTree = buildTree(allLens.slice(hlit, hlit + hdist));
        }
        while (true) {
          const sym = decodeSym(litTree);
          if (sym < 256) {
            out.push(sym);
          } else if (sym === 256) {
            break;
          } else {
            const li = sym - 257;
            const length = lenBase[li] + readBits(lenExtra[li]);
            const di = decodeSym(distTree);
            const dist = distBase[di] + readBits(distExtra[di]);
            for (let k = 0; k < length; k++) out.push(out[out.length - dist]);
          }
        }
      } else {
        throw new Error('Invalid deflate block type');
      }
    }
    return new Uint8Array(out);
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(bytes);
        writer.close();
        const resp = new Response(ds.readable);
        return new Uint8Array(await resp.arrayBuffer());
      } catch (_) {}
    }
    return inflateRawJs(bytes);
  }

  /**
   * Bangun arsip ZIP standar (STORED, method 0 — 100% kompatibel Excel/Numbers/Android ZipDecoder/Windows).
   * entries: [{ name: string, data: Uint8Array | string }]
   */
  function buildZipBytes(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);

    for (const ent of entries) {
      const nameBytes = strToUtf8(String(ent.name || '').replace(/\\/g, '/').replace(/^\/+/, ''));
      const dataBytes = ent.data instanceof Uint8Array ? ent.data : strToUtf8(ent.data || '');
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true); // UTF-8
      ldv.setUint16(8, 0, true); // STORED
      ldv.setUint16(10, dosTime, true);
      ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, size, true);
      ldv.setUint32(22, size, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, size, true);
      cdv.setUint32(24, size, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint16(30, 0, true);
      cdv.setUint16(32, 0, true);
      cdv.setUint16(34, 0, true);
      cdv.setUint16(36, 0, true);
      cdv.setUint32(38, 0, true);
      cdv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + size;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const c of centralParts) centralSize += c.length;

    const eocd = new Uint8Array(22);
    const edv = new DataView(eocd.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(4, 0, true);
    edv.setUint16(6, 0, true);
    edv.setUint16(8, entries.length, true);
    edv.setUint16(10, entries.length, true);
    edv.setUint32(12, centralSize, true);
    edv.setUint32(16, centralOffset, true);
    edv.setUint16(20, 0, true);

    const totalLen = centralOffset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let p = 0;
    for (const part of localParts) { out.set(part, p); p += part.length; }
    for (const part of centralParts) { out.set(part, p); p += part.length; }
    out.set(eocd, p);
    return out;
  }

  /**
   * Baca arsip ZIP (mendukung STORED method 0 dan DEFLATE method 8).
   * Mengembalikan Map<normalizedLowerPath, { name: originalName, data: Uint8Array }>
   */
  async function readZipBytes(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Cari End of Central Directory (EOCD 0x06054b50)
    let eocdPos = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) {
        eocdPos = i;
        break;
      }
    }
    if (eocdPos < 0) throw new Error('File ZIP tidak valid (EOCD tidak ditemukan).');

    const totalEntries = dv.getUint16(eocdPos + 10, true);
    let cdPos = dv.getUint32(eocdPos + 16, true);
    const result = new Map();

    for (let i = 0; i < totalEntries; i++) {
      if (cdPos + 46 > bytes.length || dv.getUint32(cdPos, true) !== 0x02014b50) break;
      const method = dv.getUint16(cdPos + 10, true);
      const compSize = dv.getUint32(cdPos + 20, true);
      const nameLen = dv.getUint16(cdPos + 28, true);
      const extraLen = dv.getUint16(cdPos + 30, true);
      const commentLen = dv.getUint16(cdPos + 32, true);
      const localOff = dv.getUint32(cdPos + 42, true);
      const name = utf8ToStr(bytes.subarray(cdPos + 46, cdPos + 46 + nameLen)).replace(/\\/g, '/');
      cdPos += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;
      if (localOff + 30 > bytes.length || dv.getUint32(localOff, true) !== 0x04034b50) continue;
      const lNameLen = dv.getUint16(localOff + 26, true);
      const lExtraLen = dv.getUint16(localOff + 28, true);
      const dataStart = localOff + 30 + lNameLen + lExtraLen;
      const rawSlice = bytes.subarray(dataStart, dataStart + compSize);

      let data;
      if (method === 0) {
        data = new Uint8Array(rawSlice);
      } else if (method === 8) {
        data = await inflateRaw(rawSlice);
      } else {
        throw new Error(`Metode kompresi ZIP tidak didukung (${method}).`);
      }
      result.set(name.toLowerCase(), { name, data });
    }
    return result;
  }

  /* ====== Port 1:1 lib/custom_xlsx_importer.dart (parseCustomExcelTemplateBytes) ====== */
  function decodeXmlEntities(input) {
    return String(input || '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }

  function colLettersToZeroBased(letters) {
    let col = 0;
    for (let i = 0; i < letters.length; i++) {
      const ch = letters.charCodeAt(i);
      if (ch >= 65 && ch <= 90) col = col * 26 + (ch - 64);
    }
    return col > 0 ? col - 1 : 0;
  }

  function colIndexToLetters(idx) {
    let n = idx + 1;
    let s = '';
    while (n > 0) {
      const r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function parseSharedStrings(xml) {
    const out = [];
    const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let si;
    while ((si = siRe.exec(xml)) !== null) {
      let buf = '';
      let tm;
      tRe.lastIndex = 0;
      while ((tm = tRe.exec(si[1] || '')) !== null) {
        buf += decodeXmlEntities(tm[1] || '');
      }
      out.push(buf.trim());
    }
    return out;
  }

  function parseSheetRows(sheetXml, shared) {
    const rowMap = new Map();
    let maxCol = 0;
    const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g;
    const rAttrRe = /\br="([A-Z]+)(\d+)"/;
    const rowAttrR = /\br="(\d+)"/;
    const tAttrRe = /\bt="([^"]+)"/;
    const vRe = /<v\b[^>]*>([\s\S]*?)<\/v>/;
    const tInlineRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;

    let fallbackRow = 1;
    let rm;
    while ((rm = rowRe.exec(sheetXml)) !== null) {
      const rNumM = rowAttrR.exec(rm[1] || '');
      const rowIdx = rNumM ? Number(rNumM[1]) : fallbackRow;
      fallbackRow = rowIdx + 1;
      if (!rowMap.has(rowIdx)) rowMap.set(rowIdx, new Map());
      const cols = rowMap.get(rowIdx);

      let fallbackCol = 0;
      cellRe.lastIndex = 0;
      let cm;
      while ((cm = cellRe.exec(rm[2] || '')) !== null) {
        const cAttrs = cm[1] || '';
        const cBody = cm[2] || '';
        const rM = rAttrRe.exec(cAttrs);
        const colIdx = rM ? colLettersToZeroBased(rM[1]) : fallbackCol;
        fallbackCol = colIdx + 1;
        if (colIdx > maxCol) maxCol = colIdx;

        const type = (tAttrRe.exec(cAttrs) || [])[1] || '';
        let val = '';
        if (type === 'inlineStr') {
          tInlineRe.lastIndex = 0;
          let tm;
          while ((tm = tInlineRe.exec(cBody)) !== null) val += decodeXmlEntities(tm[1] || '');
          val = val.trim();
        } else {
          const vm = vRe.exec(cBody);
          const rawV = vm ? decodeXmlEntities(vm[1] || '').trim() : '';
          if (type === 's') {
            const idx = Number(rawV);
            if (Number.isInteger(idx) && idx >= 0 && idx < shared.length) val = shared[idx];
          } else if (type === 'b') {
            val = rawV === '1' ? 'YA' : 'TIDAK';
          } else {
            val = rawV;
          }
        }
        if (val) cols.set(colIdx, val);
      }
    }

    const sortedRows = Array.from(rowMap.keys()).sort((a, b) => a - b);
    const table = [];
    for (const rn of sortedRows) {
      const cols = rowMap.get(rn);
      if (!cols || !cols.size) continue;
      const row = Array.from({ length: maxCol + 1 }, (_, c) => cols.get(c) || '');
      while (row.length && !row[row.length - 1]) row.pop();
      if (row.some((e) => e.trim())) table.push(row);
    }
    return table;
  }

  async function parseCustomExcelTemplateBytes(input, fileName = 'Template Excel.xlsx') {
    let entries;
    try {
      entries = await readZipBytes(input);
    } catch (_) {
      throw new Error('File bukan format Excel (.xlsx) yang valid.');
    }

    const sharedEnt = entries.get('xl/sharedstrings.xml');
    const shared = sharedEnt ? parseSharedStrings(utf8ToStr(sharedEnt.data)) : [];

    const wbEnt = entries.get('xl/workbook.xml');
    let sheetName = '';
    if (wbEnt) {
      const m = /<sheet\b[^>]*name="([^"]+)"/.exec(utf8ToStr(wbEnt.data));
      if (m) sheetName = decodeXmlEntities(m[1]).trim();
    }

    let sheetEnt = entries.get('xl/worksheets/sheet1.xml');
    if (!sheetEnt) {
      for (const [k, v] of entries.entries()) {
        if (k.startsWith('xl/worksheets/sheet') && k.endsWith('.xml')) {
          sheetEnt = v;
          break;
        }
      }
    }
    if (!sheetEnt) throw new Error('Worksheet tidak ditemukan di dalam file Excel (.xlsx).');

    const nonEmptyRows = parseSheetRows(utf8ToStr(sheetEnt.data), shared);
    if (!nonEmptyRows.length) throw new Error('Isi sheet Excel masih kosong.');

    let headerIdx = 0;
    let bestScore = -1;
    const limit = Math.min(nonEmptyRows.length, 10);
    for (let i = 0; i < limit; i++) {
      const filled = nonEmptyRows[i].filter((c) => c.trim()).length;
      if (filled >= 2 && filled > bestScore) {
        bestScore = filled;
        headerIdx = i;
      }
    }
    if (bestScore < 2) headerIdx = 0;

    const topBannerTexts = [];
    for (let i = 0; i < headerIdx; i++) {
      const txt = nonEmptyRows[i].filter((c) => c.trim()).join(' • ').trim();
      if (txt) topBannerTexts.push(txt);
    }
    const baseTitle = String(fileName || '').replace(/\.xlsx$/i, '').replace(/_/g, ' ').trim();
    const detectedName = topBannerTexts.length
      ? topBannerTexts[0]
      : (sheetName && sheetName.toLowerCase() !== 'sheet1'
          ? sheetName
          : (baseTitle || 'Laporan Custom Excel'));
    const detectedInstitution = topBannerTexts.length > 1
      ? topBannerTexts[1]
      : (sheetName ? `Template: ${sheetName}` : '');

    let rawCols = [...nonEmptyRows[headerIdx]];
    let dropFirstNo = false;
    if (rawCols.length >= 2) {
      const low = rawCols[0].trim().toLowerCase();
      if (low === 'no' || low === 'no.') {
        dropFirstNo = true;
        rawCols = rawCols.slice(1);
      }
    }
    const cleanCols = rawCols.map((c, i) => (c.trim() ? c.trim() : `Kolom ${i + 1}`));
    if (!cleanCols.length) cleanCols.push('Uraian Pekerjaan', 'Volume', 'Keterangan');

    const dataRows = [];
    const detectedPhotos = [];
    const noteLines = [];

    for (let i = headerIdx + 1; i < nonEmptyRows.length; i++) {
      let row = [...nonEmptyRows[i]];
      if (dropFirstNo && row.length) row = row.slice(1);
      const nonBlank = row.filter((e) => e.trim());
      const joined = nonBlank.join(' ').trim();
      if (!joined) continue;
      const low = joined.toLowerCase();
      if (low.startsWith('catatan:') || low.startsWith('notes:')) {
        noteLines.push(joined.replace(/^(?:catatan|notes)\s*:\s*/i, ''));
        continue;
      }
      if ((low.includes('foto') || low.includes('dokumentasi')) && nonBlank.length <= 2 && detectedPhotos.length < 8) {
        detectedPhotos.push(joined);
        continue;
      }
      dataRows.push(cleanCols.map((_, ci) => (ci < row.length ? row[ci].trim() : '')));
    }
    if (!dataRows.length) dataRows.push(cleanCols.map(() => ''));

    const photoLabels = detectedPhotos.length
      ? detectedPhotos
      : [
          'Dokumentasi 1 (Kondisi Awal 0%)',
          'Dokumentasi 2 (Proses Pelaksanaan)',
          'Dokumentasi 3 (Progres 50%)',
          'Dokumentasi 4 (Hasil Akhir 100%)',
        ];

    const customDataObj = {
      columns: cleanCols,
      rows: dataRows,
      photoLabels,
      photoMeta: {},
      leaderName: '',
      supervisorName: '',
      weekNumber: 1,
      notes: noteLines.join('\n'),
    };
    const finalName = detectedName.length > 64 ? `${detectedName.slice(0, 61)}...` : detectedName;
    const finalSub = `Impor Excel (${cleanCols.length} kolom, ${dataRows.length} baris)`;

    return {
      name: finalName,
      institution: detectedInstitution,
      subtitle: finalSub,
      suggestedName: finalName,
      suggestedInstitution: detectedInstitution,
      suggestedSubtitle: finalSub,
      sheetName,
      data: customDataObj,
      customData: customDataObj,
    };
  }

  /* ====== Builder Workbook OOXML (.xlsx) Multi-Sheet Asli dengan Foto JPEG Tertanam ====== */
  function xmlEsc(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function sanitizeSheetName(name, used) {
    let s = String(name || 'Sheet').replace(/[\\/*?:[\]]/g, ' ').trim() || 'Sheet';
    s = s.slice(0, 31);
    let cand = s;
    let n = 2;
    while (used.has(cand.toLowerCase())) {
      const suf = `_${n++}`;
      cand = `${s.slice(0, 31 - suf.length)}${suf}`;
    }
    used.add(cand.toLowerCase());
    return cand;
  }

  /**
   * Indeks gaya sel (styles.xml):
   * 0..22: Gaya bawaan Revitalisasi & Program Custom (dipertahankan penuh 100%)
   * 23..28: Gaya resmi Rehabilitasi Android (Times New Roman 10pt/12pt, #D9E1F2, #F2F4F8, thin border)
   *   23: Rehab normal (Times 10pt, left, wrap, no border) [Android style 0]
   *   24: Rehab title (Times 12pt bold, center, wrap, no border) [Android style 1]
   *   25: Rehab bold (Times 10pt bold, left, wrap, no border) [Android style 2]
   *   26: Rehab header biru #D9E1F2 bold center thin border (Times 10pt) [Android style 3]
   *   27: Rehab subhead #F2F4F8 bold center thin border (Times 10pt) [Android style 4]
   *   28: Rehab bordered normal (Times 10pt, wrap, thin border) [Android style 5]
   *   29: Rehab bold center (Times 10pt bold, center, no border — TTD)
   *   30: Rehab normal center (Times 10pt, center, no border — TTD)
   * 31..37: Gaya resmi Dokumentasi Harian & 0% 50% 100% Android (Arial 10/11/12pt, putih polos, thin/medium border)
   *   31: Arial 10pt normal left wrap no border [Android style 0]
   *   32: Arial 12pt bold center wrap no border (Judul) [Android style 1]
   *   33: Arial 10pt bold left wrap thin border (Label Info) [Android style 2]
   *   34: Arial 10pt normal left wrap thin border (Nilai Info) [Android style 3]
   *   35: Arial 11pt bold left wrap MEDIUM border (Section Bar Harian) [DailyDoc Android style 4]
   *   36: Arial 11pt bold center wrap MEDIUM border (Header 3 Kolom 0/50/100%) [P050100 Android style 4]
   *   37: Arial 10pt normal center wrap thin border (Kotak Foto & Caption) [Android style 5]
   */
  const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="14">
    <font><sz val="9"/><name val="Times New Roman"/></font>
    <font><b/><sz val="13"/><name val="Times New Roman"/></font>
    <font><b/><sz val="9"/><name val="Times New Roman"/></font>
    <font><b/><u/><sz val="9"/><name val="Times New Roman"/></font>
    <font><sz val="9"/><color rgb="FF777777"/><name val="Times New Roman"/></font>
    <font><sz val="8"/><name val="Times New Roman"/></font>
    <font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
    <font><b/><sz val="10"/><name val="Times New Roman"/></font>
    <font><sz val="10"/><name val="Times New Roman"/></font>
    <font><b/><sz val="12"/><name val="Times New Roman"/></font>
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="12"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="11"/><name val="Arial"/></font>
  </fonts>
  <fills count="9">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF7F9FC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF2F4F8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF9C4"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF000000"/></left>
      <right style="thin"><color rgb="FF000000"/></right>
      <top style="thin"><color rgb="FF000000"/></top>
      <bottom style="thin"><color rgb="FF000000"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="medium"><color rgb="FF000000"/></left>
      <right style="medium"><color rgb="FF000000"/></right>
      <top style="medium"><color rgb="FF000000"/></top>
      <bottom style="medium"><color rgb="FF000000"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="38">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="6" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="8" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="9" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="8" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="7" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="8" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="10" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="11" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="12" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="10" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="13" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="13" fillId="0" borderId="2" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="10" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

  class XlsxSheetBuilder {
    constructor(name, { landscape = false, colWidths = [], margins = null, fitToPage = true } = {}) {
      this.name = name;
      this.landscape = landscape;
      this.colWidths = colWidths;
      this.margins = margins;
      this.fitToPage = fitToPage;
      this.rows = new Map(); // rowNum (1-based) -> { ht, cells: Map<colIdx (0-based), { v, s }> }
      this.merges = []; // 'A1:D1'
      this._mergeSet = new Set();
      this.images = []; // { fromCol, fromRow, toCol, toRow, bytes, ext, lockAspect, border, name } (0-based coords)
    }

    setRowHeight(rowNum, ht) {
      if (!this.rows.has(rowNum)) this.rows.set(rowNum, { ht: null, cells: new Map() });
      this.rows.get(rowNum).ht = ht;
    }

    setCell(rowNum, colIdx, value, style = 0) {
      if (!this.rows.has(rowNum)) this.rows.set(rowNum, { ht: null, cells: new Map() });
      this.rows.get(rowNum).cells.set(colIdx, { v: value, s: style });
    }

    merge(r1, c1, r2, c2, value = undefined, style = undefined) {
      if (r1 !== r2 || c1 !== c2) {
        const ref = `${colIndexToLetters(c1)}${r1}:${colIndexToLetters(c2)}${r2}`;
        if (!this._mergeSet.has(ref)) {
          this._mergeSet.add(ref);
          this.merges.push(ref);
        }
      }
      if (style !== undefined) {
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            this.setCell(r, c, (r === r1 && c === c1 && value !== undefined) ? value : '', style);
          }
        }
      } else if (value !== undefined) {
        this.setCell(r1, c1, value, 0);
      }
    }

    /** Sisipkan gambar (dataUrl atau Uint8Array JPEG/PNG) pada rentang sel 0-based (fromCol, fromRow) .. (toCol, toRow) */
    addImage(fromCol, fromRow, toCol, toRow, dataUrlOrBytes, extOrOpts = 'jpeg') {
      let bytes = null;
      let finalExt = 'jpeg';
      let lockAspect = true;
      let border = false;
      let name = '';
      if (typeof extOrOpts === 'string') {
        finalExt = extOrOpts;
      } else if (extOrOpts && typeof extOrOpts === 'object') {
        if (extOrOpts.ext) finalExt = extOrOpts.ext;
        if (extOrOpts.lockAspect != null) lockAspect = Boolean(extOrOpts.lockAspect);
        if (extOrOpts.border != null) border = Boolean(extOrOpts.border);
        if (extOrOpts.name) name = String(extOrOpts.name);
      }
      if (dataUrlOrBytes instanceof Uint8Array) {
        bytes = dataUrlOrBytes;
      } else if (typeof dataUrlOrBytes === 'string' && dataUrlOrBytes) {
        if (dataUrlOrBytes.startsWith('data:image/png')) finalExt = 'png';
        bytes = dataUrlToUint8Array(dataUrlOrBytes);
      }
      if (!bytes || !bytes.length) return;
      this.images.push({
        fromCol: Math.max(0, Math.trunc(fromCol)),
        fromRow: Math.max(0, Math.trunc(fromRow)),
        toCol: Math.max(0, Math.trunc(toCol)),
        toRow: Math.max(0, Math.trunc(toRow)),
        bytes,
        ext: finalExt,
        lockAspect,
        border,
        name,
      });
    }
  }

  class XlsxWorkbookBuilder {
    constructor() {
      this.sheets = [];
      this._usedNames = new Set();
    }

    addSheet(name, opts = {}) {
      const sh = new XlsxSheetBuilder(sanitizeSheetName(name, this._usedNames), opts);
      this.sheets.push(sh);
      return sh;
    }

    buildBlob() {
      const bytes = this.buildBytes();
      return new Blob([bytes], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    }

    buildBytes() {
      if (!this.sheets.length) this.addSheet('Laporan');
      const entries = [];
      const contentOverrides = [
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
      ];
      let hasJpeg = false;
      let hasPng = false;
      let mediaSeq = 1;
      let drawingSeq = 1;

      const wbSheetsXml = [];
      const wbRelsXml = [
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
      ];

      this.sheets.forEach((sh, si) => {
        const sheetNum = si + 1;
        const rId = `rIdSheet${sheetNum}`;
        wbSheetsXml.push(`<sheet name="${xmlEsc(sh.name)}" sheetId="${sheetNum}" r:id="${rId}"/>`);
        wbRelsXml.push(`<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNum}.xml"/>`);
        contentOverrides.push(`<Override PartName="/xl/worksheets/sheet${sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);

        let drawingRelTag = '';
        if (sh.images.length) {
          const dNum = drawingSeq++;
          drawingRelTag = '<drawing r:id="rIdDraw1"/>';
          contentOverrides.push(`<Override PartName="/xl/drawings/drawing${dNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);

          const drawRels = [];
          const anchors = [];
          sh.images.forEach((img, ii) => {
            const mNum = mediaSeq++;
            const ext = img.ext === 'png' ? 'png' : 'jpeg';
            if (ext === 'png') hasPng = true; else hasJpeg = true;
            const mediaName = `image${mNum}.${ext}`;
            entries.push({ name: `xl/media/${mediaName}`, data: img.bytes });
            const imgRelId = `rIdImg${ii + 1}`;
            drawRels.push(`<Relationship Id="${imgRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${mediaName}"/>`);
            const picName = xmlEsc(img.name || `Picture ${ii + 1}`);
            const lockVal = img.lockAspect === false ? '0' : '1';
            const borderXml = img.border
              ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="000000"/></a:solidFill></a:ln>`
              : '';
            anchors.push(
              `<xdr:twoCellAnchor editAs="oneCell">` +
              `<xdr:from><xdr:col>${img.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${img.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>` +
              `<xdr:to><xdr:col>${img.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${img.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>` +
              `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${ii + 10}" name="${picName}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="${lockVal}"/></xdr:cNvPicPr></xdr:nvPicPr>` +
              `<xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${imgRelId}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>` +
              `<xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${borderXml}</xdr:spPr></xdr:pic>` +
              `<xdr:clientData/></xdr:twoCellAnchor>`,
            );
          });

          const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors.join('')}</xdr:wsDr>`;
          entries.push({ name: `xl/drawings/drawing${dNum}.xml`, data: drawingXml });
          entries.push({
            name: `xl/drawings/_rels/drawing${dNum}.xml.rels`,
            data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${drawRels.join('')}</Relationships>`,
          });
          entries.push({
            name: `xl/worksheets/_rels/sheet${sheetNum}.xml.rels`,
            data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdDraw1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${dNum}.xml"/></Relationships>`,
          });
        }

        const colsXml = sh.colWidths.length
          ? `<cols>${sh.colWidths.map((w, ci) => `<col min="${ci + 1}" max="${ci + 1}" width="${Number(w || 12).toFixed(2)}" customWidth="1"/>`).join('')}</cols>`
          : '';

        const rowNums = Array.from(sh.rows.keys()).sort((a, b) => a - b);
        const rowsXml = rowNums.map((rn) => {
          const rObj = sh.rows.get(rn);
          const htAttr = rObj.ht != null ? ` ht="${Number(rObj.ht).toFixed(1)}" customHeight="1"` : '';
          const colIdxs = Array.from(rObj.cells.keys()).sort((a, b) => a - b);
          const cellsXml = colIdxs.map((ci) => {
            const c = rObj.cells.get(ci);
            const ref = `${colIndexToLetters(ci)}${rn}`;
            const sAttr = c.s ? ` s="${c.s}"` : '';
            if (typeof c.v === 'number' && Number.isFinite(c.v)) {
              return `<c r="${ref}"${sAttr}><v>${c.v}</v></c>`;
            }
            const strVal = String(c.v ?? '');
            if (!strVal) return `<c r="${ref}"${sAttr}/>`;
            return `<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(strVal)}</t></is></c>`;
          }).join('');
          return `<row r="${rn}"${htAttr}>${cellsXml}</row>`;
        }).join('');

        const mergeXml = sh.merges.length
          ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`
          : '';

        const m = sh.margins || { left: 0.3, right: 0.3, top: 0.35, bottom: 0.35, header: 0.2, footer: 0.2 };
        const sheetPrXml = sh.fitToPage ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' : '';
        const pageSetupAttrs = sh.fitToPage
          ? `paperSize="9" orientation="${sh.landscape ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"`
          : `paperSize="9" orientation="${sh.landscape ? 'landscape' : 'portrait'}"`;

        const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${sheetPrXml}
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="15"/>
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
  ${mergeXml}
  <pageMargins left="${m.left}" right="${m.right}" top="${m.top}" bottom="${m.bottom}" header="${m.header}" footer="${m.footer}"/>
  <pageSetup ${pageSetupAttrs}/>
  ${drawingRelTag}
</worksheet>`;
        entries.push({ name: `xl/worksheets/sheet${sheetNum}.xml`, data: sheetXml });
      });

      const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasJpeg ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  ${contentOverrides.join('')}
</Types>`;

      const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

      const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml.join('')}</sheets>
</workbook>`;

      const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wbRelsXml.join('')}</Relationships>`;

      // [Content_Types].xml selalu di posisi pertama
      const ordered = [
        { name: '[Content_Types].xml', data: contentTypesXml },
        { name: '_rels/.rels', data: rootRelsXml },
        { name: 'xl/workbook.xml', data: workbookXml },
        { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
        { name: 'xl/styles.xml', data: STYLES_XML },
        ...entries,
      ];
      return buildZipBytes(ordered);
    }
  }

  global.SiteZip = {
    crc32,
    strToUtf8,
    utf8ToStr,
    dataUrlToUint8Array,
    uint8ArrayToBase64,
    buildZipBytes,
    readZipBytes,
    parseCustomExcelTemplateBytes,
    XlsxWorkbookBuilder,
    colIndexToLetters,
  };
})(window);
