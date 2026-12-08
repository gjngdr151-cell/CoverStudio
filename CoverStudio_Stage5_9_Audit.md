# Cover Studio — Этап 5.9: Полный read-only аудит проекта перед очисткой

- **Проект:** Cover Studio (`CoverStudio-main`)
- **Дата составления:** 2026-12-08
- **Целевое устройство:** Honor X8b (Android 14, MagicOS 8, 8 GB RAM)
- **Режим работы:** полностью оффлайн (без разрешения `INTERNET`, без внешних API, шрифтов и изображений)
- **Язык интерфейса:** русский
- **Адаптивность:** 320, 360, 390, 412 px, светлая и тёмная темы
- **Режим аудита:** строго **read-only** (исходный код, зависимости, `bun.lock`, конфигурации, тесты, workflow и Android-файлы **не изменялись**; создан только данный файл отчёта)

---

## Содержание

1. [Краткий обзор состояния проекта](#1-краткий-обзор-состояния-проекта)
2. [Фактически обнаруженные проблемы](#2-фактически-обнаруженные-проблемы)
3. [Аудит зависимостей (`package.json` и `bun.lock`)](#3-аудит-зависимостей-packagejson-и-bunlock)
4. [Аудит файлов и компонентов](#4-аудит-файлов-и-компонентов)
5. [Дублирующиеся реализации](#5-дублирующиеся-реализации)
6. [Отдельный анализ трёх режимов](#6-отдельный-анализ-трёх-режимов)
7. [Архитектура, производительность и память](#7-архитектура-производительность-и-память)
8. [Android-обёртка, CI/CD и оффлайн-режим](#8-android-обёртка-cicd-и-оффлайн-режим)
9. [Приоритизированные рекомендации](#9-приоритизированные-рекомендации)
10. [Детализация рекомендаций: файлы, ожидаемый эффект и риски](#10-детализация-рекомендаций-файлы-ожидаемый-эффект-и-риски)
11. [Отдельная согласованная задача в очереди (не реализована)](#11-отдельная-согласованная-задача-в-очереди-не-реализована)
12. [Ограничения аудита и неподтверждённые аспекты](#12-ограничения-аудита-и-неподтверждённые-аспекты)
13. [Подтверждение режима read-only](#13-подтверждение-режима-read-only)

---

## 1. Краткий обзор состояния проекта

Актуальная версия проекта находится в рабочем и стабильном состоянии. Все задачи Этапов 0–5, а также последующие доработки после Этапа 5, выполнены и ранее прошли проверки:

- **Стек:**
  - React `^19.0.1` + React DOM `^19.0.1`
  - Vite `^8.3.0` + `@vitejs/plugin-react` `^6.1.1`
  - Tailwind CSS `^4.3.3` + `@tailwindcss/vite` `^4.3.3`
  - TypeScript `^7.0.2`
  - `lucide-react` `^0.546.0`
  - `three` `^0.187.0` (строго ленивая загрузка)
  - Android WebView-обёртка (`android/`, `compileSdk 35`, `targetSdk 35`, `minSdk 23`, `applicationId: com.coverstudio.offline`)
- **Базовые проверки до аудита:**
  - `npm test`: `67/67` успешно.
  - `tsc --noEmit` (`npm run lint` / `bun run lint`): `0` ошибок.
  - Production build (`bun run build` / `compile_applet`): проходит без ошибок.
- **Ключевые ранее выполненные улучшения (не требуют повторной реализации):**
  - `H4`: ленивая загрузка `IconEditor`, `DockEditor`, `LiquidArt3DPrototype` (`src/App.tsx`) и `Cutout3DModal` (`src/components/IconEditor.tsx`).
  - `M2`: удалена неиспользуемая директория `public/assets/aistudio/` (~1.05 MB, 8 файлов).
  - `L1`: ESM-совместимый `vite.config.ts` (`import.meta.dirname ?? path.dirname(fileURLToPath(import.meta.url))`).
  - `M7`: `.github/workflows/build-apk.yml` переведён на `bun.lock` (`oven-sh/setup-bun@v2`, `1.4.5`, `bun install --frozen-lockfile`), сборку `:app:assembleRelease`, проверку подписи `apksigner` и загрузку артефакта `app-release.apk`.
  - Двусторонняя автоматическая синхронизация парных визуальных параметров **Dock Bar ↔ иконка** (чистые однопроходные функции в `src/utils/dockRenderer.ts`, удалены ручные кнопка и чекбокс «Согласовать иконку» в `DockBarPanel.tsx`).
  - Вертикальная прокрутка непосредственно по рабочим поверхностям `IconEditor` и `DockEditor` с сохранением `sliderScrollGuard` и перетаскивания элементов (в `DockEditor.tsx` исправлен конфликт с безусловным `overflow-y-auto overscroll-contain` при закрытой мобильной шторке).
  - Оптимизация скорости переключения режимов: мемоизированные загрузчики `loadIconEditor` / `loadDockEditor`, `preloadStudioMode` (`onPointerEnter/Down/Focus/TouchStart` + последовательный `requestIdleCallback` `1400 ms` → `900 ms`, без параллельной загрузки и без предзагрузки 3D), `EditorModeSkeleton` в тон теме и удержание посещённых режимов в DOM (`visitedModes` под классом `hidden`).
- **Ключевые размеры сборки и метрики переключения:**
  - `index.js`: `720.90 kB` (gzip `201.81 kB`).
  - `liquidArt3dEngine` (ленивый 3D-чанк): `645.29 kB`.
  - `Cutout3DModal` (ленивый 3D-чанк): `56.08 kB`.
  - Первое «холодное» открытие «Иконок» (`iconFirstColdMs`): улучшено с `1432 ms` до `442–445 ms`.
  - Первое «холодное» открытие «Док-бара» (`dockFirstColdMs`): улучшено с `836 ms` до `598 ms` (`401 ms` с предзагрузкой).
  - Повторное переключение между посещёнными режимами (2×`requestAnimationFrame`): `45.4 / 48.5 / 54.9 ms`.

---

## 2. Фактически обнаруженные проблемы

### 2.1. Критические проблемы
Критических ошибок, нарушающих работоспособность приложения, оффлайн-режим или сборку релизного APK через GitHub Actions, **не обнаружено**.

### 2.2. Устаревший legacy-бандл в Android assets
- **`android/app/src/main/assets/index.html` (`585 KB`)** — в репозитории лежит старая монолитная (single-file) минифицированная сборка, содержащая вызов `navigator.serviceWorker.register("/sw.js")` от более ранней версии приложения.
- В CI (`.github/workflows/build-apk.yml`, строки `51–57`) директория `android/app/src/main/assets` полностью очищается (`find "$ASSETS" -mindepth 1 -maxdepth 1 -exec rm -rf {} +`) и заполняется свежим содержимым `dist/`.
- Таким образом, **на сборку в GitHub Actions этот файл не влияет**, но создаёт риск при локальной сборке Android через Gradle без предварительного копирования `dist/`, а также хранит `585 KB` устаревшего кода в репозитории.

### 2.3. Неиспользуемые локальные сущности, импорты и функции (`14` совпадений TS6133 / TS6196)
Проверка `tsc --noEmit --noUnusedLocals --noUnusedParameters` выявила ровно **14** неиспользуемых элементов:

| № | Файл и строка | Идентификатор | Тип проблемы |
|---|---|---|---|
| 1 | `src/App.tsx:126` | `LIVE_GRADIENT_DEFAULTS` | Неиспользуемый импорт |
| 2 | `src/App.tsx:327` | `iconExportSize` | Неиспользуемое значение state (передаётся только сеттер `setIconExportSize` в `IconEditor`, само значение не читается) |
| 3 | `src/components/DockEditor.tsx:16` | `DockBgPresetId` | Неиспользуемый type-импорт |
| 4 | `src/components/IconEditor.tsx:15` | `Sparkles` | Неиспользуемый импорт иконки |
| 5 | `src/components/IconEditor.tsx:66` | `syncActiveLayerToBaseSettings` | Неиспользуемый импорт |
| 6 | `src/utils/dockRenderer.ts:14` | `IconPlateMode` | Неиспользуемый type-импорт |
| 7 | `src/utils/dockRenderer.ts:24` | `ICON_PLATE_PRESETS` | Неиспользуемый импорт |
| 8 | `src/utils/liquidArt3dShapes.ts:499` | `makeRoundBrilliantDiamond` | Неиспользуемая функция (3D-генератор) |
| 9 | `src/utils/liquidArt3dShapes.ts:859` | `makeQuartzClusterGeo` | Неиспользуемая функция (3D-генератор) |
| 10 | `src/utils/liquidArt3dShapes.ts:910` | `makeChamferedHexPrismGeo` | Неиспользуемая функция (3D-генератор) |
| 11 | `src/utils/liquidArt3dShapes.ts:975` | `makeStellatedGeo` | Неиспользуемая функция (3D-генератор) |
| 12 | `src/utils/liquidArt3dShapes.ts:1270` | `makePetalGeo` | Неиспользуемая функция (3D-генератор) |
| 13 | `src/utils/liquidArt3dShapes.ts:1370` | `makeTwistedTorusGeo` | Неиспользуемая функция (3D-генератор) |
| 14 | `src/utils/liquidArt3dShapes.ts:1511` | `makeCrystalRayGeo` | Неиспользуемая функция (3D-генератор) |

### 2.4. Неиспользуемые legacy-заглушки (экспорты с `0` вызовов)
После перехода с PNG-ассетов на процедурную отрисовку в кодовой базе остались 3 экспортируемые функции без единого внешнего вызова в `src/` и тестах:

- `src/utils/dockRenderer.ts:1360` — `getCachedDockPanelImage` (legacy PNG-заглушка, всегда возвращает `null`).
- `src/utils/dockRenderer.ts:1364` — `ensureDockPanelImage` (legacy PNG-заглушка, всегда возвращает `Promise.resolve(null)`).
- `src/utils/iconRenderer.ts:1058` — `getCachedIconPlateImage` (`0` вызовов вне объявления).

> **Важное уточнение (не ложные срабатывания):**
> - `renderDockOrIconCanvas` (`src/utils/dockRenderer.ts:2083`) и `drawClassicGradient` (`src/utils/color.ts:581`) **используются внутри своих файлов** — неиспользуемым является только ключевое слово `export`.
> - Экспорты с пометкой `TEST-ONLY-EXPORT` используются юнит-тестами и удалению **не подлежат**.

### 2.5. Неиспользуемые ассеты и временные артефакты
- `public/cover-studio-wave.svg` (`958 B`) — `0` ссылок в `src/` и `index.html` (логотип-волна рисуется программно через `src/utils/coverWaveLogo.ts`). При сборке копируется в `dist/`.
- `.playwright-cli/` (`~41 KB`) — временные консольные логи и снапшоты браузерных проверок в корне рабочего пространства (в `dist/` не попадают).

### 2.6. Классификация зависимостей в `package.json`
- `@types/three` (`^0.187.0`) находится в `dependencies` вместо `devDependencies`.
- Build-time инструменты `vite` (`^8.3.0`), `@vitejs/plugin-react` (`^6.1.1`) и `@tailwindcss/vite` (`^4.3.3`) также размещены в `dependencies` вместо `devDependencies`.
- На размер production-бандла это **не влияет**, но перенос требует обязательного обновления `bun.lock` и проверки совместимости с CI (`bun install --frozen-lockfile`) и средой AI Studio.

### 2.7. Мелкое дублирование утилит
- Две реализации `cloneReferenceGradient` (`src/utils/presets.ts:489` и `src/utils/dockRenderer.ts:552`).
- Повторяющиеся функции ограничения числовых значений (`clamp`, `clampNum`, `clampInt`, `bound`) в нескольких модулях (подробнее в разделе 5).

---

## 3. Аудит зависимостей (`package.json` и `bun.lock`)

**Общий вывод:** полностью неиспользуемых npm/bun-пакетов — **0**. Дублирующихся или устаревших библиотек с пересекающейся функциональностью не выявлено.

| Пакет | Версия | Текущая секция | Фактический статус | Где используется | Рекомендация |
|---|---|---|---|---|---|
| `react` | `^19.0.1` | `dependencies` | Используется | Runtime, весь `src/` | Не трогать |
| `react-dom` | `^19.0.1` | `dependencies` | Используется | Runtime, `src/main.tsx` | Не трогать |
| `lucide-react` | `^0.546.0` | `dependencies` | Используется | UI-иконки во всех компонентах | Не трогать |
| `three` | `^0.187.0` | `dependencies` | Используется | Ленивые 3D-движки (`liquidArt3dEngine`, `cutout3dEngine`) | Не трогать |
| `@types/three` | `^0.187.0` | `dependencies` | Используется (только TS-типы), **не в той секции** | Типизация `three` на этапе компиляции | Желательно перенести в `devDependencies` (с обновлением `bun.lock`) |
| `vite` | `^8.3.0` | `dependencies` | Используется (build/dev), **не в той секции** | Сборка и dev-сервер (`vite.config.ts`) | Не трогать без отдельной проверки AI Studio и CI |
| `@vitejs/plugin-react` | `^6.1.1` | `dependencies` | Используется (build/dev), **не в той секции** | `vite.config.ts` | Не трогать без отдельной проверки AI Studio и CI |
| `@tailwindcss/vite` | `^4.3.3` | `dependencies` | Используется (build/dev), **не в той секции** | `vite.config.ts` | Не трогать без отдельной проверки AI Studio и CI |
| `tailwindcss` | `^4.3.3` | `devDependencies` | Используется | `@import "tailwindcss";` в `src/index.css` | Не трогать |
| `typescript` | `^7.0.2` | `devDependencies` | Используется | `npm run lint` / `bun run lint` (`tsc --noEmit`) | Не трогать |
| `tsx` | `^4.21.0` | `devDependencies` | Используется | `npm test` (`tsx --test ...`) | Не трогать |
| `@types/node` | `^22.14.0` | `devDependencies` | Используется | Типы Node.js (`vite.config.ts`, скрипты) | Не трогать |
| `@types/react` | `^19.3.0` | `devDependencies` | Используется | Типы React | Не трогать |
| `@types/react-dom` | `^19.3.0` | `devDependencies` | Используется | Типы React DOM | Не трогать |

---

## 4. Аудит файлов и компонентов

### 4.1. React-компоненты (`src/components/*.tsx`)
Все **18 компонентов** в `src/components/` **фактически используются**. Осиротевших (неимпортируемых) компонентов — **0**.

| Компонент | Статус | Примечание |
|---|---|---|
| `CoverCard.tsx` | Используется | Карточка обложки в режиме «Обложки» |
| `CoverSidebar.tsx` | Используется | Боковая панель режима «Обложки» |
| `Cutout3DModal.tsx` | Используется | Ленивая загрузка (`IconEditor.tsx`) |
| `CutoutModal.tsx` | Используется | Вырезка/маска для иконок |
| `DockBarPanel.tsx` | Используется | Панель параметров панели Dock Bar |
| `DockEditor.tsx` | Используется | Ленивая загрузка (`App.tsx`) |
| `DockIconPanel.tsx` | Используется | Панель параметров иконки в Dock Bar |
| `GridPreviewModal.tsx` | Используется | Предпросмотр сетки обложек |
| `IconEditor.tsx` | Используется | Ленивая загрузка (`App.tsx`) |
| `IconLayersPanel.tsx` | Используется | Управление слоями иконки |
| `IconProjectsModal.tsx` | Используется | Сохранённые проекты иконок |
| `IconSizeControl.tsx` | Используется | Контрол размера экспорта иконки |
| `LiquidArt3DPrototype.tsx` | Используется | Ленивая загрузка (`App.tsx`) |
| `PinnedCoverPreview.tsx` | Используется | Закреплённый предпросмотр обложки |
| `PromptDialog.tsx` | Используется | Встроенный диалог ввода (замена `window.prompt`) |
| `PwaInstallButton.tsx` | Используется | Подключён и рендерится в `CoverSidebar.tsx:47,1539` |
| `RangeSlider.tsx` | Используется | Ползунок с защитой прокрутки (`sliderScrollGuard`) |
| `ToastContainer.tsx` | Используется | Уведомления интерфейса |

### 4.2. Публичные файлы, Android-ассеты и корень проекта

| Файл / директория | Размер | Ссылки в коде | Попадает в `dist/`? | Статус | Рекомендация |
|---|---|---|---|---|---|
| `public/cover-studio-icon.svg` | — | `index.html:24` (favicon) | Да | Используется | **Не трогать** |
| `public/cover-studio-wave.svg` | `958 B` | `0` в `src/` и `index.html` | Да | Потенциально неиспользуемый | Кандидат на удаление после подтверждения |
| `android/app/src/main/assets/index.html` | `585 KB` | Нет прямых ссылок из `src/`; старый single-file бандл с `serviceWorker.register("/sw.js")` | Нет (в CI перезаписывается из `dist/`) | Устаревший артефакт | Удалить из репозитория или заменить актуальным `dist/` |
| `.playwright-cli/` | `~41 KB` | Нет (логи и снапшоты тестов) | Нет | Временные файлы | Удалить и убедиться, что папка в `.gitignore` |
| `CoverStudio_Covers_Audit.md` | `~74 KB` | Документация | Нет | Исторический отчёт | **Не трогать** (если не запрошена очистка документации) |
| `CoverStudio_Stage1..4_*_Report.md` | `~50 KB` | Документация | Нет | Исторические отчёты | **Не трогать** |
| `PROJECT_STRUCTURE.txt` | `621 B` | Документация | Нет | Справочный файл | **Не трогать** |

---

## 5. Дублирующиеся реализации

### 5.1. `cloneReferenceGradient` (2 реализации)
1. `src/utils/presets.ts:489`
   - Сигнатура: `export function cloneReferenceGradient(raw: ReferenceGradientConfig | null | undefined): ReferenceGradientConfig | null`
2. `src/utils/dockRenderer.ts:552`
   - Сигнатура: `function cloneReferenceGradient(cfg: DockBarStyleSettings['referenceGradient'])`

**Комментарий:** оба варианта решают задачу безопасного клонирования конфигурации градиента-референса, но имеют немного разные входные типы. Можно унифицировать через импорт из `src/utils/presets.ts` (проверив обработку `null`/`undefined`).

### 5.2. Утилиты ограничения чисел (`clamp` / `clampNum` / `clampInt` / `bound`)
- `src/utils/color.ts:10` — базовая функция `clamp`.
- `src/utils/liquidArt3d.ts:766` — локальный дубль `function clamp(v, min, max)`.
- `src/utils/presets.ts:463` — `clampNum` (с fallback-значением для `unknown`).
- `src/utils/dockRenderer.ts:900` — `clampInt` (с fallback-значением для `unknown` и округлением).
- `src/components/IconEditor.tsx:1491` и `src/components/DockEditor.tsx:870` — идентичная локальная функция:
  ```ts
  const bound = (v: number) => Math.max(-100, Math.min(100, Math.round(v)));
  ```

**Комментарий:** дублирование небольшое и не влияет на производительность, но вынос/переиспользование упростит сопровождение. При унификации важно сохранить различия в обработке `NaN`/`unknown` (fallback) и целочисленного округления.

---

## 6. Отдельный анализ трёх режимов

### 6.1. Режим «Обложки»
- **Функциональность:**
  - Лимит до 9 обложек соблюдается; при этом сохранена обратная совместимость при восстановлении legacy-проектов с `>9` обложками.
  - Из боковой панели ранее удалены «Загрузить фото (до 9)» и «Градиент», заголовок обновлён на «Обложки и 3D-слой».
  - Работают живые градиенты, избранное, история undo/redo, управление слоями/рамками, экспорт и сохранение/восстановление через JSON и IndexedDB.
  - 3D-модуль (`LiquidArt3DPrototype`) загружается лениво по требованию.
- **Прокрутка:** эталонная вертикальная прокрутка на мобильных экранах с защитой ползунков `sliderScrollGuard`.
- **Найденные остатки для очистки:**
  - `src/App.tsx:126` — неиспользуемый импорт `LIVE_GRADIENT_DEFAULTS`.
  - `src/App.tsx:327` — нечитаемое значение состояния `iconExportSize` (используется только сеттер `setIconExportSize`).

### 6.2. Режим «Иконки»
- **Функциональность:**
  - `IconEditor` поддерживает геометрию MagicOS 8, процедурные подложки, материалы и формы, `CutoutModal` и ленивый `Cutout3DModal`.
  - Проекты сохраняются в IndexedDB.
- **Прокрутка:** условный `touch-none` (только когда активно перетаскивание), в обычном состоянии — `touch-pan-y`; `sliderScrollGuard` сохранён.
- **Проверка следов Style Studio:**
  - UI-компоненты Style Studio отсутствуют.
  - Хранилище IndexedDB **`icon_styles`** (`ICON_STYLES_STORE_NAME = 'icon_styles'` в `src/utils/storage.ts:159,490`) всё ещё создаётся при обновлении схемы БД и проверяется в тестах `iconStudio.test.ts` и `studio.test.ts`.
  - **Вывод:** удалять `icon_styles` **нельзя**, чтобы не нарушить обратную совместимость схемы IndexedDB v3 у существующих пользователей.
- **Найденные остатки для очистки:**
  - `src/components/IconEditor.tsx:15` — неиспользуемый импорт `Sparkles`.
  - `src/components/IconEditor.tsx:66` — неиспользуемый импорт `syncActiveLayerToBaseSettings`.
  - `src/utils/iconRenderer.ts:1058` — legacy-заглушка `getCachedIconPlateImage`.

### 6.3. Режим «Док-бар»
- **Функциональность:**
  - 13 процедурных стилей в 4 семействах (`iOS`, `One UI`, `Xiaomi`, `Авторские`).
  - Точная геометрия сохранена: холст `1024×318`, капсула `33, 51, 958×224, r=78`, иконка `500×500`.
  - Кнопка «Тёмный сквиркл» сохранена.
  - Двусторонняя автоматическая синхронизация парных визуальных параметров Dock Bar ↔ иконка работает через `syncBarPatchToDockSettings`, `syncIconPatchToDockSettings`, `capsuleRadiusToIconShape`, `iconShapeToCapsuleRadius` (подключено в `draft/commitBarStyle`, `draft/commitIconStyle`, `applyGlassPreset`, `handleApplyPanelPreset`). Ручные кнопка и чекбокс «Согласовать иконку» удалены.
  - Хранилище `dock_assets` в IndexedDB, экспорт PNG и ZIP сохранены.
- **Прокрутка:** исправлена проблема с безусловным `overscroll-contain` в `DockEditor.tsx:1288` (`overflow-clip` при закрытой шторке, `max-lg:overflow-x-hidden max-lg:overflow-y-auto max-lg:overscroll-contain` только при открытом `mobileSheetTab`). Добавлена защита `if (el.clientWidth === 0) return;` в `ResizeObserver` (`DockEditor.tsx:294`).
- **Найденные остатки для очистки:**
  - `src/components/DockEditor.tsx:16` — неиспользуемый type-импорт `DockBgPresetId`.
  - `src/utils/dockRenderer.ts:14` — неиспользуемый type-импорт `IconPlateMode`.
  - `src/utils/dockRenderer.ts:24` — неиспользуемый импорт `ICON_PLATE_PRESETS`.
  - `src/utils/dockRenderer.ts:1360` — legacy-заглушка `getCachedDockPanelImage`.
  - `src/utils/dockRenderer.ts:1364` — legacy-заглушка `ensureDockPanelImage`.

---

## 7. Архитектура, производительность и память

- **Разделение бандлов и предзагрузка:**
  - `IconEditor`, `DockEditor`, `LiquidArt3DPrototype` и `Cutout3DModal` загружаются через `React.lazy`.
  - Предзагрузка `preloadStudioMode` выполняется по событиям взаимодействия (`onPointerEnter`, `onPointerDown`, `onFocus`, `onTouchStart`) и мягко в фоне через последовательный `requestIdleCallback` (`1400 ms` → `900 ms`), без параллельного скачивания и **без** автоматической предзагрузки 3D-чанков.
  - `three` изолирован в ленивых чанках (`liquidArt3dEngine`: `645.29 kB`, `Cutout3DModal`: `56.08 kB`).
- **Риск размера основного чанка:**
  - `index.js` составляет `720.90 kB` (`201.81 kB` gzip), что вызывает стандартное информационное предупреждение Vite о превышении `500 kB`. Это не ошибка сборки, однако дальнейший рост основного бандла нежелателен.
- **Риск лишнего кода в 3D-чанке:**
  - 7 неиспользуемых функций в `src/utils/liquidArt3dShapes.ts` увеличивают размер исходников и ленивого чанка `liquidArt3dEngine`.
- **Риск потребления оперативной памяти (RAM):**
  - Стратегия `visitedModes` (удержание всех открытых ранее режимов в DOM под классом `hidden`) даёт быстрое повторное переключение (`~45–55 ms`) и устраняет повторное чтение/декодирование из IndexedDB, но при одновременной работе с тяжёлыми изображениями во всех трёх режимах увеличивает пиковое потребление RAM. Для Honor X8b (8 GB RAM) риск умеренный, но его стоит учитывать при длительных сессиях.
- **Управление `ObjectURL`:**
  - По кодовой базе насчитывается `17` вызовов `URL.createObjectURL` и `38` вызовов `URL.revokeObjectURL`. Очистка ссылок реализована; явных статических утечек не обнаружено.
- **Наблюдатели `ResizeObserver` (4 экземпляра):**
  - `src/App.tsx:443`
  - `src/components/DockEditor.tsx:300` (защищён проверкой `if (el.clientWidth === 0) return;` на строке 294)
  - `src/utils/liquidArt3dEngine.ts:486`
  - `src/utils/cutout3dEngine.ts:422`

---

## 8. Android-обёртка, CI/CD и оффлайн-режим

- **Оффлайн-политика:**
  - `android/app/src/main/AndroidManifest.xml`: разрешение `INTERNET` **отсутствует**. Присутствует только `WRITE_EXTERNAL_STORAGE` с ограничением `maxSdkVersion="28"`. Установлен флаг `android:usesCleartextTraffic="false"`.
  - В `src/` и `index.html` обнаружено **0** внешних `http://` / `https://` URL (за исключением стандартного XML-неймспейса `http://www.w3.org/2000/svg`).
- **Параметры Android-проекта (`android/app/build.gradle`):**
  - `compileSdk 35`, `targetSdk 35`, `minSdk 23`.
- **Нативные JavaScript-мосты (`MainActivity.kt`):**
  - `AndroidDownload` (`DownloadBridge`) и `AndroidTheme` (`ThemeBridge`) зарегистрированы через `@JavascriptInterface`.
- **Сборка APK в GitHub Actions (`.github/workflows/build-apk.yml`):**
  - Использует Node.js `22`, Bun `1.4.5` (`oven-sh/setup-bun@v2`), `bun install --frozen-lockfile` с `bun.lock`.
  - Последовательно запускает `npm test`, `bun run lint`, `bun run build`.
  - Шаг `Copy web build into Android assets` (строки `51–57`) **полностью очищает** `android/app/src/main/assets` и копирует туда `dist/.`.
  - Собирает подписанный релизный APK (`gradle -p android :app:assembleRelease`), проверяет подпись через `apksigner`, сверяет SHA-256 сертификата с постоянным релизным keystore, проверяет метаданные через `aapt2` (`com.coverstudio.offline`, `versionCode`, `versionName`, `Cover Studio`) и загружает артефакт `app-release.apk`.
- **Замечание по `android/app/src/main/assets/index.html` (`585 KB`):**
  - В CI перезаписывается автоматически, но при ручной локальной сборке Gradle без копирования `dist/` в APK попадёт старый бандл с `serviceWorker.register("/sw.js")`.
- **Замечание по dev-серверу Vite 8 (`vite.config.ts`):**
  - Не задан параметр `server.allowedHosts: true`. В среде AI Studio это компенсируется nginx (`proxy_set_header Host localhost:3000;`), но при прямом обращении к порту `:3000` с внешним заголовком `Host` Vite 8 вернёт `HTTP 403`. На production-сборку и Android APK это не влияет.

---

## 9. Приоритизированные рекомендации

| Приоритет | № | Задача |
|---|---|---|
| **Критично** | — | Критических проблем не обнаружено |
| **Важно** | 1 | Удалить 7 неиспользуемых импортов / state-значение в основных модулях |
| **Важно** | 2 | Убрать или актуализировать устаревший `android/app/src/main/assets/index.html` (`585 KB`) |
| **Важно** | 3 | Удалить 7 неиспользуемых генераторов 3D-геометрии в `liquidArt3dShapes.ts` |
| **Желательно** | 4 | Удалить 3 неиспользуемые legacy-заглушки PNG-кеша |
| **Желательно** | 5 | Удалить неиспользуемый `public/cover-studio-wave.svg` и временную папку `.playwright-cli/` |
| **Желательно** | 6 | Унифицировать мелкие дубли (`cloneReferenceGradient`, `clamp`, `bound`) |
| **Желательно** | 7 | Перенести `@types/three` из `dependencies` в `devDependencies` |
| **Желательно** | 8 | Убрать лишний `export` у `renderDockOrIconCanvas` и `drawClassicGradient` (сами функции оставить!) |
| **Не трогать** | A | Хранилище IndexedDB `icon_styles` (`src/utils/storage.ts:159,490`) |
| **Не трогать** | B | Экспорты `TEST-ONLY-EXPORT` |
| **Не трогать** | C | `vite`, `@vitejs/plugin-react`, `@tailwindcss/vite` в `dependencies` (без отдельной проверки CI и AI Studio) |
| **Не трогать** | D | Исторические `.md`-отчёты и `PROJECT_STRUCTURE.txt` в корне |
| **Не трогать** | E | `public/cover-studio-icon.svg` (используется как favicon) |
| **Не трогать** | F | `src/components/CoverSidebar.tsx:517` («Жидкое стекло по краю» — эффект рамки, не 3D-раздел) |

---

## 10. Детализация рекомендаций: файлы, ожидаемый эффект и риски

### 1. Удалить неиспользуемые импорты и нечитаемое состояние `iconExportSize` *(Важно)*
- **Файлы:**
  - `src/App.tsx` (строки `126`, `327`)
  - `src/components/DockEditor.tsx` (строка `16`)
  - `src/components/IconEditor.tsx` (строки `15`, `66`)
  - `src/utils/dockRenderer.ts` (строки `14`, `24`)
- **Ожидаемый эффект:** чистая проверка `tsc --noEmit --noUnusedLocals`, отсутствие мёртвых импортов и ложного шума при ревью.
- **Возможные риски:** минимальные. Для `iconExportSize` проверить, нужен ли проп `setIconExportSize` в `IconEditor`; при необходимости заменить деструктуризацию на `const [, setIconExportSize] = ...` или убрать неиспользуемый коллбек целиком.

### 2. Убрать или обновить устаревший `android/app/src/main/assets/index.html` *(Важно)*
- **Файлы:**
  - `android/app/src/main/assets/index.html`
- **Ожидаемый эффект:** исключение риска собрать локальный APK со старой версией и `serviceWorker.register("/sw.js")`; уменьшение размера репозитория на `585 KB`.
- **Возможные риски:** низкие — в GitHub Actions папка `assets/` полностью пересоздаётся из `dist/` (`.github/workflows/build-apk.yml:51–57`). Если файл удалить, для локальной сборки Gradle нужно предварительно выполнить `bun run build` и скопировать `dist/` в `android/app/src/main/assets/`.

### 3. Удалить 7 неиспользуемых генераторов 3D-геометрии *(Важно)*
- **Файлы:**
  - `src/utils/liquidArt3dShapes.ts` (строки `499`, `859`, `910`, `975`, `1270`, `1370`, `1511`: `makeRoundBrilliantDiamond`, `makeQuartzClusterGeo`, `makeChamferedHexPrismGeo`, `makeStellatedGeo`, `makePetalGeo`, `makeTwistedTorusGeo`, `makeCrystalRayGeo`)
- **Ожидаемый эффект:** сокращение объёма мёртвого кода и уменьшение размера ленивого чанка `liquidArt3dEngine`.
- **Возможные риски:** низкие, если ни одна из этих 7 форм не зарезервирована под ближайшие пресеты. Перед удалением убедиться, что функции не вызываются косвенно.

### 4. Удалить 3 неиспользуемые legacy-заглушки PNG-кеша *(Желательно)*
- **Файлы:**
  - `src/utils/dockRenderer.ts` (строки `1360`, `1364`: `getCachedDockPanelImage`, `ensureDockPanelImage`)
  - `src/utils/iconRenderer.ts` (строка `1058`: `getCachedIconPlateImage`)
- **Ожидаемый эффект:** очистка устаревшего API после перехода на процедурную отрисовку.
- **Возможные риски:** минимальные (`0` вызовов в `src/` и тестах).

### 5. Удалить `public/cover-studio-wave.svg` и временную папку `.playwright-cli/` *(Желательно)*
- **Файлы:**
  - `public/cover-studio-wave.svg` (`958 B`)
  - `.playwright-cli/` (`~41 KB`)
- **Ожидаемый эффект:** чище `public/`, итоговый `dist/` и корень проекта.
- **Возможные риски:** минимальные; предварительно убедиться, что `cover-studio-wave.svg` не нужен внешним материалам или документации.

### 6. Унифицировать дубли `cloneReferenceGradient`, `clamp`, `bound` *(Желательно)*
- **Файлы:**
  - `src/utils/presets.ts` (строки `463`, `489`)
  - `src/utils/dockRenderer.ts` (строки `552`, `900`)
  - `src/utils/color.ts` (строка `10`)
  - `src/utils/liquidArt3d.ts` (строка `766`)
  - `src/components/IconEditor.tsx` (строка `1491`)
  - `src/components/DockEditor.tsx` (строка `870`)
- **Ожидаемый эффект:** единая точка правды для вспомогательных функций.
- **Возможные риски:** низкие; важно сохранить точное поведение для `null`/`undefined`, `NaN` и округления, после чего прогнать все 67 юнит-тестов.

### 7. Перенести `@types/three` в `devDependencies` *(Желательно)*
- **Файлы:**
  - `package.json`
  - `bun.lock`
- **Ожидаемый эффект:** корректное разделение runtime- и dev-зависимостей.
- **Возможные риски:** **средние при забытом lockfile** — без синхронного обновления `bun.lock` шаг `bun install --frozen-lockfile` в GitHub Actions завершится ошибкой.

### 8. Снять лишний `export` с внутренних функций *(Желательно)*
- **Файлы:**
  - `src/utils/dockRenderer.ts` (строка `2083` — `renderDockOrIconCanvas`)
  - `src/utils/color.ts` (строка `581` — `drawClassicGradient`)
- **Ожидаемый эффект:** более узкий и понятный публичный интерфейс модулей.
- **Возможные риски:** минимальные (сами функции остаются на месте, удаляется только модификатор `export`).

---

## 11. Отдельная согласованная задача в очереди (не реализована)

Зафиксировано как отдельное согласованное UI-изменение, **НЕ выполненное на текущем этапе** и ожидающее явного подтверждения:

- **Суть задачи:** переименовать пользовательское название **«3D Жидкое искусство» / «3D Liquid Art» → «3D-элементы»**.
- **Ограничение:** внутренние имена файлов, компонентов, типов и функций (`LiquidArt3DPrototype`, `liquidArt3dEngine`, `liquidArt3dShapes` и т. д.) **не переименовывать**, если в этом нет технической необходимости.

### Точный список пользовательских вхождений (6 строк):

| № | Файл и строка | Текущий текст |
|---|---|---|
| 1 | `src/components/CoverSidebar.tsx:278` | `<span>3D Жидкое искусство</span>` (кнопка в меню) |
| 2 | `src/App.tsx:2827` | `Загрузка 3D Жидкое искусство…` (индикатор загрузки `Suspense`) |
| 3 | `src/main.tsx:55` | `Загрузка 3D Жидкое искусство…` (индикатор загрузки standalone lab) |
| 4 | `src/components/LiquidArt3DPrototype.tsx:670` | `3D Liquid Art` (заголовок модального окна) |
| 5 | `src/components/LiquidArt3DPrototype.tsx:760` | `Для 3D Liquid Art требуется поддержка WebGL / WebGL2 в браузере или Android WebView.` |
| 6 | `src/components/LiquidArt3DPrototype.tsx:769` | `Вернитесь в редактор и откройте 3D Liquid Art снова или перезагрузите страницу.` |

> **Не переименовывать:** `src/components/CoverSidebar.tsx:517` (`Жидкое стекло по краю`) — это эффект стеклянной рамки обложки, он не относится к 3D-разделу.

---

## 12. Ограничения аудита и неподтверждённые аспекты

Следующие аспекты **нельзя достоверно проверить** внутри текущей среды Google AI Studio и необходимо проверять отдельно:

1. **Фактическая сборка и подпись APK (`:app:assembleRelease`, `apksigner`, `aapt2`):** в контейнере отсутствуют Android SDK, Gradle и релизный keystore. Проверка выполняется только в GitHub Actions (`.github/workflows/build-apk.yml`).
2. **История Git и состояние удалённого репозитория:** в контейнере отсутствуют `.git` и `gh` CLI.
3. **Поведение на реальном устройстве Honor X8b (Android 14, MagicOS 8, 8 GB RAM):**
   - реальное пиковое потребление RAM при длительной работе одновременно во всех 3 режимах (`visitedModes` keep-alive);
   - реальная плавность жестов вертикальной прокрутки и перетаскивания в системном Android WebView;
   - реальное поведение WebGL/WebGL2 в `LiquidArt3DPrototype` и `Cutout3DModal`;
   - работа нативных мостов `AndroidDownload` и `AndroidTheme` на Android 14.
4. **Неизвестные будущие планы по 7 неиспользуемым 3D-генераторам** (`src/utils/liquidArt3dShapes.ts`): технически они мёртвый код, но решение об удалении должно учитывать, не планируются ли они как будущие формы в «3D-элементах».
5. **Возможный перенос `vite` / `@vitejs/plugin-react` / `@tailwindcss/vite` в `devDependencies`:** влияние на среду AI Studio и CI без реального прогона `bun install --frozen-lockfile` не подтверждено, поэтому сейчас они оставлены в категории «Не трогать».

---

## 13. Подтверждение режима read-only

Настоящим подтверждается, что в рамках Этапа 5.9:
- **исходный код (`src/`, `index.html`)** — не изменялся;
- **зависимости (`package.json`, `bun.lock`)** — не изменялись;
- **конфигурационные файлы (`vite.config.ts`, `tsconfig.json` и др.)** — не изменялись;
- **тесты** — не изменялись;
- **Android-проект (`android/`) и GitHub Actions workflow (`.github/workflows/build-apk.yml`)** — не изменялись;
- **сборка APK и Этап 6** — не запускались;
- единственное добавленное действие по запросу пользователя — создание данного отчёта `CoverStudio_Stage5_9_Audit.md`.
