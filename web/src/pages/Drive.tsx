import { ChevronRight, Download, Eye, File, FileCode, FileImage, FileText, Folder, FolderPlus, HardDrive, Pencil, Send, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { DriveListing } from '../components/DrivePicker';
import FilePreview, { type PreviewFile } from '../components/FilePreview';
import { Empty, Spinner, useToast } from '../components/ui';
import { api, downloadFile } from '../lib/api';
import { fileKind, formatSize, formatTime } from '../lib/format';
import { useApp } from '../lib/store';

function KindIcon({ name, mime }: { name: string; mime: string }) {
  const k = fileKind(name, mime);
  const cls = 'flex-none';
  if (k === 'image') return <FileImage size={18} className={`${cls} text-[#34c759]`} />;
  if (k === 'pdf') return <FileText size={18} className={`${cls} text-[#ff3b30]`} />;
  if (k === 'code' || k === 'html') return <FileCode size={18} className={`${cls} text-[#af52de]`} />;
  if (k === 'markdown' || k === 'text') return <FileText size={18} className={`${cls} text-accent`} />;
  return <File size={18} className={`${cls} text-fg-2`} />;
}

export default function Drive() {
  const { openComposer } = useApp();
  const toast = useToast();
  const [path, setPath] = useState('');
  const [data, setData] = useState<DriveListing | null>(null);
  const [usage, setUsage] = useState<{ size: number; count: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState<PreviewFile | null>(null);
  const [tick, setTick] = useState(0);
  const [more, setMore] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setData(null);
    api
      .get<DriveListing>(`/files?path=${encodeURIComponent(path)}`)
      .then(setData)
      .catch((e) => toast(e.message, 'error'));
  }, [path, tick, toast]);
  useEffect(() => {
    api.get<{ size: number; count: number }>('/files/usage').then(setUsage).catch(() => {});
  }, [tick]);

  const refresh = () => setTick((t) => t + 1);

  async function loadMore() {
    if (!data?.cursor) return;
    setMore(true);
    try {
      const r = await api.get<DriveListing>(`/files?path=${encodeURIComponent(path)}&cursor=${encodeURIComponent(data.cursor)}`);
      setData({ ...r, folders: [...data.folders, ...r.folders], files: [...data.files, ...r.files] });
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setMore(false);
    }
  }

  async function upload(files: FileList | File[] | null) {
    if (!files || !files.length) return;
    const fd = new FormData();
    fd.append('path', path);
    [...files].forEach((f) => fd.append('file', f));
    setBusy(true);
    try {
      await api.post('/files/upload', fd);
      toast(`已上传 ${files.length} 个文件`, 'success');
      refresh();
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function mkdir() {
    const name = prompt('新建文件夹名称');
    if (!name?.trim()) return;
    try {
      await api.post('/files/folder', { path: path + name.trim() });
      refresh();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  const crumbs = path.split('/').filter(Boolean);
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    upload(e.dataTransfer.files);
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      onDragOver={(e) => (e.preventDefault(), setDrag(true))}
      onDragLeave={(e) => e.currentTarget === e.target && setDrag(false)}
      onDrop={onDrop}
    >
      <header className="glass hairline-b flex flex-wrap items-center gap-3 px-4 py-3.5 pl-12 md:px-6">
        <div className="min-w-0 flex-1">
          <h2 className="t-title">R2 云盘</h2>
          <div className="t-caption text-fg-3">{usage ? `${usage.count} 个文件 · 已用 ${formatSize(usage.size)}` : '文件存储于 Cloudflare R2'}</div>
        </div>
        <button className="btn btn-secondary" onClick={mkdir} aria-label="新建文件夹">
          <FolderPlus size={15} /> <span className="hidden sm:inline">新建文件夹</span>
        </button>
        <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? <Spinner size={14} className="!text-white" /> : <Upload size={15} />} 上传
        </button>
        <input ref={fileRef} type="file" multiple hidden onChange={(e) => upload(e.target.files)} />
      </header>

      <div className="t-footnote flex flex-wrap items-center gap-1 px-4 py-2.5 text-fg-2 md:px-6">
        <button className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-hover" onClick={() => setPath('')}>
          <HardDrive size={13} /> 我的云盘
        </button>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            <ChevronRight size={12} className="text-fg-3" />
            <button className="rounded-md px-1.5 py-0.5 hover:bg-hover" onClick={() => setPath(`${crumbs.slice(0, i + 1).join('/')}/`)}>
              {c}
            </button>
          </span>
        ))}
      </div>

      <div className={`scroll relative min-h-0 flex-1 px-4 pb-6 md:px-6 ${drag ? 'bg-accent-soft' : ''}`}>
        {drag && (
          <div className="pointer-events-none absolute inset-4 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-accent text-accent">
            松开即可上传到当前文件夹
          </div>
        )}
        {!data ? (
          <div className="flex justify-center p-10">
            <Spinner />
          </div>
        ) : !data.folders.length && !data.files.length ? (
          <Empty icon={<HardDrive size={40} strokeWidth={1.2} />} title="此文件夹为空" hint="拖拽文件到这里，或点击右上角上传" />
        ) : (
          <div className="card overflow-hidden rounded-2xl">
            <div className="t-caption hairline-b grid grid-cols-[1fr_auto] gap-3 md:grid-cols-[1fr_90px_110px_auto] px-4 py-2 font-semibold text-fg-3">
              <span>名称</span>
              <span className="hidden text-right md:block">大小</span>
              <span className="hidden text-right md:block">修改时间</span>
              <span />
            </div>
            {data.folders.map((f) => (
              <div key={f.path} className="group hairline-b grid cursor-default grid-cols-[1fr_auto] md:grid-cols-[1fr_90px_110px_auto] items-center gap-3 px-4 py-2 hover:bg-hover" onDoubleClick={() => setPath(f.path)} onClick={() => setPath(f.path)}>
                <span className="flex min-w-0 items-center gap-2.5">
                  <Folder size={18} className="flex-none text-accent" fill="currentColor" fillOpacity={0.22} />
                  <span className="truncate text-[13px]">{f.name}</span>
                </span>
                <span className="t-footnote hidden text-right text-fg-3 md:block">—</span>
                <span className="hidden md:block" />
                <span className="flex justify-end opacity-60 group-hover:opacity-100 md:opacity-0">
                  <button
                    className="icon-btn"
                    aria-label="删除文件夹"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!confirm(`删除文件夹「${f.name}」及其中所有文件？此操作不可恢复`)) return;
                      await api.del(`/files?path=${encodeURIComponent(f.path)}`).catch((err) => toast(err.message, 'error'));
                      refresh();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            ))}
            {data.files.map((f) => {
              const dl = `/files/download?path=${encodeURIComponent(f.path)}`;
              const open = () => setPreview({ name: f.name, mime: f.mime, size: f.size, path: `${dl}&inline=1` });
              return (
                <div key={f.key} className="group hairline-b grid cursor-default grid-cols-[1fr_auto] md:grid-cols-[1fr_90px_110px_auto] items-center gap-3 px-4 py-2 last:border-b-0 hover:bg-hover" onDoubleClick={open}>
                  <button className="flex min-w-0 items-center gap-2.5 text-left" onClick={open}>
                    <KindIcon name={f.name} mime={f.mime} />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px]">{f.name}</span>
                      <span className="t-caption block text-fg-3 md:hidden">
                        {formatSize(f.size)} · {formatTime(f.uploaded)}
                      </span>
                    </span>
                  </button>
                  <span className="t-footnote hidden text-right text-fg-2 md:block">{formatSize(f.size)}</span>
                  <span className="t-footnote hidden text-right text-fg-2 md:block">{formatTime(f.uploaded)}</span>
                  <span className="flex justify-end opacity-60 group-hover:opacity-100">
                    <button className="icon-btn hidden md:inline-flex" title="预览" aria-label="预览" onClick={open}>
                      <Eye size={14} />
                    </button>
                    <button className="icon-btn" title="作为附件发送" aria-label="作为附件发送" onClick={() => openComposer({ attachments: [{ key: f.key, filename: f.name, mime: f.mime, size: f.size }] })}>
                      <Send size={14} />
                    </button>
                    <button className="icon-btn" title="下载" aria-label="下载" onClick={() => downloadFile(dl, f.name).catch((e) => toast(e.message, 'error'))}>
                      <Download size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="重命名"
                      aria-label="重命名"
                      onClick={async () => {
                        const name = prompt('新文件名', f.name);
                        if (!name || name === f.name) return;
                        await api.post('/files/rename', { path: f.path, name }).catch((e) => toast(e.message, 'error'));
                        refresh();
                      }}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      className="icon-btn"
                      title="删除"
                      aria-label="删除"
                      onClick={async () => {
                        if (!confirm(`删除「${f.name}」？此操作不可恢复`)) return;
                        await api.del(`/files?path=${encodeURIComponent(f.path)}`).catch((e) => toast(e.message, 'error'));
                        refresh();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                </div>
              );
            })}
            {data.cursor && (
              <div className="p-3 text-center">
                <button className="btn btn-secondary" onClick={loadMore} disabled={more}>
                  {more ? <Spinner size={14} /> : '加载更多'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
