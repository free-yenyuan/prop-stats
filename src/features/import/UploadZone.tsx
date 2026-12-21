/**
 * File: src/features/import/UploadZone.tsx
 * Summary: Tactile CSV dropzone (drag/drop + keyboard/click) and selected-file chips bar.
 * Last modified: 2026-12-21
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileSpreadsheet, ShieldCheck, Trash2, UploadCloud, X } from 'lucide-react';
import { Button, IconButton, Spinner } from '@/components/ui';
import { cn } from '@/lib/format';
import { formatFileSize, type LocalUploadFile } from './importTypes';

export interface UploadZoneProps {
  onFiles: (files: File[]) => void | Promise<void>;
  disabled?: boolean;
  reading?: boolean;
}

export function UploadZone({ onFiles, disabled = false, reading = false }: UploadZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepthRef = useRef(0);
  const [dragOver, setDragOver] = useState(false);

  // Dropping a file outside the zone must never navigate the window to the file.
  useEffect(() => {
    const preventFileDrop = (event: globalThis.DragEvent) => {
      const types = event.dataTransfer?.types;
      if (types && Array.from(types).includes('Files')) event.preventDefault();
    };
    window.addEventListener('dragover', preventFileDrop);
    window.addEventListener('drop', preventFileDrop);
    return () => {
      window.removeEventListener('dragover', preventFileDrop);
      window.removeEventListener('drop', preventFileDrop);
    };
  }, []);

  const openPicker = useCallback(() => {
    if (disabled || reading) return;
    inputRef.current?.click();
  }, [disabled, reading]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files ? Array.from(event.target.files) : [];
    // Reset so selecting the same file again fires change.
    event.target.value = '';
    if (selected.length > 0) void onFiles(selected);
  };

  const handleDragEnter = (event: DragEvent<HTMLButtonElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setDragOver(true);
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragOver(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    if (disabled) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDragOver(false);
    const dropped = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (dropped.length > 0) void onFiles(dropped);
  };

  const busy = disabled || reading;

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="import-file-input"
        onChange={handleChange}
      />
      <button
        type="button"
        onClick={openPicker}
        disabled={busy}
        aria-label="选择或拖入 Tradovate CSV 文件（支持多选）"
        aria-describedby="import-dropzone-hint"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={cn(
          'group relative flex w-full cursor-pointer flex-col items-center justify-center gap-3 overflow-hidden rounded-xl border border-dashed px-5 py-9 text-center transition-terminal select-none sm:py-11',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          'disabled:cursor-not-allowed disabled:opacity-60',
          dragOver
            ? 'scale-[1.004] border-accent bg-accent-soft/70 ring-2 ring-accent/25'
            : 'border-line-strong bg-surface-2/35 hover:border-accent-line hover:bg-surface-2/65',
        )}
      >
        {/* corner ticks for a tactile terminal frame */}
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 border-t border-l transition-terminal',
            dragOver ? 'border-accent' : 'border-line-strong group-hover:border-accent-line',
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-2.5 right-2.5 h-3.5 w-3.5 border-t border-r transition-terminal',
            dragOver ? 'border-accent' : 'border-line-strong group-hover:border-accent-line',
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute bottom-2.5 left-2.5 h-3.5 w-3.5 border-b border-l transition-terminal',
            dragOver ? 'border-accent' : 'border-line-strong group-hover:border-accent-line',
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute right-2.5 bottom-2.5 h-3.5 w-3.5 border-r border-b transition-terminal',
            dragOver ? 'border-accent' : 'border-line-strong group-hover:border-accent-line',
          )}
        />

        <span
          aria-hidden="true"
          className={cn(
            'inline-flex h-12 w-12 items-center justify-center rounded-xl border transition-terminal',
            dragOver
              ? 'border-accent-line bg-accent-soft text-accent'
              : 'border-line-strong bg-surface-2 text-accent group-hover:-translate-y-0.5 group-hover:border-accent-line',
          )}
        >
          {reading ? <Spinner size="md" label="正在读取文件" /> : <UploadCloud className="h-5 w-5" />}
        </span>

        <span className="pointer-events-none flex flex-col items-center gap-1">
          <span className="text-[14px] font-medium text-ink sm:text-[15px]">
            {reading
              ? '正在读取文件…'
              : dragOver
                ? '松开鼠标即可添加文件'
                : '拖拽 Tradovate CSV 到此处，或点击选择文件'}
          </span>
          <span id="import-dropzone-hint" className="max-w-xl text-xs leading-relaxed text-ink-3">
            支持一次选择多个文件（推荐同时导入 Performance 与 Cash History），按表头自动识别报表类型，不依赖文件名。
          </span>
        </span>

        <span className="pointer-events-none flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            仅在本机解析
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
            仅接受 .csv
          </span>
          <span className="hidden sm:inline">可拖拽 · 可点击 · 可多选</span>
        </span>
      </button>
    </div>
  );
}

export interface SelectedFilesBarProps {
  files: LocalUploadFile[];
  onRemove: (key: string) => void;
  onClear: () => void;
  disabled?: boolean;
}

export function SelectedFilesBar({ files, onRemove, onClear, disabled = false }: SelectedFilesBarProps) {
  if (files.length === 0) return null;
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  return (
    <div className="rounded-lg border border-line bg-surface-1/70 px-3 py-2.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2">
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-accent-line bg-accent-soft px-1.5 font-mono text-[11px] font-medium text-accent tabular-nums">
            {files.length}
          </span>
          <span>
            已选择 <span className="font-medium text-ink">{files.length}</span> 个文件
          </span>
          <span className="text-ink-3">· 合计 {formatFileSize(totalBytes)}</span>
        </div>
        <Button
          variant="ghost"
          size="xs"
          onClick={onClear}
          disabled={disabled}
          icon={<Trash2 className="h-3.5 w-3.5" />}
        >
          清空
        </Button>
      </div>
      <ul className="flex flex-wrap gap-2" aria-label="已选择的文件">
        {files.map((file) => (
          <li
            key={file.key}
            className="flex max-w-full min-w-0 items-center gap-1.5 rounded-md border border-line bg-surface-2 py-1 pr-1 pl-2.5 text-xs text-ink animate-fade-in"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="min-w-0 max-w-[220px] truncate font-medium sm:max-w-[300px]" title={file.fileName}>
              {file.fileName}
            </span>
            <span className="shrink-0 font-mono text-[11px] text-ink-3 tabular-nums">
              {formatFileSize(file.size)}
            </span>
            <IconButton
              size="xs"
              variant="ghost"
              label={`移除 ${file.fileName}`}
              disabled={disabled}
              onClick={() => onRemove(file.key)}
              icon={<X className="h-3.5 w-3.5" />}
              className="h-6 w-6"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
