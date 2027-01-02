import type { DesignAsset, DesignSystemDef } from '../model/types';
import { slugify } from '../model/ids';

function parseHex(hex: string): [number, number, number] | null {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

function channelLuminance(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function computeContrastRatio(hexA: string, hexB: string): number | null {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return null;
  const la = 0.2126 * channelLuminance(a[0]) + 0.7152 * channelLuminance(a[1]) + 0.0722 * channelLuminance(a[2]);
  const lb = 0.2126 * channelLuminance(b[0]) + 0.7152 * channelLuminance(b[1]) + 0.0722 * channelLuminance(b[2]);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function contrastGrade(ratio: number | null): { label: string; tone: 'ok' | 'warn' | 'low' } {
  if (ratio === null) return { label: 'N/A', tone: 'low' };
  if (ratio >= 7) return { label: 'AAA', tone: 'ok' };
  if (ratio >= 4.5) return { label: 'AA', tone: 'ok' };
  if (ratio >= 3) return { label: 'AA Large', tone: 'warn' };
  return { label: 'Low', tone: 'low' };
}

function toCssVarName(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('--')) return trimmed;
  return `--${slugify(trimmed)}`;
}

export function generateDesignSystemCss(ds: DesignSystemDef): string {
  const lightLines: string[] = [];
  const darkLines: string[] = [];

  for (const c of ds.colors) {
    const varName = `--color-${slugify(c.name)}`;
    lightLines.push(`  ${varName}: ${c.lightHex};`);
    if (c.darkHex) {
      darkLines.push(`  ${varName}: ${c.darkHex};`);
    }
  }
  for (const t of ds.tokens) {
    const varName = toCssVarName(t.name || t.id);
    lightLines.push(`  ${varName}: ${t.value};`);
  }

  const sections: string[] = [];
  sections.push([':root {', ...(lightLines.length > 0 ? lightLines : ['  /* No tokens yet */']), '}'].join('\n'));
  if (darkLines.length > 0) {
    sections.push(['.dark {', ...darkLines, '}'].join('\n'));
  }
  return sections.join('\n\n');
}

export function isHtmlAsset(asset: Pick<DesignAsset, 'mimeType' | 'filename'>): boolean {
  const mime = (asset.mimeType || '').toLowerCase();
  const name = (asset.filename || '').toLowerCase();
  return mime.includes('html') || name.endsWith('.html') || name.endsWith('.htm');
}

export function decodeHtmlAssetContent(asset: Pick<DesignAsset, 'dataUrl'>): string {
  if (!asset.dataUrl) return '';
  return new TextDecoder().decode(dataUrlToBytes(asset.dataUrl));
}

export function getAssetExtension(mimeType: string, fallbackFilename?: string): string {
  const mime = (mimeType || '').toLowerCase();
  if (mime.includes('svg')) return 'svg';
  if (mime.includes('html')) return 'html';
  if (mime.includes('png')) return 'png';
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('gif')) return 'gif';
  if (fallbackFilename && fallbackFilename.includes('.')) {
    return fallbackFilename.split('.').pop()!.toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  }
  return 'bin';
}

export function assetExportFilename(asset: Pick<DesignAsset, 'id' | 'title' | 'mimeType' | 'filename'>): string {
  const ext = getAssetExtension(asset.mimeType, asset.filename);
  return `${asset.id}-${slugify(asset.title)}.${ext}`;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Decodes a `data:` URL (either UTF-8 URI-encoded SVG or base64 binary) into raw bytes.
 * Works identically in Node (Vitest) and browser environments.
 */
export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return new Uint8Array(0);
  const header = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (/;base64/i.test(header)) {
    if (typeof atob === 'function') {
      const binary = atob(payload);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        out[i] = binary.charCodeAt(i);
      }
      return out;
    }
    return new Uint8Array(Buffer.from(payload, 'base64'));
  }
  const decoded = decodeURIComponent(payload);
  return new TextEncoder().encode(decoded);
}

/**
 * Encodes raw bytes back into a `data:` URL (UTF-8 URI-encoded for SVG, base64 for binary rasters).
 * Works identically in Node and browser environments.
 */
export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  const mime = (mimeType || 'application/octet-stream').trim();
  const lower = mime.toLowerCase();
  if (lower.includes('svg')) {
    const text = new TextDecoder().decode(bytes);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  }
  if (lower.includes('html')) {
    const text = new TextDecoder().decode(bytes);
    return `data:text/html;charset=utf-8,${encodeURIComponent(text)}`;
  }
  let base64: string;
  if (typeof btoa === 'function') {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    base64 = btoa(binary);
  } else {
    base64 = Buffer.from(bytes).toString('base64');
  }
  return `data:${mime};base64,${base64}`;
}

export interface ProcessedAsset {
  title: string;
  filename: string;
  mimeType: string;
  dataUrl: string;
  byteSize: number;
  width?: number;
  height?: number;
}

export async function processUploadedAssetFile(
  file: File,
  options: { optimizeRasters: boolean; maxDim?: number },
): Promise<ProcessedAsset> {
  const maxDim = options.maxDim ?? 1600;
  const titleFromFile = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Asset';
  const lowerName = file.name.toLowerCase();
  const mimeType =
    file.type ||
    (lowerName.endsWith('.svg')
      ? 'image/svg+xml'
      : lowerName.endsWith('.html') || lowerName.endsWith('.htm')
        ? 'text/html'
        : 'application/octet-stream');

  if (mimeType === 'image/svg+xml' || lowerName.endsWith('.svg')) {
    const text = await file.text();
    const vbMatch = /viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)/i.exec(text);
    const width = vbMatch ? Math.round(Number(vbMatch[1])) : undefined;
    const height = vbMatch ? Math.round(Number(vbMatch[2])) : undefined;
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
    return {
      title: titleFromFile,
      filename: file.name,
      mimeType: 'image/svg+xml',
      dataUrl,
      byteSize: new TextEncoder().encode(text).length,
      width,
      height,
    };
  }

  if (mimeType.toLowerCase().includes('html') || lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
    const text = await file.text();
    const dataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(text)}`;
    return {
      title: titleFromFile,
      filename: file.name,
      mimeType: 'text/html',
      dataUrl,
      byteSize: new TextEncoder().encode(text).length,
    };
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read asset file'));
    reader.readAsDataURL(file);
  });

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return {
      title: titleFromFile,
      filename: file.name,
      mimeType,
      dataUrl: rawDataUrl,
      byteSize: file.size,
    };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = rawDataUrl;
    });
    const origW = img.naturalWidth;
    const origH = img.naturalHeight;

    if (options.optimizeRasters && Math.max(origW, origH) > maxDim) {
      const ratio = maxDim / Math.max(origW, origH);
      const targetW = Math.max(1, Math.round(origW * ratio));
      const targetH = Math.max(1, Math.round(origH * ratio));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const outMime = mimeType === 'image/png' ? 'image/webp' : mimeType;
        const optimizedUrl = canvas.toDataURL(outMime === 'image/gif' ? 'image/png' : outMime, 0.86);
        const optBytes = dataUrlToBytes(optimizedUrl).length;
        if (optBytes < file.size) {
          return {
            title: titleFromFile,
            filename: file.name,
            mimeType: optimizedUrl.slice(5, optimizedUrl.indexOf(';')) || outMime,
            dataUrl: optimizedUrl,
            byteSize: optBytes,
            width: targetW,
            height: targetH,
          };
        }
      }
    }

    return {
      title: titleFromFile,
      filename: file.name,
      mimeType,
      dataUrl: rawDataUrl,
      byteSize: file.size,
      width: origW,
      height: origH,
    };
  } catch {
    return {
      title: titleFromFile,
      filename: file.name,
      mimeType,
      dataUrl: rawDataUrl,
      byteSize: file.size,
    };
  }
}
