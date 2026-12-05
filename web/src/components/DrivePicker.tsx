import { ChevronRight, File, Folder, HardDrive } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { formatSize } from '../lib/format';
import type { ComposeAttachment } from '../lib/types';
import { Empty, Modal, Spinner } from './ui';

export interface DriveListing {
  path: string;
  folders: { name: string; path: string }[];
  files: { key: string; name: string; path: string; size: number; mime: string; uploaded: number }[];
  /** 还有下一页时的游标 */
  cursor?: string | null;
}

/** 从 R2 云盘选择文件作为附件 */
export default function DrivePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (files: ComposeAttachment[]) => void }) {
  const [path, setPath] = useState('');
  const [data, setData] = useState<DriveListing | null>(null);
  const [picked, setPicked] = useState<Map<string, ComposeAttachment>>(new Map());

  useEffect(() => {
    if (!open) return;
    setData(null);
    api.get<DriveListing>(`/files?path=${encodeURIComponent(path)}`).then(setData).catch(() => setData({ path, folders: [], files: [] }));
  }, [open, path]);

  useEffect(() => {
    if (open) setPicked(new Map());
  }, [open]);

  const crumbs = path.split('/').filter(Boolean);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="从 R2 云盘选择附件"
      width={560}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>
            取消
          </button>
          <button className="btn btn-primary" disabled={!picked.size} onClick={() => (onPick([...picked.values()]), onClose())}>
            添加 {picked.size || ''} 个附件
          </button>
        </>
      }
    >
      <div className="t-footnote mb-3 flex flex-wrap items-center gap-1 text-fg-2">
        <button className="flex items-center gap-1 hover:text-accent" onClick={() => setPath('')}>
          <HardDrive size={13} /> 我的云盘
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight size={12} />
            <button className="hover:text-accent" onClick={() => setPath(`${crumbs.slice(0, i + 1).join('/')}/`)}>
              {c}
            </button>
          </span>
        ))}
      </div>
      <div className="min-h-[260px]">
        {!data ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : !data.folders.length && !data.files.length ? (
          <Empty title="此文件夹为空" hint="可以在「R2 云盘」中上传文件" />
        ) : (
          <ul className="space-y-0.5">
            {data.folders.map((f) => (
              <li key={f.path} className="flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2 hover:bg-hover" onClick={() => setPath(f.path)}>
                <Folder size={16} className="text-accent" fill="currentColor" fillOpacity={0.2} />
                <span className="flex-1 truncate text-[13px]">{f.name}</span>
                <ChevronRight size={14} className="text-fg-3" />
              </li>
            ))}
            {data.files.map((f) => {
              const on = picked.has(f.key);
              return (
                <li
                  key={f.key}
                  className={`flex h-9 cursor-default items-center gap-2.5 rounded-lg px-2 ${on ? 'bg-selected' : 'hover:bg-hover'}`}
                  onClick={() =>
                    setPicked((m) => {
                      const n = new Map(m);
                      if (n.has(f.key)) n.delete(f.key);
                      else n.set(f.key, { key: f.key, filename: f.name, mime: f.mime, size: f.size });
                      return n;
                    })
                  }
                >
                  <input type="checkbox" readOnly checked={on} className="accent-[var(--accent)]" aria-label={`选择 ${f.name}`} />
                  <File size={15} className="text-fg-2" />
                  <span className="flex-1 truncate text-[13px]">{f.name}</span>
                  <span className="t-caption text-fg-3">{formatSize(f.size)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
