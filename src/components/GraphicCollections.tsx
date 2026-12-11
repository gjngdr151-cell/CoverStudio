import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, FolderPlus, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { openStudioDb, GRAPHIC_COLLECTIONS_STORE_NAME } from '../utils/storage';
import { createZipBlob, sanitizeFilename, triggerBlobDownload } from '../utils/zip';

type CollectionAsset = {
  id: string;
  name: string;
  mime: string;
  blob: Blob;
  addedAt: number;
};
type GraphicCollection = {
  id: string;
  name: string;
  description: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  assets: CollectionAsset[];
};
const COLORS = ['#64748b', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#059669'];

function makeId(): string {
  return `gc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
function readAll(): Promise<GraphicCollection[]> {
  return openStudioDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(GRAPHIC_COLLECTIONS_STORE_NAME, 'readonly');
    const req = tx.objectStore(GRAPHIC_COLLECTIONS_STORE_NAME).getAll();
    req.onsuccess = () => resolve((Array.isArray(req.result) ? req.result : []) as GraphicCollection[]);
    req.onerror = () => reject(req.error || new Error('Не удалось прочитать наборы'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => { db.close(); reject(tx.error); };
  }));
}
function writeCollection(value: GraphicCollection): Promise<void> {
  return openStudioDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(GRAPHIC_COLLECTIONS_STORE_NAME, 'readwrite');
    tx.objectStore(GRAPHIC_COLLECTIONS_STORE_NAME).put(value);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Не удалось сохранить набор')); };
    tx.onabort = () => { db.close(); reject(tx.error || new Error('Сохранение отменено')); };
  }));
}
function removeCollection(id: string): Promise<void> {
  return openStudioDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(GRAPHIC_COLLECTIONS_STORE_NAME, 'readwrite');
    tx.objectStore(GRAPHIC_COLLECTIONS_STORE_NAME).delete(id);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error || new Error('Не удалось удалить набор')); };
  }));
}
function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} КБ` : `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}

export function GraphicCollections() {
  const [collections, setCollections] = useState<GraphicCollection[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(COLORS[1]);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const selected = useMemo(() => collections.find((item) => item.id === selectedId) ?? null, [collections, selectedId]);

  const refresh = useCallback(async (preferredId?: string | null) => {
    setLoading(true);
    try {
      const next = (await readAll()).sort((a, b) => b.updatedAt - a.updatedAt);
      setCollections(next);
      setSelectedId((current) => preferredId ?? (next.some((item) => item.id === current) ? current : null));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка локального хранилища');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const startCreate = () => {
    setName('Новый набор');
    setDescription('');
    setColor(COLORS[1]);
    setEditing(true);
  };
  const saveDetails = async () => {
    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) { setError('Укажи название набора.'); return; }
    const now = Date.now();
    const current = selected && editing ? selected : null;
    const record: GraphicCollection = current
      ? { ...current, name: cleanName, description: description.trim().slice(0, 240), color, updatedAt: now }
      : { id: makeId(), name: cleanName, description: description.trim().slice(0, 240), color, createdAt: now, updatedAt: now, assets: [] };
    try {
      await writeCollection(record);
      setEditing(false);
      await refresh(record.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось сохранить набор'); }
  };
  const editSelected = () => {
    if (!selected) return;
    setName(selected.name); setDescription(selected.description); setColor(selected.color); setEditing(true);
  };
  const addFiles = async (files: FileList | null) => {
    if (!selected || !files?.length) return;
    const accepted = Array.from(files).filter((file) => file.type.startsWith('image/') && file.size <= 25 * 1024 * 1024);
    if (!accepted.length) { setError('Выбери изображения размером не более 25 МБ каждое.'); return; }
    const assets = accepted.map((file) => ({ id: makeId(), name: file.name, mime: file.type || 'application/octet-stream', blob: file.slice(0, file.size, file.type), addedAt: Date.now() }));
    try {
      const next = { ...selected, assets: [...selected.assets, ...assets], updatedAt: Date.now() };
      await writeCollection(next); await refresh(next.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось добавить файлы'); }
    if (inputRef.current) inputRef.current.value = '';
  };
  const deleteAsset = async (assetId: string) => {
    if (!selected) return;
    const next = { ...selected, assets: selected.assets.filter((asset) => asset.id !== assetId), updatedAt: Date.now() };
    try { await writeCollection(next); await refresh(next.id); }
    catch (err) { setError(err instanceof Error ? err.message : 'Не удалось удалить материал'); }
  };
  const deleteSelected = async () => {
    if (!selected || !window.confirm(`Удалить набор «${selected.name}»? Это действие нельзя отменить.`)) return;
    try { await removeCollection(selected.id); await refresh(null); }
    catch (err) { setError(err instanceof Error ? err.message : 'Не удалось удалить набор'); }
  };
  const exportSelected = async () => {
    if (!selected) return;
    try {
      const files = selected.assets.map((asset) => ({ name: `${sanitizeFilename(asset.name, 'material')}`, data: new Uint8Array([]), blob: asset.blob }));
      const entries = await Promise.all(files.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.blob.arrayBuffer()) })));
      const manifest = new TextEncoder().encode(JSON.stringify({ format: 'cover-studio-graphic-collection', version: 1, name: selected.name, description: selected.description, color: selected.color, assets: selected.assets.map(({ id, name, mime, addedAt }) => ({ id, name, mime, addedAt })) }, null, 2));
      entries.push({ name: 'collection.json', data: manifest });
      await triggerBlobDownload(createZipBlob(entries), `${sanitizeFilename(selected.name, 'graphic-collection')}.zip`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Не удалось создать ZIP-архив'); }
  };

  return (
    <section className="mx-auto w-full max-w-6xl min-w-0 space-y-4 px-3 pb-8 sm:px-5" aria-label="Графические наборы">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[var(--cs-text)]">Графические наборы</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--cs-text-muted)]">Собирай изображения и графические материалы в отдельные локальные коллекции.</p>
        </div>
        {!editing && <button type="button" onClick={startCreate} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--cs-accent)] px-3 text-sm font-semibold text-white"><FolderPlus size={17}/>Создать набор</button>}
      </div>
      {error && <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-[var(--cs-text)]">{error}<button type="button" onClick={() => setError('')} aria-label="Закрыть сообщение"><X size={16}/></button></div>}
      {editing ? (
        <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 sm:p-5 space-y-3">
          <h2 className="font-semibold text-[var(--cs-text)]">{selected ? 'Настройки набора' : 'Новый набор'}</h2>
          <label className="block space-y-1 text-sm"><span className="text-[var(--cs-text-muted)]">Название</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} className="min-h-11 w-full rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] px-3 text-[var(--cs-text)]" placeholder="Например, Личный стиль"/></label>
          <label className="block space-y-1 text-sm"><span className="text-[var(--cs-text-muted)]">Описание</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={240} rows={3} className="w-full rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)] p-3 text-[var(--cs-text)]" placeholder="Краткое описание коллекции"/></label>
          <div className="space-y-2"><span className="text-sm text-[var(--cs-text-muted)]">Цвет набора</span><div className="flex flex-wrap gap-2">{COLORS.map((value) => <button key={value} type="button" onClick={() => setColor(value)} aria-label={`Цвет ${value}`} aria-pressed={color === value} className={`h-8 w-8 rounded-full border-2 ${color === value ? 'border-[var(--cs-text)]' : 'border-transparent'}`} style={{ backgroundColor: value }}/>)}</div></div>
          <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => setEditing(false)} className="min-h-10 rounded-xl border border-[var(--cs-border)] px-4 text-sm text-[var(--cs-text)]">Отмена</button><button type="button" onClick={() => void saveDetails()} className="min-h-10 rounded-xl bg-[var(--cs-accent)] px-4 text-sm font-semibold text-white">Сохранить</button></div>
        </div>
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.7fr)]">
          <div className="min-w-0 space-y-2">
            {loading ? <div className="rounded-xl border border-[var(--cs-border)] p-4 text-sm text-[var(--cs-text-muted)]">Загрузка наборов…</div> : collections.length === 0 ? <div className="rounded-2xl border border-dashed border-[var(--cs-border)] p-5 text-center"><FolderPlus className="mx-auto mb-2 text-[var(--cs-text-muted)]" size={28}/><p className="text-sm font-semibold text-[var(--cs-text)]">Пока нет наборов</p><p className="mt-1 text-xs text-[var(--cs-text-muted)]">Создай первую коллекцию графических материалов.</p></div> : collections.map((item) => <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} className={`flex w-full min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition-colors ${selectedId === item.id ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)]' : 'border-[var(--cs-border)] bg-[var(--cs-surface)]'}`}><span className="h-10 w-10 shrink-0 rounded-xl" style={{ backgroundColor: item.color }}/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-[var(--cs-text)]">{item.name}</span><span className="block text-xs text-[var(--cs-text-muted)]">{item.assets.length} материалов</span></span></button>)}
          </div>
          <div className="min-w-0 rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 sm:p-5">
            {!selected ? <div className="flex min-h-48 flex-col items-center justify-center text-center"><Archive size={30} className="mb-2 text-[var(--cs-text-muted)]"/><p className="text-sm text-[var(--cs-text-muted)]">Выбери набор или создай новый.</p></div> : <>
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex min-w-0 items-start gap-3"><span className="mt-1 h-9 w-2 shrink-0 rounded-full" style={{ backgroundColor: selected.color }}/><div className="min-w-0"><h2 className="break-words text-lg font-bold text-[var(--cs-text)]">{selected.name}</h2><p className="mt-1 whitespace-pre-wrap break-words text-sm text-[var(--cs-text-muted)]">{selected.description || 'Описание не добавлено'}</p><p className="mt-2 text-xs text-[var(--cs-text-muted)]">{selected.assets.length} материалов</p></div></div><div className="flex shrink-0 gap-1"><button type="button" onClick={editSelected} aria-label="Изменить набор" title="Изменить" className="rounded-lg p-2 text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)]"><Pencil size={17}/></button><button type="button" onClick={() => void deleteSelected()} aria-label="Удалить набор" title="Удалить" className="rounded-lg p-2 text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)]"><Trash2 size={17}/></button></div></div>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => inputRef.current?.click()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--cs-border)] px-3 text-sm font-semibold text-[var(--cs-text)]"><ImagePlus size={17}/>Добавить изображения</button><button type="button" disabled={!selected.assets.length} onClick={() => void exportSelected()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--cs-accent)] px-3 text-sm font-semibold text-white disabled:opacity-40"><Archive size={17}/>Экспорт ZIP</button><input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => void addFiles(event.target.files)}/></div>
              {selected.assets.length === 0 ? <div className="mt-5 rounded-xl border border-dashed border-[var(--cs-border)] p-6 text-center"><Plus className="mx-auto mb-2 text-[var(--cs-text-muted)]" size={24}/><p className="text-sm text-[var(--cs-text-muted)]">В этом наборе пока нет материалов.</p></div> : <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{selected.assets.map((asset) => <div key={asset.id} className="min-w-0 overflow-hidden rounded-xl border border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]"><div className="flex aspect-square items-center justify-center overflow-hidden bg-[var(--cs-surface-hover)] p-2"><AssetPreview asset={asset}/></div><div className="flex min-w-0 items-center gap-1 p-2"><span className="min-w-0 flex-1 truncate text-xs text-[var(--cs-text)]" title={asset.name}>{asset.name}</span><button type="button" onClick={() => void deleteAsset(asset.id)} aria-label={`Удалить ${asset.name}`} className="shrink-0 rounded-md p-1 text-[var(--cs-text-muted)] hover:bg-[var(--cs-surface-hover)]"><Trash2 size={14}/></button></div><p className="px-2 pb-2 text-[10px] text-[var(--cs-text-muted)]">{formatSize(asset.blob.size)}</p></div>)}</div>}
            </>}
          </div>
        </div>
      )}
      <p className="text-xs leading-relaxed text-[var(--cs-text-muted)]">Наборы сохраняются локально на устройстве. Добавленные изображения копируются в хранилище приложения; подключение к интернету не требуется.</p>
    </section>
  );
}

function AssetPreview({ asset }: { asset: CollectionAsset }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const next = URL.createObjectURL(asset.blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [asset.blob]);
  return url ? <img src={url} alt={asset.name} className="max-h-full max-w-full object-contain"/> : <span className="text-xs text-[var(--cs-text-muted)]">Загрузка…</span>;
}
