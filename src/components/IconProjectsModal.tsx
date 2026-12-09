import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { IconProjectRecord } from '../types/iconStudio';
import {
  BTN_GHOST_ICON,
  BTN_PRIMARY,
  BTN_SECONDARY,
  CHECKERBOARD_STYLE,
  INPUT_CLASS,
  MODAL_PANEL,
  useEscapeKey,
} from '../utils/uiConstants';

interface IconProjectsModalProps {
  open: boolean;
  projects: IconProjectRecord[];
  currentProjectId: string;
  currentProjectName: string;
  isLoading: boolean;
  storageAvailable: boolean;
  onClose: () => void;
  onCreateNew: (name: string) => void;
  onSaveCurrent: () => void;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (projectId: string, nextName: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportJson: (projectId?: string) => void;
  onImportJson: (file: File) => void;
}

function formatProjectDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return 'Недавно';
  try {
    return new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function IconProjectsModal({
  open,
  projects,
  currentProjectId,
  currentProjectName,
  isLoading,
  storageAvailable,
  onClose,
  onCreateNew,
  onSaveCurrent,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onExportJson,
  onImportJson,
}: IconProjectsModalProps) {
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEscapeKey(open, onClose);

  useEffect(() => {
    if (!open) {
      setRenamingId(null);
      setConfirmDeleteId(null);
      setNewName('');
    }
  }, [open]);

  if (!open) return null;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newName.trim() || `Иконка ${projects.length + 1}`;
    onCreateNew(title);
    setNewName('');
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-[var(--cs-overlay)] backdrop-blur-xs p-0 sm:p-4 pt-[env(safe-area-inset-top)] sm:pt-4 pl-[env(safe-area-inset-left)] sm:pl-4 pr-[env(safe-area-inset-right)] sm:pr-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="icon-projects-modal-title"
        onClick={(e) => e.stopPropagation()}
        className={`${MODAL_PANEL} sm:max-w-2xl max-h-[min(90dvh,calc(100dvh-env(safe-area-inset-top)-16px))] flex flex-col !rounded-b-none sm:!rounded-2xl pb-[env(safe-area-inset-bottom)] sm:pb-0`}
      >
        <input
          ref={importInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportJson(f);
            e.target.value = '';
          }}
        />

        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--cs-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2
              id="icon-projects-modal-title"
              className="text-sm sm:text-base font-semibold text-[var(--cs-text)] truncate"
            >
              Проекты иконок
            </h2>
            <p className="text-[11px] text-[var(--cs-text-muted)] truncate">
              Текущий: {currentProjectName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть менеджер проектов"
            className={`!min-h-[40px] !min-w-[40px] !rounded-xl ${BTN_GHOST_ICON}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Actions */}
        <div className="p-4 border-b border-[var(--cs-border-subtle)] space-y-3 shrink-0 bg-[var(--cs-surface-elevated)]">
          {!storageAvailable && (
            <div className="p-2.5 rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              Локальная база IndexedDB недоступна в этом режиме — проекты хранятся в памяти сессии. Используйте экспорт JSON для сохранения копии.
            </div>
          )}

          <form onSubmit={handleCreateSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={`Название нового проекта (например, Иконка ${projects.length + 1})`}
              aria-label="Название нового проекта"
              className={`flex-1 !min-h-[42px] bg-[var(--cs-surface)] ${INPUT_CLASS}`}
            />
            <button
              type="submit"
              className={`!min-h-[42px] shrink-0 ${BTN_PRIMARY}`}
            >
              <Plus className="w-4 h-4" />
              <span>Новый проект</span>
            </button>
          </form>

          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onSaveCurrent}
              className={`min-w-0 !px-1.5 sm:!px-3 text-[11px] sm:text-xs ${BTN_SECONDARY}`}
            >
              <Save className="w-3.5 h-3.5 text-[var(--cs-accent-text)] shrink-0" />
              <span className="truncate">Сохранить</span>
            </button>
            <button
              type="button"
              onClick={() => onExportJson()}
              className={`min-w-0 !px-1.5 sm:!px-3 text-[11px] sm:text-xs ${BTN_SECONDARY}`}
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Экспорт JSON</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className={`min-w-0 !px-1.5 sm:!px-3 text-[11px] sm:text-xs ${BTN_SECONDARY}`}
            >
              <FileUp className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Импорт JSON</span>
            </button>
          </div>
        </div>

        {/* Project List */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-2.5">
          {isLoading ? (
            <p className="py-10 text-center text-xs text-[var(--cs-text-muted)]">
              Загружаю локальные проекты…
            </p>
          ) : projects.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <FolderOpen className="w-8 h-8 mx-auto text-[var(--cs-text-muted)]" />
              <p className="text-xs font-medium text-[var(--cs-text)]">
                Сохранённых проектов пока нет
              </p>
              <p className="text-[11px] text-[var(--cs-text-muted)]">
                Нажмите «Сохранить» или внесите изменения в иконку — проект появится в списке автоматически.
              </p>
            </div>
          ) : (
            projects.map((proj) => {
              const isCurrent = proj.id === currentProjectId;
              const isRenaming = renamingId === proj.id;
              const isConfirmDelete = confirmDeleteId === proj.id;

              return (
                <div
                  key={proj.id}
                  data-testid={`icon-project-card-${proj.id}`}
                  className={`rounded-xl border p-3 transition-colors space-y-2.5 ${
                    isCurrent
                      ? 'border-[var(--cs-accent)] bg-[var(--cs-accent-soft)]'
                      : 'border-[var(--cs-border)] bg-[var(--cs-surface-elevated)]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-14 h-14 rounded-xl border border-[var(--cs-border)] shrink-0 overflow-hidden flex items-center justify-center"
                      style={CHECKERBOARD_STYLE}
                    >
                      {proj.thumbnailDataUrl ? (
                        <img
                          src={proj.thumbnailDataUrl}
                          alt={proj.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FolderOpen className="w-5 h-5 text-[var(--cs-text-muted)]" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            aria-label={`Новое имя для «${proj.name}»`}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && renameValue.trim()) {
                                onRenameProject(proj.id, renameValue.trim());
                                setRenamingId(null);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                            className={`flex-1 min-w-0 !min-h-[34px] !rounded-lg font-semibold ${INPUT_CLASS}`}
                          />
                          <button
                            type="button"
                            aria-label="Подтвердить переименование"
                            onClick={() => {
                              if (renameValue.trim()) {
                                onRenameProject(proj.id, renameValue.trim());
                              }
                              setRenamingId(null);
                            }}
                            className="min-h-[34px] min-w-[34px] rounded-lg bg-[var(--cs-accent)] hover:bg-[var(--cs-accent-hover)] text-white flex items-center justify-center shrink-0"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs sm:text-sm font-semibold text-[var(--cs-text)] truncate">
                            {proj.name}
                          </span>
                          {isCurrent && (
                            <span className="text-[11px] font-semibold text-[var(--cs-accent-text)] shrink-0">
                              Открыт
                            </span>
                          )}
                        </div>
                      )}

                      <div className="text-[11px] text-[var(--cs-text-muted)] tabular-nums flex flex-wrap items-center gap-1.5">
                        <span>{proj.layerCount} сл.</span>
                        <span aria-hidden="true">·</span>
                        <span>{proj.document.base.size}×{proj.document.base.size} px</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatProjectDate(proj.updatedAt)}</span>
                      </div>
                    </div>
                  </div>

                  {isConfirmDelete ? (
                    <div className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/25 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-rose-800 dark:text-rose-200">
                        Удалить проект «{proj.name}» навсегда?
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className={`!min-h-[34px] !px-2.5 !rounded-lg text-[11px] ${BTN_SECONDARY}`}
                        >
                          Отмена
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteProject(proj.id);
                          }}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold"
                        >
                          Удалить
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => {
                            onOpenProject(proj.id);
                            onClose();
                          }}
                          className={`!min-h-[36px] !px-3 !rounded-lg text-[11px] ${BTN_PRIMARY}`}
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>Открыть</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(proj.id);
                          setRenameValue(proj.name);
                        }}
                        aria-label={`Переименовать «${proj.name}»`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Имя</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(proj.id)}
                        aria-label={`Дублировать «${proj.name}»`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Копия</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportJson(proj.id)}
                        aria-label={`Экспортировать «${proj.name}» в JSON`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface)] hover:bg-[var(--cs-surface-hover)] text-[11px] font-medium text-[var(--cs-text)] inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>JSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(proj.id)}
                        aria-label={`Удалить «${proj.name}»`}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[var(--cs-border)] bg-[var(--cs-surface)] hover:bg-[var(--cs-danger-soft)] text-[11px] font-medium text-[var(--cs-danger)] inline-flex items-center gap-1 ml-auto whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Удалить</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
