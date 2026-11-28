# llm-vibe

В меню `/vibe` выбирают Morph, Life (B3/S23 с подсевом),
Reaction–diffusion (Gray–Scott), Embers или Neural для текущей сессии
и общий default (сначала Morph). Настройки хранятся
в постоянном TUI storage, синхронизируются между TUI и переживают перезапуск;
пункт Use default снимает переопределение сессии. Mood остаётся live-only.
`/vibe` и Ctrl+P → Vibe settings открывают меню видимости и стилей.
Видимость временная для TUI; отдельных команд стилей нет. Движки `src/simulation.ts`,
каталог стилей `src/styles.ts`; симуляции ставятся на паузу при скрытии или
смене стиля, при resize их состояние переносится (Life обрезает невидимые края).
Последняя измеренная ширина запоминается при перемонтировании. Server/RPC и model prompt не меняются.
Neural рисуется через `src/neural-render.ts` целыми символами на всю площадь над
mood-подписью, без названий колонок, стрелок и линий. Число слоёв растёт с шириной,
ячеек и позиций токенов — с высотой. Шаг всех колонок строго две ячейки,
лишняя ячейка у края, а не внутри сетки. Движок `src/neural.ts`: непрерывные такты, независимые
случайные входы, ветвящиеся/сливающиеся импульсы без обрыва, причинно связанные
выходы. Условные веса входящих переходов складываются с ограничением до 1;
отображение нейронов затухает независимо от импульсов. В idle новые входы
прекращаются, ветки доходят до выхода. Mood-цвета только в модели; вход/выход
нейтральны. Resize переносит живые активации; нет колонных волн, группового
запуска входов и сброса проходов.
Новый mood-цвет получают только новые импульсы; старые сохраняют цвет. При
слиянии RGB смешивается по невырезанным весам входов, цвет каждого нейрона
плавно приближается к входному; ещё не затронутые нейроны не перекрашиваются.
Resize переносит видимые и целевые цвета вместе с импульсами; в idle новый цвет
не распространяется до возобновления входов.
Пиксельное поле Neural используется лишь для перехода
к другим стилям; его нельзя снова выводить вместо символьной схемы.

OpenCode V2 plugin: модель объявляет текущее настроение через прямой tool `vibe`, а TUI рисует анимированный псевдографический прямоугольник в сайдбаре. `/vibe` открывает меню настроек.

**Сначала читать:** [`SPEC.md`](./SPEC.md) — детальное ТЗ, [`PLAN.md`](./PLAN.md) — порядок реализации и критерии приёмки.

## Текущее состояние

Реализовано и проверено в OpenCode 2.4.2:

- server-part: prompt hook, прямой tool `vibe` (`codemode: false`), RPC-событие;
- TUI-part: sidebar-прямоугольник, меню `/vibe`, измерение ширины через `onSizeChange`, анимация и morph;
- live-темп из `session.*` событий, сглаживание `motion.ts`, сохранение phase/tempo в памяти;
- радиус blob'а из `session.step.ended` + лимита модели, сглаживание `context-usage.ts`, 15 FPS;
- тесты (169), сборка, `npm pack --dry-run`;
- ручная проверка в TUI: set, clear, toggle, restart → слот сливается с фоном темы;
- замер фиксированного overhead: **+135 input token** до перехода на обязательный промпт; текущий текст требует перезамера.

## Архитектура

- Это **нативный плагин V2**, не MCP: server-part нужен для system prompt и tool, TUI-part — для sidebar.
- Server-part (`src/index.ts`, `src/tool.ts`): `ctx.session.hook("context")` добавляет обязательную инструкцию, `ctx.tool.transform` регистрирует прямой tool `vibe` с `options: { codemode: false }`, RPC-регистрация отдаёт событие. Без `codemode: false` tool доступен только через `execute`, промпт не видит его в `event.tools`, и модель почти не вызывает vibe.
- Одно RPC-событие `updated` с `{ sessionID, mood: Mood | null }`. `clear` — это `mood: null`.
- **Никакого серверного хранилища:** без `ctx.storage`, БД, файлов, серверного `Map`, `scan.ts` и чтения истории. TUI хранит `Record<sessionID, Mood | null>`, activity/context stores и module-level `motions`, `contextLevels`, `visuals` (last/transition/shapeSeed).
- Tool `vibe` на уровне протокола опционален, но промпт требует встроить его в каждый user turn: первый tool call в начале, даже для короткого ответа, дополнительные — при смене деятельности/находке/результате/смене плана или гипотезы, ещё один перед финальным ответом (минимум 2; 2–4 типично, без жёсткого потолка). Последний вызов побеждает; `clear: true` убирает vibe. Результат tool — `ok`, без эха mood.
- `preset` (`calm/focus/warm/alert/angry/playful/tired`) — сахар: парсер разворачивает его в конкретные `colors`; явные цвета важнее preset. Промпт просит менять палитру вместе с настроением.
- Morph длится ~1.5 с. Seed формы фиксирован на сессию, energy интерполируется, палитра смешивается; для `clear`/появления используется снимок field. Если новый `vibe` приходит во время морфа, следующий переход стартует с текущего energy и palette, а не с предыдущей цели — цвет и форма не откатываются и не прыгают.
- У Morph отдельная интегрируемая фаза blob'ов: energy влияет только на будущий шаг, не масштабирует уже накопленное время. Скорость Morph во всех activity-состояниях 1.5×; нелинейная шкала скорости даёт при energy 0.5 прежнюю скорость от 0.95. Остальные стили не ускоряются.
- TUI при перезапуске/пропуске события показывает слот цвета фона темы; восстановления из истории нет — это осознанно. Auto-clear и auto-open отсутствуют.
- В TUI mood-события заменяют снимки через `src/mood-store.ts`: Solid `createStore` иначе сливает объекты на месте и ломает morph. `src/mood-slot.ts` передаёт живые props через getters: автоматический JSX от esbuild иначе вычисляет их заранее и перемонтирует анимацию при каждом событии.
- Sidebar (`sidebar.content`, `prepend`) измеряет собственную ширину через `ref` + `onSizeChange`/`getLayout().width`; размеры: `columns = clamp(even(width), 16, 64)`, `pixelRows = clamp(even(round(columns * 0.65)), 18, 28)`. Fallback — 24×18. Поле сэмплируется с виртуальным отступом 12%, чтобы blob не касался краёв. Слова рисуются внутри нижней части; stage-индикаторов и истории нет.
- Радиус blob'а зависит от заполнения контекста: `session.step.ended` даёт `input + cache.read + cache.write + output + reasoning`, лимит — `limit.input`/`limit.context` модели; `scale = 0.8 + 0.45 × ratio`. Level сглаживается за ~1 с в `context-usage.ts`, поэтому рост/сжатие плавные, а после compaction blob сжимается. `/vibe` hide/show не сбрасывает level.
- `/vibe` — меню видимости и выбора стилей, также доступное в Ctrl+P. При скрытии `MoodSquare` размонтируется и таймер останавливается; mood в store сохраняется.
- Фон поля и полосы под текст — `context.theme.background.raised.base` (поверхность sidebar), текст — `context.theme.text.base`. Виньетки по краям нет: низкие значения field плавно уходят в фон темы, поэтому видимого прямоугольника нет.
- Темп анимации зависит от live-активности: `idle 0.5×`, `waiting 0.9×`, `thinking 1.7×`, `writing 2.1×`, `tool 2.6×`; скорость сглаживается за ~300 мс, фаза не сбрасывается. Рендер идёт на 15 FPS. TUI слушает `session.*` события; модель не обязана вызывать tool для смены темпа.
- Загрузка — через `opencode.json(c)` → `plugins`; нужны обе части. Одного `cli.json` с TUI-частью недостаточно. Плагин прописан глобально в `~/.config/opencode/opencode.json` как `/home/zz/Projects/llm-vibe`.
- Код плагина вотчится сервером/CLI: после `npm run build` работающий сервер пишет `loading plugin ... dist/index.js`. Полный рестарт не нужен; `/reload` — если вотчер пропустил.

## V2 API: не путать с V1

- TUI entry: `export default Plugin.define({ id, setup(context) { ... } })` из `@opencode/plugin/tui`.
- Server entry: `Plugin.define` из `@opencode/plugin`; RPC — из `@opencode/plugin/rpc`.
- Package exports: `.`, `./tui`, `./rpc`; сборка в `dist`, `type: module`.
- Версии: `@opencode/plugin` 2.4.2, peers `@opentui/core`/`@opentui/solid` >= 0.9.4, `solid-js` >= 1.9.12. Сборка проверена с OpenTUI 0.9.9. `@opencode/plugin` должен быть только в devDependencies: в dependencies его быть не должно, иначе TUI может загрузить вторую копию с другим Solid-контекстом.
- `sidebar.content` даёт только `sessionID`; ширину меряем у собственного `<box>` через `onSizeChange`/`getLayout().width`. `session.panel` больше не используется.
- Half-block: `▀`, `fg` = верхний пиксель, `bg` = нижний, 24-bit. `W×H` пикселей → `W` колонок × `H/2` строк.
- **Важно:** Solid-обёртка `<text content={...}>` приводит `StyledText` к строке (`[object Object]`). Собирать `StyledText` через `t`/`fg`/`bg`/`new StyledText(chunks)` и присваивать через `ref`: `text.content = square.text`.
- Host renderables не являются API; не зависеть от их структуры. OpenTUI-ресурсы с owner — только через `context.renderer.nativeScene` и с cleanup.
- V1 docs (`https://opencode.ai/docs/`) не применять.

## Токенный бюджет

Ранее измерено **~135 токенов** на каждый model request (промпт + схема + preset enum + описание): 3 прогона с плагином и 3 без, суммарный prompt (input + cache read) 6,306 против 6,171. После перехода на обязательный промпт текст стал чуть длиннее — точное значение требует перезамера. Прямой tool (`codemode: false`) убирает обёртку `execute` из вызова, но не из фиксированного prompt. Один вызов `vibe` — ~30–50 токенов плюс дополнительный model request (~300–400 + контекст). Tool call остаётся в истории и добавляет ~30–60 токенов на вызов. Правило в промпте — минимум 2 вызова (начало и финал), 2–4 типично, без жёсткого потолка; промежуточные — по смене деятельности/находкам. Детали — в `PLAN.md`, Phase 5.

## Отладка

- Логи: `~/.local/share/opencode/log/opencode.log`; `role=cli` — TUI, `role=server` — плагины/сессии.
- Конфиг и `cli.json` перезагружаются автоматически; `/reload` форсирует перезагрузку плагинов.
- RPC-события live-only: если TUI не был подписан, событие потеряно.
- TUI-проверка без GUI: `tmux new-session -d ... "opencode --standalone"`, затем `tmux send-keys`, `tmux capture-pane -p -e` для ANSI-цветов.

## Команды

Стек: npm + Node >= 22, TypeScript strict/NodeNext, tsup, vitest, CI на Node 22.

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run check        # typecheck -> test -> build -> npm pack --dry-run
```

`npm ci` требует `.npmrc` с `legacy-peer-deps=true` из-за бага npm 10.9.8 в разборе optional peers `@opencode/plugin`.

## Источники

- `SPEC.md`, `PLAN.md`, `README.md`
- https://opencode.ai/v2/docs/build/plugins/cli
- https://opencode.ai/v2/docs/build/plugins
- https://opencode.ai/v2/docs/build/plugins/server
- https://opencode.ai/v2/docs/build/plugins/rpc
