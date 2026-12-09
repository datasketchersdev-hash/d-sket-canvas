/**
 * ExportFormatOptions
 * PNG/SVG/PDF/JSON 포맷별 옵션 UI 패널
 */

import { memo } from 'react';
import * as Tabs from '@radix-ui/react-tabs';

import { Label } from '@d-sket/design-system';
import { Input } from '@d-sket/design-system';
import { Switch } from '@d-sket/design-system';
import { cn } from '@/lib/utils';
import type {
  ExportFormat,
  PngExportOptions,
  PdfExportOptions,
  SvgExportOptions,
  JsonExportOptions,
} from '@/types/export';

// ──────────────────────────────────────────────────────────────────────────────
// SwitchField — 재사용 가능한 토글 행
// ──────────────────────────────────────────────────────────────────────────────

interface SwitchFieldProps {
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

const SwitchField = memo(function SwitchField({
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
}: SwitchFieldProps) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <Label className="text-sm">{label}</Label>
        <p className="text-xs text-[var(--color-text-tertiary)]">{description}</p>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
      />
    </div>
  );
});

// ──────────────────────────────────────────────────────────────────────────────
// 포맷별 옵션 패널
// ──────────────────────────────────────────────────────────────────────────────

interface JsonOptionsProps {
  options: JsonExportOptions;
  onChange: (opts: JsonExportOptions) => void;
  disabled?: boolean;
}

export const JsonOptions = memo(function JsonOptions({
  options,
  onChange,
  disabled,
}: JsonOptionsProps) {
  return (
    <Tabs.Content value="json" className="space-y-4">
      <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
        <h3 className="text-sm font-medium text-[var(--color-text-primary)]">JSON Options</h3>
        <SwitchField
          label="Include Metadata"
          description="Include timestamps, author info, and version"
          checked={options.includeMetadata}
          onCheckedChange={(checked) => onChange({ ...options, includeMetadata: checked })}
          disabled={disabled}
        />
        <SwitchField
          label="Pretty Print"
          description="Format JSON with indentation"
          checked={options.prettyPrint}
          onCheckedChange={(checked) => onChange({ ...options, prettyPrint: checked })}
          disabled={disabled}
        />
      </div>
    </Tabs.Content>
  );
});

interface PngOptionsProps {
  options: PngExportOptions;
  onChange: (opts: PngExportOptions) => void;
  disabled?: boolean;
}

export const PngOptions = memo(function PngOptions({
  options,
  onChange,
  disabled,
}: PngOptionsProps) {
  return (
    <Tabs.Content value="png" className="space-y-4">
      <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
        <h3 className="text-sm font-medium text-[var(--color-text-primary)]">PNG Options</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-sm mb-1.5 block">Width</Label>
            <Input
              type="number"
              value={options.width}
              onChange={(e) => onChange({ ...options, width: parseInt(e.target.value) || 1920 })}
              disabled={disabled}
              min={100}
              max={8000}
            />
          </div>
          <div>
            <Label className="text-sm mb-1.5 block">Height</Label>
            <Input
              type="number"
              value={options.height}
              onChange={(e) => onChange({ ...options, height: parseInt(e.target.value) || 1080 })}
              disabled={disabled}
              min={100}
              max={8000}
            />
          </div>
        </div>
        <div>
          <Label className="text-sm mb-2 flex items-center justify-between">
            <span>Scale</span>
            <span className="text-[var(--color-text-tertiary)]">{options.scale}x</span>
          </Label>
          <input
            type="range"
            min={1}
            max={4}
            step={0.5}
            value={options.scale}
            onChange={(e) => onChange({ ...options, scale: parseFloat(e.target.value) })}
            disabled={disabled}
            className="w-full accent-primary-500"
          />
          <div className="flex justify-between text-xs text-[var(--color-text-tertiary)] mt-1">
            <span>1x</span>
            <span>2x</span>
            <span>3x</span>
            <span>4x</span>
          </div>
        </div>
        <SwitchField
          label="Transparent Background"
          description="Export with transparent background"
          checked={options.transparent}
          onCheckedChange={(checked) => onChange({ ...options, transparent: checked })}
          disabled={disabled}
        />
      </div>
    </Tabs.Content>
  );
});

interface SvgOptionsProps {
  options: SvgExportOptions;
  onChange: (opts: SvgExportOptions) => void;
  disabled?: boolean;
}

export const SvgOptions = memo(function SvgOptions({
  options,
  onChange,
  disabled,
}: SvgOptionsProps) {
  return (
    <Tabs.Content value="svg" className="space-y-4">
      <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
        <h3 className="text-sm font-medium text-[var(--color-text-primary)]">SVG Options</h3>
        {/* #981: Dark Theme — 커스텀 SVG 생성기 활성화 */}
        <SwitchField
          label="Dark Theme"
          description="Semantic node colors + dark grid background (FE=Cyan, BE=Emerald, DB=Violet…)"
          checked={options.darkTheme ?? false}
          onCheckedChange={(checked) => onChange({ ...options, darkTheme: checked })}
          disabled={disabled}
        />
        <SwitchField
          label="Include Styles"
          description="Embed CSS styles in SVG (light mode only)"
          checked={options.includeStyles}
          onCheckedChange={(checked) => onChange({ ...options, includeStyles: checked })}
          disabled={disabled || options.darkTheme}
        />
        <SwitchField
          label="Minify Output"
          description="Reduce file size by removing whitespace"
          checked={options.minify}
          onCheckedChange={(checked) => onChange({ ...options, minify: checked })}
          disabled={disabled}
        />
      </div>
    </Tabs.Content>
  );
});

interface PdfOptionsProps {
  options: PdfExportOptions;
  onChange: (opts: PdfExportOptions) => void;
  disabled?: boolean;
}

export const PdfOptions = memo(function PdfOptions({
  options,
  onChange,
  disabled,
}: PdfOptionsProps) {
  return (
    <Tabs.Content value="pdf" className="space-y-4">
      <div className="rounded-lg border border-[var(--color-border)] p-4 space-y-4">
        <h3 className="text-sm font-medium text-[var(--color-text-primary)]">PDF Options</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-sm mb-1.5 block">Page Size</Label>
            <select
              value={options.pageSize}
              onChange={(e) =>
                onChange({ ...options, pageSize: e.target.value as PdfExportOptions['pageSize'] })
              }
              disabled={disabled}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] focus:border-[var(--color-border-strong)] focus:outline-none"
            >
              <option value="a4">A4</option>
              <option value="a3">A3</option>
              <option value="letter">Letter</option>
              <option value="legal">Legal</option>
            </select>
          </div>
          <div>
            <Label className="text-sm mb-1.5 block">Orientation</Label>
            <select
              value={options.orientation}
              onChange={(e) =>
                onChange({
                  ...options,
                  orientation: e.target.value as PdfExportOptions['orientation'],
                })
              }
              disabled={disabled}
              className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] focus:border-[var(--color-border-strong)] focus:outline-none"
            >
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </div>
        </div>
        <div>
          <Label className="text-sm mb-2 flex items-center justify-between">
            <span>Margins</span>
            <span className="text-[var(--color-text-tertiary)]">{options.margins}px</span>
          </Label>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={options.margins}
            onChange={(e) => onChange({ ...options, margins: parseInt(e.target.value) })}
            disabled={disabled}
            className="w-full accent-primary-500"
          />
          <div className="flex justify-between text-xs text-[var(--color-text-tertiary)] mt-1">
            <span>0px</span>
            <span>50px</span>
            <span>100px</span>
          </div>
        </div>
      </div>
    </Tabs.Content>
  );
});

// ──────────────────────────────────────────────────────────────────────────────
// 포맷 탭 리스트 + 옵션 패널 통합 컴포넌트
// ──────────────────────────────────────────────────────────────────────────────

import { FileJson, Image, FileText, FileCode } from 'lucide-react';

const FORMAT_ICONS: Record<ExportFormat, typeof FileJson> = {
  json: FileJson,
  png: Image,
  svg: FileCode,
  pdf: FileText,
};

export interface ExportFormatOptionsProps {
  activeFormat: ExportFormat;
  onFormatChange: (format: ExportFormat) => void;
  pngOptions: PngExportOptions;
  onPngChange: (opts: PngExportOptions) => void;
  pdfOptions: PdfExportOptions;
  onPdfChange: (opts: PdfExportOptions) => void;
  svgOptions: SvgExportOptions;
  onSvgChange: (opts: SvgExportOptions) => void;
  jsonOptions: JsonExportOptions;
  onJsonChange: (opts: JsonExportOptions) => void;
  disabled?: boolean;
}

export const ExportFormatOptions = memo(function ExportFormatOptions({
  activeFormat,
  onFormatChange,
  pngOptions,
  onPngChange,
  pdfOptions,
  onPdfChange,
  svgOptions,
  onSvgChange,
  jsonOptions,
  onJsonChange,
  disabled,
}: ExportFormatOptionsProps) {
  return (
    <Tabs.Root
      value={activeFormat}
      onValueChange={(value) => onFormatChange(value as ExportFormat)}
    >
      <Tabs.List className="flex gap-2 mb-6">
        {(Object.keys(FORMAT_ICONS) as ExportFormat[]).map((format) => {
          const Icon = FORMAT_ICONS[format];
          return (
            <Tabs.Trigger
              key={format}
              value={format}
              disabled={disabled}
              className={cn(
                'flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-lg border transition-all',
                activeFormat === format
                  ? 'border-[var(--color-button-selected-border)] bg-[var(--color-button-selected)] text-[color:var(--color-button-selected-foreground)]'
                  : 'border-[var(--color-border)] text-[var(--color-text-secondary)] hover:border-[var(--color-button-selected-border)]',
                disabled && 'opacity-50 cursor-not-allowed'
              )}
            >
              <Icon className="h-4 w-4" />
              <span className="text-sm font-medium">{format.toUpperCase()}</span>
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>

      <JsonOptions options={jsonOptions} onChange={onJsonChange} disabled={disabled} />
      <PngOptions options={pngOptions} onChange={onPngChange} disabled={disabled} />
      <SvgOptions options={svgOptions} onChange={onSvgChange} disabled={disabled} />
      <PdfOptions options={pdfOptions} onChange={onPdfChange} disabled={disabled} />
    </Tabs.Root>
  );
});
