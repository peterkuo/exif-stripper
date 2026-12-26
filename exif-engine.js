'use strict';

// Pure-JS lossless image metadata parser, stripper, sample injector, and STORE ZIP packager.
// Zero DOM / network / external dependencies. Safe for browsers, Web Workers, and Node.js.
(function (root) {
  const MAX_IFD_ENTRIES = 256;
  const MAX_STRING_LEN = 240;

  const textDecoderUtf8 = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8', { fatal: false }) : null;
  const textDecoderLatin1 = typeof TextDecoder !== 'undefined' ? new TextDecoder('latin1') : null;
  const textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  function decodeUtf8(bytes) {
    if (textDecoderUtf8) return textDecoderUtf8.decode(bytes);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  function decodeLatin1(bytes) {
    if (textDecoderLatin1) return textDecoderLatin1.decode(bytes);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
  }

  function encodeUtf8(str) {
    if (textEncoder) return textEncoder.encode(str);
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        const c2 = str.charCodeAt(++i);
        const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function cleanText(raw) {
    return String(raw ?? '')
      .replace(/\0+/g, '')
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_STRING_LEN);
  }

  function startsWithAscii(bytes, offset, str) {
    if (offset < 0 || offset + str.length > bytes.length) return false;
    for (let i = 0; i < str.length; i++) {
      if (bytes[offset + i] !== str.charCodeAt(i)) return false;
    }
    return true;
  }

  function readAscii(bytes, offset, len) {
    const end = Math.min(bytes.length, offset + len);
    let s = '';
    for (let i = offset; i < end; i++) {
      if (bytes[i] === 0) break;
      s += String.fromCharCode(bytes[i]);
    }
    return cleanText(s);
  }

  function readU16BE(b, o) { return (b[o] << 8) | b[o + 1]; }
  function readU32BE(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; }
  function readU16LE(b, o) { return b[o] | (b[o + 1] << 8); }
  function readU32LE(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function readI32LE(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) | 0; }
  function readI32BE(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) | 0; }

  function writeU16BE(b, o, v) { b[o] = (v >>> 8) & 0xff; b[o + 1] = v & 0xff; }
  function writeU32BE(b, o, v) { b[o] = (v >>> 24) & 0xff; b[o + 1] = (v >>> 16) & 0xff; b[o + 2] = (v >>> 8) & 0xff; b[o + 3] = v & 0xff; }
  function writeU16LE(b, o, v) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; }
  function writeU32LE(b, o, v) { b[o] = v & 0xff; b[o + 1] = (v >>> 8) & 0xff; b[o + 2] = (v >>> 16) & 0xff; b[o + 3] = (v >>> 24) & 0xff; }

  function concatBytes(chunks) {
    let total = 0;
    for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (let i = 0; i < chunks.length; i++) {
      out.set(chunks[i], pos);
      pos += chunks[i].length;
    }
    return out;
  }

  // IEEE 802.3 CRC-32 (used by ZIP and PNG sanity)
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }
  function crc32(bytes, start = 0, len = bytes.length - start) {
    let c = 0xffffffff;
    const end = start + len;
    for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  // EXIF tag definitions (grouped for clear privacy display)
  const IFD0_TAGS = {
    0x010e: { name: 'ImageDescription', cat: 'date' },
    0x010f: { name: 'Make', cat: 'camera' },
    0x0110: { name: 'Model', cat: 'camera' },
    0x0112: { name: 'Orientation', cat: 'other' },
    0x0131: { name: 'Software', cat: 'camera' },
    0x0132: { name: 'ModifyDate', cat: 'date' },
    0x013b: { name: 'Artist', cat: 'date' },
    0x8298: { name: 'Copyright', cat: 'date' },
    0x013e: { name: 'WhitePoint', cat: 'other' },
    0xa431: { name: 'BodySerialNumber', cat: 'camera' },
    0xc614: { name: 'UniqueCameraModel', cat: 'camera' },
    0xc62f: { name: 'CameraSerialNumber', cat: 'camera' },
    0x8769: { name: '__ExifIFD', cat: 'internal' },
    0x8825: { name: '__GPSIFD', cat: 'internal' }
  };

  const EXIF_TAGS = {
    0x829a: { name: 'ExposureTime', cat: 'camera' },
    0x829d: { name: 'FNumber', cat: 'camera' },
    0x8827: { name: 'ISO', cat: 'camera' },
    0x9003: { name: 'DateTimeOriginal', cat: 'date' },
    0x9004: { name: 'CreateDate', cat: 'date' },
    0x9010: { name: 'OffsetTime', cat: 'date' },
    0x9011: { name: 'OffsetTimeOriginal', cat: 'date' },
    0x9204: { name: 'ExposureBias', cat: 'camera' },
    0x9209: { name: 'Flash', cat: 'camera' },
    0x920a: { name: 'FocalLength', cat: 'camera' },
    0x9286: { name: 'UserComment', cat: 'date' },
    0xa001: { name: 'ColorSpace', cat: 'other' },
    0xa403: { name: 'WhiteBalance', cat: 'camera' },
    0xa405: { name: 'FocalLength35mm', cat: 'camera' },
    0xa420: { name: 'ImageUniqueID', cat: 'other' },
    0xa430: { name: 'CameraOwnerName', cat: 'date' },
    0xa431: { name: 'BodySerialNumber', cat: 'camera' },
    0xa433: { name: 'LensMake', cat: 'camera' },
    0xa434: { name: 'LensModel', cat: 'camera' },
    0xa435: { name: 'LensSerialNumber', cat: 'camera' }
  };

  const ORIENTATION_LABELS = {
    1: '1 (Normal)',
    2: '2 (Mirror horizontal)',
    3: '3 (Rotate 180°)',
    4: '4 (Mirror vertical)',
    5: '5 (Mirror horizontal + 270° CW)',
    6: '6 (Rotate 90° CW)',
    7: '7 (Mirror horizontal + 90° CW)',
    8: '8 (Rotate 270° CW)'
  };

  const TYPE_SIZES = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

  function rationalNum(n, d) {
    if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return null;
    return n / d;
  }

  function formatDMS(dms, ref) {
    if (!Array.isArray(dms) || dms.length !== 3) return null;
    if (dms.some(v => v === null || !Number.isFinite(v))) return null;
    const deg = dms[0], min = dms[1], sec = dms[2];
    let dec = deg + min / 60 + sec / 3600;
    if (!Number.isFinite(dec)) return null;
    if (ref === 'S' || ref === 'W') dec = -dec;
    const dInt = Math.floor(Math.abs(dec));
    const mFull = (Math.abs(dec) - dInt) * 60;
    const mInt = Math.floor(mFull);
    const sVal = (mFull - mInt) * 60;
    const r = ref || (dec >= 0 ? '' : '-');
    return {
      decimal: dec,
      text: `${dec.toFixed(6)}° (${dInt}° ${mInt}' ${sVal.toFixed(1)}" ${r})`.replace(/\s+\)/, ')')
    };
  }

  function decodeUserComment(bytes) {
    if (!bytes || bytes.length === 0) return '';
    if (bytes.length >= 8) {
      if (startsWithAscii(bytes, 0, 'ASCII')) return cleanText(decodeLatin1(bytes.subarray(8)));
      if (startsWithAscii(bytes, 0, 'UNICODE')) {
        const payload = bytes.subarray(8);
        try {
          if (typeof TextDecoder !== 'undefined') {
            return cleanText(new TextDecoder('utf-16le').decode(payload));
          }
        } catch { /* fallthrough */ }
        return cleanText(decodeUtf8(payload));
      }
      if (startsWithAscii(bytes, 0, 'JIS')) return cleanText(decodeUtf8(bytes.subarray(8)));
    }
    return cleanText(decodeUtf8(bytes));
  }

  function parseTiff(tiffBytes, result) {
    if (tiffBytes.length < 8) return;
    const le = tiffBytes[0] === 0x49 && tiffBytes[1] === 0x49;
    const be = tiffBytes[0] === 0x4d && tiffBytes[1] === 0x4d;
    if (!le && !be) return;
    const u16 = o => (o >= 0 && o + 2 <= tiffBytes.length) ? (le ? readU16LE(tiffBytes, o) : readU16BE(tiffBytes, o)) : 0;
    const u32 = o => (o >= 0 && o + 4 <= tiffBytes.length) ? (le ? readU32LE(tiffBytes, o) : readU32BE(tiffBytes, o)) : 0;
    const i32 = o => (o >= 0 && o + 4 <= tiffBytes.length) ? (le ? readI32LE(tiffBytes, o) : readI32BE(tiffBytes, o)) : 0;
    if (u16(2) !== 0x002a) return;

    const visited = new Set();
    const gpsRaw = {};

    function readValue(type, count, valueOffset) {
      const unit = TYPE_SIZES[type];
      if (!unit || count <= 0 || count > 4096) return null;
      const byteLen = unit * count;
      const dataOff = byteLen <= 4 ? valueOffset : u32(valueOffset);
      if (dataOff < 0 || dataOff + byteLen > tiffBytes.length) return null;
      if (type === 2) return readAscii(tiffBytes, dataOff, byteLen);
      if (type === 7) return tiffBytes.subarray(dataOff, dataOff + byteLen);
      if (type === 3) {
        const arr = [];
        for (let i = 0; i < count; i++) arr.push(u16(dataOff + i * 2));
        return count === 1 ? arr[0] : arr;
      }
      if (type === 4) {
        const arr = [];
        for (let i = 0; i < count; i++) arr.push(u32(dataOff + i * 4));
        return count === 1 ? arr[0] : arr;
      }
      if (type === 5) {
        const arr = [];
        for (let i = 0; i < count; i++) arr.push(rationalNum(u32(dataOff + i * 8), u32(dataOff + i * 8 + 4)));
        return count === 1 ? arr[0] : arr;
      }
      if (type === 10) {
        const arr = [];
        for (let i = 0; i < count; i++) arr.push(rationalNum(i32(dataOff + i * 8), i32(dataOff + i * 8 + 4)));
        return count === 1 ? arr[0] : arr;
      }
      if (type === 1) {
        const arr = [];
        for (let i = 0; i < count; i++) arr.push(tiffBytes[dataOff + i]);
        return count === 1 ? arr[0] : arr;
      }
      return null;
    }

    function formatTag(tagId, value) {
      if (value === null || value === undefined || value === '') return null;
      if (tagId === 0x0112 && typeof value === 'number') {
        result.orientation = value;
        return ORIENTATION_LABELS[value] || String(value);
      }
      if (tagId === 0x829a && typeof value === 'number' && value > 0) {
        return value < 1 ? `1/${Math.round(1 / value)} s` : `${value.toFixed(value % 1 ? 1 : 0)} s`;
      }
      if (tagId === 0x829d && typeof value === 'number' && value > 0) {
        return `f/${Number(value.toFixed(1))}`;
      }
      if (tagId === 0x8827) {
        const iso = Array.isArray(value) ? value[0] : value;
        return iso ? `ISO ${iso}` : null;
      }
      if (tagId === 0x920a && typeof value === 'number' && value > 0) {
        return `${Number(value.toFixed(1))} mm`;
      }
      if (tagId === 0xa405 && typeof value === 'number' && value > 0) {
        return `${value} mm`;
      }
      if (tagId === 0x9204 && typeof value === 'number') {
        return `${value > 0 ? '+' : ''}${Number(value.toFixed(2))} EV`;
      }
      if (tagId === 0x9209 && typeof value === 'number') {
        return (value & 1) ? 'Fired' : 'Did not fire';
      }
      if (tagId === 0xa001 && typeof value === 'number') {
        return value === 1 ? 'sRGB' : value === 65535 ? 'Uncalibrated' : String(value);
      }
      if (tagId === 0xa403 && typeof value === 'number') {
        return value === 0 ? 'Auto' : 'Manual';
      }
      if (tagId === 0x9286 && value instanceof Uint8Array) {
        return decodeUserComment(value);
      }
      if (value instanceof Uint8Array) return `${value.length} bytes`;
      if (Array.isArray(value)) return value.filter(v => v !== null).join(', ');
      return cleanText(value);
    }

    function walkIfd(offset, map, isGps) {
      if (!offset || offset + 2 > tiffBytes.length || visited.has(offset)) return;
      visited.add(offset);
      const count = Math.min(u16(offset), MAX_IFD_ENTRIES);
      for (let i = 0; i < count; i++) {
        const entryOff = offset + 2 + i * 12;
        if (entryOff + 12 > tiffBytes.length) break;
        const tag = u16(entryOff);
        const type = u16(entryOff + 2);
        const cnt = u32(entryOff + 4);
        const valOff = entryOff + 8;

        if (isGps) {
          if (tag === 0x0001) gpsRaw.latRef = readValue(type, cnt, valOff);
          else if (tag === 0x0002) gpsRaw.lat = readValue(type, cnt, valOff);
          else if (tag === 0x0003) gpsRaw.lonRef = readValue(type, cnt, valOff);
          else if (tag === 0x0004) gpsRaw.lon = readValue(type, cnt, valOff);
          else if (tag === 0x0005) gpsRaw.altRef = readValue(type, cnt, valOff);
          else if (tag === 0x0006) gpsRaw.alt = readValue(type, cnt, valOff);
          else if (tag === 0x0007) gpsRaw.time = readValue(type, cnt, valOff);
          else if (tag === 0x001d) gpsRaw.date = readValue(type, cnt, valOff);
          else if (tag === 0x000d) gpsRaw.speed = readValue(type, cnt, valOff);
          continue;
        }

        const def = map[tag];
        if (!def) continue;
        if (def.name === '__ExifIFD') {
          walkIfd(u32(valOff), EXIF_TAGS, false);
          continue;
        }
        if (def.name === '__GPSIFD') {
          walkIfd(u32(valOff), {}, true);
          continue;
        }
        const val = readValue(type, cnt, valOff);
        const formatted = formatTag(tag, val);
        if (formatted) {
          result.tags.push({ category: def.cat, key: def.name, value: formatted });
        }
      }
    }

    const firstIfd = u32(4);
    walkIfd(firstIfd, IFD0_TAGS, false);

    // Emit readable GPS summary if present
    if (Array.isArray(gpsRaw.lat) && Array.isArray(gpsRaw.lon)) {
      const lat = formatDMS(gpsRaw.lat, typeof gpsRaw.latRef === 'string' ? gpsRaw.latRef.toUpperCase() : '');
      const lon = formatDMS(gpsRaw.lon, typeof gpsRaw.lonRef === 'string' ? gpsRaw.lonRef.toUpperCase() : '');
      if (lat && lon) {
        result.hasGps = true;
        result.gps = { lat: lat.decimal, lon: lon.decimal };
        result.tags.push({ category: 'gps', key: 'GPSLatitude', value: lat.text });
        result.tags.push({ category: 'gps', key: 'GPSLongitude', value: lon.text });
      }
    }
    if (typeof gpsRaw.alt === 'number' && Number.isFinite(gpsRaw.alt)) {
      const altSign = gpsRaw.altRef === 1 ? -1 : 1;
      result.hasGps = true;
      result.tags.push({ category: 'gps', key: 'GPSAltitude', value: `${(gpsRaw.alt * altSign).toFixed(1)} m` });
    }
    if (typeof gpsRaw.date === 'string' && gpsRaw.date.trim()) {
      result.hasGps = true;
      result.tags.push({ category: 'gps', key: 'GPSDateStamp', value: cleanText(gpsRaw.date) });
    }
    if (Array.isArray(gpsRaw.time) && gpsRaw.time.length === 3 && gpsRaw.time.every(n => typeof n === 'number')) {
      const pad = n => String(Math.floor(Math.max(0, n))).padStart(2, '0');
      result.hasGps = true;
      result.tags.push({ category: 'gps', key: 'GPSTimeStamp', value: `${pad(gpsRaw.time[0])}:${pad(gpsRaw.time[1])}:${pad(gpsRaw.time[2])} UTC` });
    }
  }

  // Safely extract common metadata fields from XMP XML without DOMParser or entity expansion.
  function parseXmp(xmlText, result) {
    const patterns = [
      ['XMP CreatorTool', /xmp:CreatorTool=["']([^"']{1,160})["']|<xmp:CreatorTool>([^<]{1,160})<\/xmp:CreatorTool>/i, 'camera'],
      ['XMP CreateDate', /xmp:CreateDate=["']([^"']{1,80})["']|<xmp:CreateDate>([^<]{1,80})<\/xmp:CreateDate>/i, 'date'],
      ['XMP Artist', /<dc:creator>[\s\S]*?<rdf:li[^>]*>([^<]{1,120})<\/rdf:li>/i, 'date'],
      ['XMP Title', /<dc:title>[\s\S]*?<rdf:li[^>]*>([^<]{1,160})<\/rdf:li>/i, 'date'],
      ['XMP Rights', /<dc:rights>[\s\S]*?<rdf:li[^>]*>([^<]{1,160})<\/rdf:li>/i, 'date'],
      ['XMP City', /photoshop:City=["']([^"']{1,80})["']|<photoshop:City>([^<]{1,80})<\/photoshop:City>/i, 'gps'],
      ['XMP Country', /photoshop:Country=["']([^"']{1,80})["']|<photoshop:Country>([^<]{1,80})<\/photoshop:Country>/i, 'gps'],
      ['XMP GPS', /exif:GPSLatitude=["']([^"']{1,80})["']/i, 'gps'],
      ['XMP Software', /tiff:Software=["']([^"']{1,120})["']/i, 'camera']
    ];
    let matched = 0;
    for (const [label, re, cat] of patterns) {
      const m = re.exec(xmlText);
      const val = cleanText(m?.[1] || m?.[2] || '');
      if (val) {
        if (cat === 'gps') result.hasGps = true;
        result.tags.push({ category: cat, key: label, value: val });
        matched++;
      }
    }
    if (matched === 0) {
      result.tags.push({ category: 'other', key: 'XMP Packet', value: `${xmlText.length} bytes` });
    }
  }

  function detectFormat(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
    if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'png';
    if (bytes.length >= 12 && startsWithAscii(bytes, 0, 'RIFF') && startsWithAscii(bytes, 8, 'WEBP')) return 'webp';
    return 'unsupported';
  }

  function parseJpeg(bytes, result) {
    result.format = 'JPEG';
    const len = bytes.length;
    let pos = 2; // skip SOI
    let foundSos = false;

    while (pos < len) {
      if (bytes[pos] !== 0xff) break;
      while (pos < len && bytes[pos] === 0xff) pos++;
      if (pos >= len) break;
      const marker = bytes[pos++];
      if (marker === 0xd9) break; // EOI
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue;
      if (pos + 2 > len) break;
      const segLen = readU16BE(bytes, pos);
      if (segLen < 2 || pos + segLen > len) break;
      const dataStart = pos + 2;
      const dataEnd = pos + segLen;
      const data = bytes.subarray(dataStart, dataEnd);

      if (marker === 0xda) { // SOS - image scan begins
        foundSos = true;
        pos = dataEnd;
        break;
      }

      // Extract dimensions from SOF0..SOF3, SOF5..SOF7, SOF9..SOF11, SOF13..SOF15
      if (!result.width && marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (data.length >= 5) {
          result.height = readU16BE(data, 1);
          result.width = readU16BE(data, 3);
        }
      }

      if (marker === 0xe1) { // APP1
        if (startsWithAscii(data, 0, 'Exif\0\0')) {
          result.blocks.push({ name: 'APP1 EXIF', bytes: segLen + 2, kind: 'exif' });
          parseTiff(data.subarray(6), result);
        } else if (startsWithAscii(data, 0, 'http://ns.adobe.com/xap/1.0/\0')) {
          result.blocks.push({ name: 'APP1 XMP', bytes: segLen + 2, kind: 'xmp' });
          parseXmp(decodeUtf8(data.subarray(29)), result);
        } else if (startsWithAscii(data, 0, 'http://ns.adobe.com/xmp/extension/\0')) {
          result.blocks.push({ name: 'APP1 Extended XMP', bytes: segLen + 2, kind: 'xmp' });
          result.tags.push({ category: 'other', key: 'Extended XMP', value: `${data.length} bytes` });
        } else {
          result.blocks.push({ name: 'APP1', bytes: segLen + 2, kind: 'other' });
          result.tags.push({ category: 'other', key: 'APP1 Segment', value: `${data.length} bytes` });
        }
      } else if (marker === 0xe2) { // APP2 (ICC_PROFILE / MPF / FPXR)
        if (startsWithAscii(data, 0, 'ICC_PROFILE\0')) {
          result.hasIcc = true;
          result.blocks.push({ name: 'APP2 ICC Profile', bytes: segLen + 2, kind: 'icc' });
          result.tags.push({ category: 'other', key: 'ICC Color Profile', value: `${data.length} bytes` });
        } else {
          const hdr = readAscii(data, 0, 16) || 'APP2';
          result.blocks.push({ name: `APP2 ${hdr}`, bytes: segLen + 2, kind: 'other' });
          result.tags.push({ category: 'other', key: `APP2 (${hdr})`, value: `${data.length} bytes` });
        }
      } else if (marker === 0xed) { // APP13 (Photoshop / IPTC)
        result.blocks.push({ name: 'APP13 IPTC / Photoshop', bytes: segLen + 2, kind: 'iptc' });
        result.tags.push({ category: 'other', key: 'IPTC / Photoshop IRB', value: `${data.length} bytes` });
      } else if (marker >= 0xe3 && marker <= 0xef && marker !== 0xee) {
        // APP3..APP12, APP15 (keep APP0 JFIF & APP14 Adobe)
        result.blocks.push({ name: `APP${marker - 0xe0}`, bytes: segLen + 2, kind: 'other' });
        result.tags.push({ category: 'other', key: `APP${marker - 0xe0} Segment`, value: `${data.length} bytes` });
      } else if (marker === 0xfe) { // COM
        const comment = cleanText(decodeUtf8(data));
        result.blocks.push({ name: 'COM Comment', bytes: segLen + 2, kind: 'comment' });
        result.tags.push({ category: 'date', key: 'JPEG Comment', value: comment || `${data.length} bytes` });
      }
      pos = dataEnd;
    }

    // Check trailing bytes after true EOI (e.g. appended Motion Photo or hidden blobs)
    if (foundSos) {
      const eoiEnd = findJpegEoiEnd(bytes, pos);
      if (eoiEnd > 0 && eoiEnd < len) {
        const trailing = len - eoiEnd;
        result.blocks.push({ name: 'Trailing Data', bytes: trailing, kind: 'trailing' });
        result.tags.push({ category: 'other', key: 'Trailing Data (after EOI)', value: `${trailing} bytes` });
      }
    }
  }

  // Advance past entropy-coded scan data (handling progressive multi-scan JPEGs safely).
  // Returns index immediately after final EOI (0xFFD9), or bytes.length if no EOI found.
  function findJpegEoiEnd(bytes, scanStart) {
    const len = bytes.length;
    let p = scanStart;
    while (p < len - 1) {
      if (bytes[p] !== 0xff) { p++; continue; }
      let mPos = p + 1;
      while (mPos < len && bytes[mPos] === 0xff) mPos++;
      if (mPos >= len) return len;
      const marker = bytes[mPos];
      if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        p = mPos + 1; // byte stuffing or restart marker
        continue;
      }
      if (marker === 0xd9) {
        return mPos + 1; // true EOI end
      }
      if (marker === 0x01) {
        p = mPos + 1;
        continue;
      }
      // Length-prefixed marker inside progressive JPEG (e.g. DHT, DQT, DRI, next SOS)
      if (mPos + 2 >= len) return len;
      const segLen = readU16BE(bytes, mPos + 1);
      if (segLen < 2 || mPos + 1 + segLen > len) return len;
      p = mPos + 1 + segLen;
    }
    return len;
  }

  function stripJpeg(bytes, options = {}) {
    const keepIcc = Boolean(options.keepIcc);
    const len = bytes.length;
    const chunks = [bytes.subarray(0, 2)]; // SOI
    let pos = 2;

    while (pos < len) {
      if (bytes[pos] !== 0xff) {
        chunks.push(bytes.subarray(pos));
        break;
      }
      const markerStart = pos;
      while (pos < len && bytes[pos] === 0xff) pos++;
      if (pos >= len) break;
      const marker = bytes[pos++];

      if (marker === 0xd9) {
        chunks.push(new Uint8Array([0xff, 0xd9]));
        break;
      }
      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        chunks.push(bytes.subarray(markerStart, pos));
        continue;
      }
      if (pos + 2 > len) break;
      const segLen = readU16BE(bytes, pos);
      if (segLen < 2 || pos + segLen > len) {
        chunks.push(bytes.subarray(markerStart));
        break;
      }
      const segEnd = pos + segLen;
      const data = bytes.subarray(pos + 2, segEnd);

      if (marker === 0xda) {
        // Keep SOS header + full entropy scan through true EOI; drop trailing bytes after EOI.
        const eoiEnd = findJpegEoiEnd(bytes, segEnd);
        chunks.push(bytes.subarray(markerStart, eoiEnd));
        break;
      }

      const isApp = marker >= 0xe0 && marker <= 0xef;
      const isComment = marker === 0xfe;
      const isIcc = marker === 0xe2 && startsWithAscii(data, 0, 'ICC_PROFILE\0');
      const keep =
        marker === 0xe0 || // APP0 JFIF
        marker === 0xee || // APP14 Adobe color transform (needed for CMYK/YCCK accuracy)
        (isIcc && keepIcc) ||
        (!isApp && !isComment);

      if (keep) {
        chunks.push(bytes.subarray(markerStart, segEnd));
      }
      pos = segEnd;
    }

    return concatBytes(chunks);
  }

  function parsePng(bytes, result) {
    result.format = 'PNG';
    let pos = 8;
    const len = bytes.length;
    const SAFE_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'acTL', 'fcTL', 'fdAT', 'sRGB']);

    while (pos + 12 <= len) {
      const chunkLen = readU32BE(bytes, pos);
      if (chunkLen > len - pos - 12) break;
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      const data = bytes.subarray(pos + 8, pos + 8 + chunkLen);

      if (type === 'IHDR' && data.length >= 8) {
        result.width = readU32BE(data, 0);
        result.height = readU32BE(data, 4);
      } else if (!SAFE_CHUNKS.has(type)) {
        if (type === 'eXIf') {
          result.blocks.push({ name: 'PNG eXIf', bytes: chunkLen + 12, kind: 'exif' });
          parseTiff(data, result);
        } else if (type === 'iCCP') {
          result.hasIcc = true;
          result.blocks.push({ name: 'PNG iCCP', bytes: chunkLen + 12, kind: 'icc' });
          const z = data.indexOf(0);
          const name = z > 0 ? readAscii(data, 0, z) : 'ICC Profile';
          result.tags.push({ category: 'other', key: 'ICC Color Profile', value: `${name} (${chunkLen} bytes)` });
        } else if (type === 'tEXt') {
          result.blocks.push({ name: 'PNG tEXt', bytes: chunkLen + 12, kind: 'text' });
          const z = data.indexOf(0);
          const key = z >= 0 ? readAscii(data, 0, z) : 'tEXt';
          const val = z >= 0 ? cleanText(decodeLatin1(data.subarray(z + 1))) : '';
          result.tags.push({ category: 'other', key: `Text: ${key || 'Unknown'}`, value: val || `${chunkLen} bytes` });
        } else if (type === 'iTXt') {
          result.blocks.push({ name: 'PNG iTXt', bytes: chunkLen + 12, kind: 'xmp' });
          const z = data.indexOf(0);
          const key = z >= 0 ? readAscii(data, 0, z) : 'iTXt';
          let valueText = '';
          if (z >= 0 && z + 3 < data.length) {
            const compFlag = data[z + 1];
            const z2 = data.indexOf(0, z + 3);
            const z3 = z2 >= 0 ? data.indexOf(0, z2 + 1) : -1;
            if (z3 >= 0 && compFlag === 0) {
              const raw = decodeUtf8(data.subarray(z3 + 1));
              if (key.includes('XML:com.adobe.xmp')) {
                parseXmp(raw, result);
                pos += 12 + chunkLen;
                continue;
              }
              valueText = cleanText(raw);
            }
          }
          result.tags.push({ category: 'other', key: `iTXt: ${key || 'Unknown'}`, value: valueText || `${chunkLen} bytes` });
        } else if (type === 'zTXt') {
          result.blocks.push({ name: 'PNG zTXt', bytes: chunkLen + 12, kind: 'text' });
          const z = data.indexOf(0);
          const key = z >= 0 ? readAscii(data, 0, z) : 'zTXt';
          result.tags.push({ category: 'other', key: `Compressed Text: ${key}`, value: `${chunkLen} bytes` });
        } else if (type === 'tIME' && data.length === 7) {
          result.blocks.push({ name: 'PNG tIME', bytes: chunkLen + 12, kind: 'date' });
          const y = readU16BE(data, 0);
          const pad = n => String(n).padStart(2, '0');
          const stamp = `${y}-${pad(data[2])}-${pad(data[3])} ${pad(data[4])}:${pad(data[5])}:${pad(data[6])} UTC`;
          result.tags.push({ category: 'date', key: 'PNG ModifyTime', value: stamp });
        } else {
          result.blocks.push({ name: `PNG ${type}`, bytes: chunkLen + 12, kind: 'other' });
          result.tags.push({ category: 'other', key: `Chunk ${type}`, value: `${chunkLen} bytes` });
        }
      }
      pos += 12 + chunkLen;
      if (type === 'IEND') break;
    }

    if (pos < len) {
      result.blocks.push({ name: 'Trailing Data', bytes: len - pos, kind: 'trailing' });
      result.tags.push({ category: 'other', key: 'Trailing Data (after IEND)', value: `${len - pos} bytes` });
    }
  }

  function stripPng(bytes, options = {}) {
    const keepIcc = Boolean(options.keepIcc);
    const SAFE_CHUNKS = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'acTL', 'fcTL', 'fdAT', 'sRGB']);
    if (keepIcc) SAFE_CHUNKS.add('iCCP');
    const chunks = [bytes.subarray(0, 8)]; // signature
    let pos = 8;
    const len = bytes.length;

    while (pos + 12 <= len) {
      const chunkLen = readU32BE(bytes, pos);
      if (chunkLen > len - pos - 12) break;
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      const next = pos + 12 + chunkLen;
      if (SAFE_CHUNKS.has(type)) {
        chunks.push(bytes.subarray(pos, next));
      }
      pos = next;
      if (type === 'IEND') break;
    }
    return concatBytes(chunks);
  }

  function parseWebp(bytes, result) {
    result.format = 'WebP';
    const len = bytes.length;
    let pos = 12; // skip RIFF + size + WEBP

    while (pos + 8 <= len) {
      const type = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const chunkSize = readU32LE(bytes, pos + 4);
      const dataStart = pos + 8;
      const dataEnd = Math.min(len, dataStart + chunkSize);
      const data = bytes.subarray(dataStart, dataEnd);
      const padded = chunkSize + (chunkSize & 1);

      if (type === 'VP8X' && data.length >= 10) {
        result.width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
        result.height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
      } else if (type === 'VP8 ' && !result.width && data.length >= 10) {
        if (data[3] === 0x9d && data[4] === 0x01 && data[5] === 0x2a) {
          result.width = readU16LE(data, 6) & 0x3fff;
          result.height = readU16LE(data, 8) & 0x3fff;
        }
      } else if (type === 'VP8L' && !result.width && data.length >= 5 && data[0] === 0x2f) {
        const b1 = data[1], b2 = data[2], b3 = data[3], b4 = data[4];
        result.width = 1 + (b1 | ((b2 & 0x3f) << 8));
        result.height = 1 + (((b2 & 0xc0) >> 6) | (b3 << 2) | ((b4 & 0x0f) << 10));
      } else if (type === 'EXIF') {
        result.blocks.push({ name: 'WebP EXIF', bytes: 8 + padded, kind: 'exif' });
        const tiff = startsWithAscii(data, 0, 'Exif\0\0') ? data.subarray(6) : data;
        parseTiff(tiff, result);
      } else if (type === 'XMP ') {
        result.blocks.push({ name: 'WebP XMP', bytes: 8 + padded, kind: 'xmp' });
        parseXmp(decodeUtf8(data), result);
      } else if (type === 'ICCP') {
        result.hasIcc = true;
        result.blocks.push({ name: 'WebP ICCP', bytes: 8 + padded, kind: 'icc' });
        result.tags.push({ category: 'other', key: 'ICC Color Profile', value: `${chunkSize} bytes` });
      }
      pos = dataStart + padded;
    }
  }

  function stripWebp(bytes, options = {}) {
    const keepIcc = Boolean(options.keepIcc);
    const len = bytes.length;
    const bodyChunks = [];
    let pos = 12;

    while (pos + 8 <= len) {
      const type = String.fromCharCode(bytes[pos], bytes[pos + 1], bytes[pos + 2], bytes[pos + 3]);
      const chunkSize = readU32LE(bytes, pos + 4);
      const dataStart = pos + 8;
      const padded = chunkSize + (chunkSize & 1);
      const chunkEnd = Math.min(len, dataStart + padded);

      const drop = type === 'EXIF' || type === 'XMP ' || (type === 'ICCP' && !keepIcc);
      if (!drop) {
        const copy = bytes.slice(pos, chunkEnd);
        // Clear stripped feature flags in VP8X (bit 3: EXIF, bit 2: XMP, bit 5: ICCP)
        if (type === 'VP8X' && copy.length >= 9) {
          copy[8] &= ~0x08; // EXIF
          copy[8] &= ~0x04; // XMP
          if (!keepIcc) copy[8] &= ~0x20; // ICCP
        }
        bodyChunks.push(copy);
      }
      pos = dataStart + padded;
    }

    const body = concatBytes(bodyChunks);
    const header = new Uint8Array(12);
    header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    writeU32LE(header, 4, body.length + 4);
    header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    return concatBytes([header, body]);
  }

  function inspectImage(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const format = detectFormat(bytes);
    const result = {
      format: format.toUpperCase(),
      supported: format !== 'unsupported',
      size: bytes.length,
      width: 0,
      height: 0,
      hasGps: false,
      hasIcc: false,
      orientation: 1,
      gps: null,
      blocks: [],
      tags: []
    };
    if (format === 'jpeg') parseJpeg(bytes, result);
    else if (format === 'png') parsePng(bytes, result);
    else if (format === 'webp') parseWebp(bytes, result);
    return result;
  }

  function stripImage(input, options = {}) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const format = detectFormat(bytes);
    if (format === 'jpeg') return stripJpeg(bytes, options);
    if (format === 'png') return stripPng(bytes, options);
    if (format === 'webp') return stripWebp(bytes, options);
    throw new Error('Unsupported format');
  }

  // Build authentic APP1 EXIF, APP1 XMP, APP2 ICC stub, APP13 IPTC, and COM segments for the demo sample.
  function buildSampleSegments() {
    function buildTiff() {
      const strs = [];
      const dataParts = [];
      let nextOffset = 0;

      // Helper to assemble little-endian IFD table with external payloads
      function encodeAscii(s) { return encodeUtf8(s + '\0'); }
      function makeRationalU(num, den) {
        const b = new Uint8Array(8);
        writeU32LE(b, 0, num); writeU32LE(b, 4, den);
        return b;
      }
      function makeDms(deg, min, secNum, secDen) {
        return concatBytes([makeRationalU(deg, 1), makeRationalU(min, 1), makeRationalU(secNum, secDen)]);
      }

      function buildIfdEntries(entries, baseOffset) {
        const tableSize = 2 + entries.length * 12 + 4;
        const table = new Uint8Array(tableSize);
        writeU16LE(table, 0, entries.length);
        const extras = [];
        let cursor = baseOffset + tableSize;
        entries.forEach((e, idx) => {
          const off = 2 + idx * 12;
          writeU16LE(table, off, e.tag);
          writeU16LE(table, off + 2, e.type);
          writeU32LE(table, off + 4, e.count);
          if (e.payload.length <= 4) {
            table.set(e.payload, off + 8);
          } else {
            writeU32LE(table, off + 8, cursor);
            extras.push(e.payload);
            cursor += e.payload.length;
            if (e.payload.length & 1) {
              extras.push(new Uint8Array([0]));
              cursor += 1;
            }
          }
        });
        return { bytes: concatBytes([table, ...extras]), end: cursor };
      }

      const ascii = (tag, text) => {
        const p = encodeAscii(text);
        return { tag, type: 2, count: p.length, payload: p };
      };
      const short1 = (tag, v) => {
        const p = new Uint8Array(2);
        writeU16LE(p, 0, v);
        return { tag, type: 3, count: 1, payload: p };
      };
      const long1 = (tag, v) => {
        const p = new Uint8Array(4);
        writeU32LE(p, 0, v);
        return { tag, type: 4, count: 1, payload: p };
      };
      const rat1 = (tag, n, d) => ({ tag, type: 5, count: 1, payload: makeRationalU(n, d) });

      // Placeholder offsets will be computed in two passes.
      const ifd0Count = 9; // Make, Model, Orientation, Software, DateTime, Artist, Copyright, ExifIFDPtr, GPSIFDPtr
      const ifd0HeaderEnd = 8 + 2 + ifd0Count * 12 + 4;

      const makeP = encodeAscii('Fujifilm');
      const modelP = encodeAscii('X-T5');
      const softP = encodeAscii('Ver.4.00');
      const dtP = encodeAscii('2026:11:14 06:42:18');
      const artP = encodeAscii('Sample Photographer');
      const copyP = encodeAscii('Demo sample metadata (local)');
      const pad2 = n => n + (n & 1);

      const exifOffset = ifd0HeaderEnd + pad2(makeP.length) + pad2(modelP.length) + pad2(softP.length) +
        pad2(dtP.length) + pad2(artP.length) + pad2(copyP.length);

      const exifEntries = [
        rat1(0x829a, 1, 500),     // ExposureTime 1/500
        rat1(0x829d, 56, 10),     // FNumber f/5.6
        short1(0x8827, 125),      // ISO 125
        ascii(0x9003, '2026:11:14 06:42:18'),
        ascii(0x9004, '2026:11:14 06:42:18'),
        rat1(0x920a, 350, 10),    // FocalLength 35mm
        short1(0xa001, 1),        // ColorSpace sRGB
        ascii(0xa434, 'XF35mmF1.4 R')
      ];
      const exifBuilt = buildIfdEntries(exifEntries, exifOffset);
      const gpsOffset = exifBuilt.end;

      const gpsEntries = [
        ascii(0x0001, 'N'),
        { tag: 0x0002, type: 5, count: 3, payload: makeDms(25, 2, 10, 10) },
        ascii(0x0003, 'E'),
        { tag: 0x0004, type: 5, count: 3, payload: makeDms(121, 33, 520, 10) },
        { tag: 0x0005, type: 1, count: 1, payload: new Uint8Array([0]) },
        rat1(0x0006, 185, 10),
        ascii(0x001d, '2026:11:14')
      ];
      const gpsBuilt = buildIfdEntries(gpsEntries, gpsOffset);

      const ifd0Entries = [
        ascii(0x010f, 'Fujifilm'),
        ascii(0x0110, 'X-T5'),
        short1(0x0112, 1),
        ascii(0x0131, 'Ver.4.00'),
        ascii(0x0132, '2026:11:14 06:42:18'),
        ascii(0x013b, 'Sample Photographer'),
        ascii(0x8298, 'Demo sample metadata (local)'),
        long1(0x8769, exifOffset),
        long1(0x8825, gpsOffset)
      ];
      const ifd0Built = buildIfdEntries(ifd0Entries, 8);

      const header = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
      void strs; void dataParts; void nextOffset;
      return concatBytes([header, ifd0Built.bytes, exifBuilt.bytes, gpsBuilt.bytes]);
    }

    function segment(markerByte, payload) {
      const hdr = new Uint8Array(4);
      hdr[0] = 0xff; hdr[1] = markerByte;
      writeU16BE(hdr, 2, payload.length + 2);
      return concatBytes([hdr, payload]);
    }

    const exifPayload = concatBytes([encodeUtf8('Exif\0\0'), buildTiff()]);
    const xmpXml = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>' +
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" ' +
      'xmp:CreatorTool="Sample Camera App 2.1" photoshop:City="Taipei" photoshop:Country="Taiwan"/>' +
      '</rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
    const xmpPayload = concatBytes([encodeUtf8('http://ns.adobe.com/xap/1.0/\0'), encodeUtf8(xmpXml)]);
    const iccPayload = concatBytes([encodeUtf8('ICC_PROFILE\0'), new Uint8Array([1, 1]), encodeUtf8('sRGB IEC61966-2.1 (demo)')]);
    const iptcPayload = concatBytes([encodeUtf8('Photoshop 3.0\0'), encodeUtf8('8BIM'), new Uint8Array([0x04, 0x04, 0, 0, 0, 0, 0, 4, 0x64, 0x65, 0x6d, 0x6f])]);
    const comPayload = encodeUtf8('Demo photo comment — generated locally to preview metadata removal');

    return concatBytes([
      segment(0xe1, exifPayload),
      segment(0xe1, xmpPayload),
      segment(0xe2, iccPayload),
      segment(0xed, iptcPayload),
      segment(0xfe, comPayload)
    ]);
  }

  function injectSampleMetadata(jpegBytes) {
    const bytes = jpegBytes instanceof Uint8Array ? jpegBytes : new Uint8Array(jpegBytes);
    if (detectFormat(bytes) !== 'jpeg') return bytes;
    // Insert right after SOI + optional APP0 JFIF segment
    let insertAt = 2;
    if (bytes.length > 6 && bytes[2] === 0xff && bytes[3] === 0xe0) {
      const segLen = readU16BE(bytes, 4);
      if (4 + segLen <= bytes.length) insertAt = 4 + segLen;
    }
    return concatBytes([bytes.subarray(0, insertAt), buildSampleSegments(), bytes.subarray(insertAt)]);
  }

  // Zero-dependency STORE ZIP packager with neutral 1980-01-01 timestamps (privacy-preserving).
  function createZip(entries) {
    const used = new Map();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    function uniqueName(rawName) {
      const safe = String(rawName || 'photo').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
      const count = used.get(safe) || 0;
      used.set(safe, count + 1);
      if (count === 0) return safe;
      const dot = safe.lastIndexOf('.');
      if (dot > 0) return `${safe.slice(0, dot)}-${count + 1}${safe.slice(dot)}`;
      return `${safe}-${count + 1}`;
    }

    for (const entry of entries) {
      const nameBytes = encodeUtf8(uniqueName(entry.name));
      const data = entry.bytes instanceof Uint8Array ? entry.bytes : new Uint8Array(entry.bytes);
      const sum = crc32(data);

      // Local file header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      writeU32LE(lh, 0, 0x04034b50);
      writeU16LE(lh, 4, 20);      // version needed
      writeU16LE(lh, 6, 0x0800);  // UTF-8 filename flag
      writeU16LE(lh, 8, 0);       // STORE (no compression)
      writeU16LE(lh, 10, 0x0000); // 00:00:00
      writeU16LE(lh, 12, 0x0021); // 1980-01-01 (neutral privacy date)
      writeU32LE(lh, 14, sum);
      writeU32LE(lh, 18, data.length);
      writeU32LE(lh, 22, data.length);
      writeU16LE(lh, 26, nameBytes.length);
      writeU16LE(lh, 28, 0);
      lh.set(nameBytes, 30);

      localParts.push(lh, data);

      // Central directory header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      writeU32LE(ch, 0, 0x02014b50);
      writeU16LE(ch, 4, 20);
      writeU16LE(ch, 6, 20);
      writeU16LE(ch, 8, 0x0800);
      writeU16LE(ch, 10, 0);
      writeU16LE(ch, 12, 0x0000);
      writeU16LE(ch, 14, 0x0021);
      writeU32LE(ch, 16, sum);
      writeU32LE(ch, 20, data.length);
      writeU32LE(ch, 24, data.length);
      writeU16LE(ch, 28, nameBytes.length);
      writeU16LE(ch, 30, 0);
      writeU16LE(ch, 32, 0);
      writeU16LE(ch, 34, 0);
      writeU16LE(ch, 36, 0);
      writeU32LE(ch, 38, 0);
      writeU32LE(ch, 42, offset);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + data.length;
    }

    const central = concatBytes(centralParts);
    const end = new Uint8Array(22);
    writeU32LE(end, 0, 0x06054b50);
    writeU16LE(end, 4, 0);
    writeU16LE(end, 6, 0);
    writeU16LE(end, 8, entries.length);
    writeU16LE(end, 10, entries.length);
    writeU32LE(end, 12, central.length);
    writeU32LE(end, 16, offset);
    writeU16LE(end, 20, 0);

    return concatBytes([...localParts, central, end]);
  }

  const api = {
    detectFormat,
    inspectImage,
    stripImage,
    injectSampleMetadata,
    createZip,
    crc32
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ExifEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
