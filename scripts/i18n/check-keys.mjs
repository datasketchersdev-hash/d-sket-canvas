#!/usr/bin/env node
/**
 * i18n 키 정합성 검사 — locale 간 누락/잉여 키 + 코드 사용 vs 정의 비교.
 *
 * Usage:
 *   node scripts/i18n/check-keys.mjs              # 일반 실행
 *   node scripts/i18n/check-keys.mjs --strict     # 누락 1개 이상 시 exit 1 (CI 게이트)
 *   node scripts/i18n/check-keys.mjs --json       # JSON 보고서 출력
 *
 * 검사 항목
 * 1) Locale 간 누락 — `en/auth.json`에 있고 `ko/auth.json`에 없으면 누락 보고
 * 2) Namespace 간 누락 — locale별 namespace 파일 set 차이
 * 3) (heuristic) 정적 t('key') 사용을 grep해서 정의됐지만 미사용 가능성 후보 제시
 */
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingLocaleKeys } from './plural-keys.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const LOCALES_DIR = join(__dirname, '../../packages/frontend/src/locales');
const SRC_DIR = join(__dirname, '../../packages/frontend/src');

const flags = process.argv.slice(2);
const STRICT = flags.includes('--strict');
const JSON_OUT = flags.includes('--json');

// ─── locale 디렉토리 ──────────────────────────────────────────────────
const locales = readdirSync(LOCALES_DIR).filter((d) =>
  statSync(join(LOCALES_DIR, d)).isDirectory(),
);

if (locales.length === 0) {
  console.error('No locale directories found.');
  process.exit(1);
}

// ─── flatten keys ─────────────────────────────────────────────────────
function flatten(obj, prefix = '') {
  const out = new Set();
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const sub of flatten(v, path)) out.add(sub);
    } else {
      out.add(path);
    }
  }
  return out;
}

// ─── locale별 namespace → flatten keys ───────────────────────────────
function loadLocale(locale) {
  const dir = join(LOCALES_DIR, locale);
  const namespaces = {};
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json')) continue;
    const ns = basename(file, '.json');
    const content = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
    namespaces[ns] = flatten(content);
  }
  return namespaces;
}

const data = Object.fromEntries(locales.map((l) => [l, loadLocale(l)]));

// ─── 1) Namespace 누락 ─────────────────────────────────────────────────
const allNamespaces = new Set(
  Object.values(data).flatMap((nsMap) => Object.keys(nsMap)),
);

const missingNamespaces = {};
for (const locale of locales) {
  for (const ns of allNamespaces) {
    if (!data[locale][ns]) {
      missingNamespaces[locale] ??= [];
      missingNamespaces[locale].push(ns);
    }
  }
}

// ─── 2) Locale 간 키 누락 ──────────────────────────────────────────────
// reference = 합집합. locale마다 빠진 키 보고
const missingByLocale = {};
for (const ns of allNamespaces) {
  const union = new Set();
  for (const locale of locales) {
    if (data[locale][ns]) for (const k of data[locale][ns]) union.add(k);
  }
  for (const locale of locales) {
    const have = data[locale][ns] ?? new Set();
    const missing = missingLocaleKeys(locale, union, have);
    if (missing.length > 0) {
      missingByLocale[locale] ??= {};
      missingByLocale[locale][ns] = missing;
    }
  }
}

// ─── 3) (heuristic) 코드에서 t('...') 사용 정적 추출 ──────────────────
function walkSource(dir, fileList = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '__tests__' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walkSource(full, fileList);
    else if (/\.(ts|tsx)$/.test(entry)) fileList.push(full);
  }
  return fileList;
}

const allSourceFiles = walkSource(SRC_DIR);
const usedKeys = new Set();
const T_REGEX = /\bt\(\s*['"`]([^'"`]+?)['"`]/g;

for (const file of allSourceFiles) {
  const content = readFileSync(file, 'utf-8');
  for (const m of content.matchAll(T_REGEX)) {
    usedKeys.add(m[1]);
  }
}

// 정의된 모든 키 (locale 합집합 — namespace 접두어 포함)
const allDefinedKeys = new Set();
for (const locale of locales) {
  for (const [ns, keys] of Object.entries(data[locale])) {
    for (const k of keys) allDefinedKeys.add(`${ns}:${k}`);
  }
}

// 잠재적 미사용 키: 정의됐지만 코드에서 ns:key 또는 key 형태로 발견 안 됨
// heuristic — `useTranslation('ns')` 후 `t('key')` 패턴은 ns 접두어 없이 사용되므로
// `key`만 매치되어도 used로 카운트 (false positive 방지)
const potentiallyUnused = [];
for (const fullKey of allDefinedKeys) {
  const [, key] = fullKey.split(':', 2);
  if (!usedKeys.has(fullKey) && !usedKeys.has(key)) {
    potentiallyUnused.push(fullKey);
  }
}

// ─── 보고서 ───────────────────────────────────────────────────────────
const report = {
  locales,
  namespaces: [...allNamespaces].sort(),
  missingNamespaces,
  missingByLocale,
  totalDefinedKeys: allDefinedKeys.size,
  totalUsedInSource: usedKeys.size,
  potentiallyUnused: potentiallyUnused.slice(0, 50),
  potentiallyUnusedCount: potentiallyUnused.length,
};

if (JSON_OUT) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log('=== i18n 정합성 검사 ===');
  console.log(`Locales: ${locales.join(', ')}`);
  console.log(`Namespaces: ${[...allNamespaces].sort().join(', ')}`);
  console.log();

  if (Object.keys(missingNamespaces).length > 0) {
    console.log('🚨 누락된 namespace (locale별):');
    for (const [l, nss] of Object.entries(missingNamespaces)) {
      console.log(`  ${l}: ${nss.join(', ')}`);
    }
  } else {
    console.log('✅ 모든 locale이 동일한 namespace 보유');
  }
  console.log();

  let totalMissing = 0;
  if (Object.keys(missingByLocale).length > 0) {
    console.log('🚨 누락된 키 (locale별):');
    for (const [l, byNs] of Object.entries(missingByLocale)) {
      const sum = Object.values(byNs).reduce((a, b) => a + b.length, 0);
      totalMissing += sum;
      console.log(`  ${l}: ${sum}개 누락`);
      for (const [ns, keys] of Object.entries(byNs)) {
        console.log(`    ${ns}: ${keys.length}개 — ${keys.slice(0, 3).join(', ')}${keys.length > 3 ? '...' : ''}`);
      }
    }
  } else {
    console.log('✅ Locale 간 키 누락 0건');
  }
  console.log();

  console.log(`정의 키: ${allDefinedKeys.size}, 코드 사용 키: ${usedKeys.size}`);
  console.log(`잠재 미사용 (heuristic): ${potentiallyUnused.length}개`);
  if (potentiallyUnused.length > 0 && potentiallyUnused.length <= 20) {
    for (const k of potentiallyUnused) console.log(`  - ${k}`);
  } else if (potentiallyUnused.length > 20) {
    console.log(`  (--json 모드로 전체 목록 확인. 상위 20개:)`);
    for (const k of potentiallyUnused.slice(0, 20)) console.log(`  - ${k}`);
  }
  console.log();

  if (STRICT && (totalMissing > 0 || Object.keys(missingNamespaces).length > 0)) {
    console.log('❌ STRICT 모드: 누락 발견 — exit 1');
    process.exit(1);
  }
  console.log('✅ 검사 완료');
}
