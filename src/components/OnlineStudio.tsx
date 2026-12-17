import { useState } from 'react';
import { Cloud, Download, ImagePlus, LockKeyhole, ShieldCheck, WifiOff } from 'lucide-react';

type Operation = 'remove-background' | 'upscale';
const endpoint = (import.meta.env.VITE_COVER_STUDIO_AI_ENDPOINT as string | undefined)?.replace(/\/$/, '');

export function OnlineStudio() {
  const [file, setFile] = useState<File | null>(null);
  const [operation, setOperation] = useState<Operation>('remove-background');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState('');
  const process = async () => {
    if (!file || !consent || !endpoint || busy) return;
    setBusy(true); setError(''); setResult('');
    try {
      const body = new FormData();
      body.append('image', file, file.name || 'image.png');
      body.append('operation', operation);
      const response = await fetch(endpoint + '/v1/process', { method: 'POST', body, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error('Облачная обработка недоступна или бесплатная квота исчерпана.');
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('Неверный формат результата.');
      setResult(URL.createObjectURL(blob));
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка обработки.'); }
    finally { setBusy(false); }
  };
  return <section className="mx-auto w-full min-w-0 max-w-5xl space-y-4 pb-8">
    <header className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 space-y-2">
      <div className="flex items-center gap-2"><Cloud/><h1 className="text-lg font-bold">Онлайн-ИИ</h1></div>
      <p className="text-sm text-[var(--cs-text-muted)]">Дополнительная обработка изображений. Остальные редакторы работают офлайн.</p>
      <p className="flex gap-2 text-xs text-[var(--cs-text-muted)]"><ShieldCheck size={16}/> Без регистрации и пользовательского аккаунта.</p>
    </header>
    <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 space-y-4">
      <label className="block space-y-2 text-sm font-semibold">Задача
        <select className="w-full rounded-xl border border-[var(--cs-border)] bg-[var(--cs-bg)] p-3 font-normal" value={operation} onChange={e=>setOperation(e.target.value as Operation)}>
          <option value="remove-background">Удалить фон — Bria RMBG</option><option value="upscale">Увеличить — Real-ESRGAN</option>
        </select>
      </label>
      <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--cs-border)] p-4 text-center">
        <ImagePlus/><b className="text-sm">{file?.name || 'Выбрать изображение'}</b><small className="text-[var(--cs-text-muted)]">PNG, JPEG, WebP · до 12 МБ</small>
        <input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0]||null;setFile(f&&f.size<=12*1024*1024?f:null);setConsent(false);setResult('');setError(f&&f.size>12*1024*1024?'Файл больше 12 МБ.':'');}}/>
      </label>
      <label className="flex items-start gap-3 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Разрешаю отправить только выбранное изображение и выбранную операцию на сервер.</span></label>
      <button disabled={!endpoint||!file||!consent||busy} onClick={process} className="w-full rounded-xl bg-[var(--cs-accent)] p-3 font-semibold text-[var(--cs-accent-fg)] disabled:opacity-40">{busy?'Обработка…':'Обработать'}</button>
      {!endpoint && <p className="flex gap-2 rounded-xl bg-[var(--cs-surface-hover)] p-3 text-xs text-[var(--cs-text-muted)]"><WifiOff size={16}/> Облачный шлюз пока не развёрнут. Ничего не отправляется; локальные функции доступны.</p>}
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </div>
    <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 space-y-2"><h2 className="flex items-center gap-2 font-semibold"><LockKeyhole size={16}/> Приватность</h2>
      <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--cs-text-muted)]">
        <li>Не запрашиваются имя, email, телефон, адрес, геолокация или аккаунт.</li><li>Не отправляются проекты, история действий и настройки.</li><li>Отправка — только после отдельного согласия.</li><li>Нет платного резервного тарифа; после бесплатной квоты обработка блокируется.</li>
      </ul>
    </div>
    {result && <div className="rounded-2xl border border-[var(--cs-border)] bg-[var(--cs-surface)] p-4 space-y-3"><h2 className="font-semibold">Результат</h2><img src={result} className="mx-auto max-h-80 max-w-full object-contain" alt="Результат обработки"/><a className="flex items-center justify-center gap-2 rounded-xl border p-3 text-sm font-semibold" href={result} download="cover-studio-ai-result.png"><Download size={16}/>Сохранить PNG</a></div>}
  </section>;
}
