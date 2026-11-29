# Prompt: refactor this project to the feature + screen-folder structure

Copy everything below the line into your AI coding agent (for example Claude Code), opened in the project you want to refactor.

---

You are refactoring this React Native / Expo app to a fixed folder structure. The structure comes from a production app (iOS, Android and web from one codebase) and is described in full below.

**This is a restructure, not a rewrite.** The app must behave and look exactly the same when you finish: same screens, same routes, same API calls, same pixels. You move code, split files and fix imports. You do not add features, redesign screens or swap libraries.

## 0. Ground rules

1. **Read before you change.** Find the `expo` major version in `package.json` and read the matching docs (`https://docs.expo.dev/versions/v<major>.0.0/`). Expo changes APIs every SDK release, so do not trust memory. Also check the navigation library, the state library, and how the project calls its API today.
2. **Small steps.** Work in the phases in section 9. After each phase the app must typecheck, lint and start. Never leave it broken between phases.
3. **Move with `git mv`** so file history follows the code.
4. **No dependency changes** unless a phase cannot work without one. Ask first. Install with `npx expo install <pkg>`, never `npm install <pkg>`.
5. **Never create or edit `ios/` or `android/`** if the project uses Continuous Native Generation. Native settings go in `app.json` / `app.config.js` and config plugins.
6. **When something does not fit this structure, stop and ask.** Do not invent a new folder or layout. Section 8 covers the common cases.
7. **Commit only when I agree.** Suggest a commit at the end of each phase.

## 1. The target tree

If the repository also holds a backend, the top level is:

```
<repo>/
├── frontend/            the Expo app (every app command runs from here)
├── backend/             the server
├── shared/contracts/    API types the app and the backend share: TypeScript types only, nothing runs
├── scripts/             dev and CI helpers
└── docs/                documentation, including PROJECT_STRUCTURE.md
```

If the repository is only the app, keep the app at the root and skip `frontend/`, `backend/` and `shared/`. Do not move the app into `frontend/` without asking, because it changes EAS, CI and hosting paths.

The app:

```
<app root>/
├── App.tsx, index.ts           entry: fonts, providers, the navigator. Nothing else.
├── app.json / app.config.js    Expo config
├── eas.json                    EAS build profiles
├── .env.example                every EXPO_PUBLIC_* setting, documented
├── assets/                     icons, splash, design exports
├── patches/                    patch-package fixes (if any)
└── src/
    ├── screens/<Name>Screen/   one folder per route
    ├── features/<domain>/      everything one business domain needs
    │   ├── services/           API clients and pure logic. NO React.
    │   ├── hooks/              React state over those services
    │   ├── context/            app-wide providers for this domain (only if it has one)
    │   ├── components/         UI only this domain uses
    │   └── types.ts            the domain's own types
    ├── components/             UI any screen may use. NO business logic.
    │   ├── common/             primitives: AppText, AppButton, AppInput, AppIcon, the base card surface …
    │   ├── ui/                 composed pieces: Panel, StatusChip, FilterChip, ListRow, SelectableCard, Menu …
    │   ├── layout/             page structure: ScreenWrapper, PageHeader, InnerScreenFrame, BottomBar, ResponsiveGrid …
    │   ├── feedback/           Notice, LoadingState, ErrorNotice
    │   └── forms/              form pieces: FormSubmitButton, form metrics
    ├── navigation/             AppNavigator.tsx (every route), tab definitions
    ├── config/                 every setting. env.ts is the ONLY file that reads process.env
    ├── lib/                    app infrastructure, no app knowledge
    │   ├── http/               the one fetch core (timeout, cancel, headers, retry, uploads)
    │   ├── realtime/           a reconnecting WebSocket base class
    │   └── storage/            secure storage and local storage wrappers
    ├── theme/                  every design token: colors, typography, spacing, borderRadius, shadows, layout, breakpoints, motion
    ├── context/                app-wide UI state: AppContext, ThemeContext
    ├── hooks/                  app-wide UI hooks: useAppTheme, useScreenLayout, useFocusQuery, useReduceMotion …
    ├── types/                  app-wide types: navigation.types.ts, theme.types.ts, shared API types
    ├── utils/                  small pure helpers several domains use: format, responsive, share
    ├── data/                   mock content several screens share
    ├── constants/              the image table (one require() per bundled image)
    └── assets/                 bundled images, fonts, audio
```

Hard rules for the tree:

- No files directly in `src/`. No other top-level folders in `src/`.
- A feature folder holds only `services/`, `hooks/`, `context/`, `components/` and `types.ts` (plus an optional `index.ts`).
- `components/` has only the five groups above. UI that one domain uses goes in `features/<domain>/components/`, not in `components/`.
- A screen folder has no subfolders.

## 2. How a request travels, and who may import whom

```
screen ──► feature hook ──► feature service ──► lib/http ──► backend
   │             └─► feature context (session, app-wide domain state)
   └─► components (common / ui / layout / feedback / forms) ──► theme tokens
```

| Layer | May import | Must NOT import |
|---|---|---|
| `screens/` | features (hooks, services, components), components, hooks, theme, config, utils, types, its own folder | another screen's files; `fetch`; `process.env` |
| `navigation/` | screens (the only place that does), components, features, hooks | — |
| `features/<d>/hooks/`, `context/` | its own services, other features' services and hooks, lib, config, utils, types | screens |
| `features/<d>/services/` | lib, config, utils, types, other features' services | React (`react`, hooks). `Platform` from `react-native` is fine |
| `features/<d>/components/` | components, theme, hooks, its own feature | screens |
| `components/` | theme, app-wide hooks, utils, types, other components | features, screens. Take data through props |
| `lib/` | nothing app-specific | features, screens, components, navigation |
| `theme/` | nothing | everything |
| `utils/` | types | React state, network calls |

A feature may use another feature's services or hooks. Code that two domains share goes to `lib/` (infrastructure), `components/` (UI) or `utils/` (pure helpers), never into one of the two features.

## 3. Screens: `src/screens/<Name>Screen/`

Every route has its own folder with exactly these files:

| File | Holds |
|---|---|
| `<Name>Screen.tsx` | The component. It composes components and calls hooks. No `fetch`, no business rules. |
| `<Name>Screen.styles.ts` | `export function createStyles(theme: AppTheme)` returning `StyleSheet.create({...})`. Numbers measured from the design sit as named constants at the top. |
| `<Name>Screen.data.ts` | The screen's text (`export const <name>Copy = {...} as const`), mock content and small formatters. |
| `index.ts` | `export { <Name>Screen } from './<Name>Screen';` |
| `PascalCase.tsx` (optional) | A part only this screen uses, e.g. `RequestForm.tsx`. |
| `<Name>Screen.<part>.ts` (optional) | Extra data, e.g. `<Name>Screen.options.ts`. |

Folder names are PascalCase and end in `Screen`. A part used by two screens moves to `components/` or `features/<domain>/components/`.

Example (copy this shape):

```tsx
// src/screens/DeliveriesScreen/DeliveriesScreen.tsx
import { useMemo } from 'react';

import { AppText } from '../../components/common/AppText';
import { ErrorNotice } from '../../components/feedback/ErrorNotice';
import { LoadingState } from '../../components/feedback/LoadingState';
import { InnerScreenFrame } from '../../components/layout/InnerScreenFrame';
import { PageHeader } from '../../components/layout/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { listParcels } from '../../features/parcels/services/parcelsApi';
import { useAppTheme } from '../../hooks/useAppTheme';
import { useFocusQuery } from '../../hooks/useFocusQuery';
import { deliveriesCopy as copy } from './DeliveriesScreen.data';
import { createStyles } from './DeliveriesScreen.styles';

export function DeliveriesScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const query = useFocusQuery(listParcels);

  const body = () => {
    if (query.error) {
      return (
        <ErrorNotice title={copy.loadFailed} retryLabel={copy.retry} onRetry={query.reload}>
          {query.error.message}
        </ErrorNotice>
      );
    }
    if (!query.data) return <LoadingState />;
    return (
      <Panel style={styles.panel}>
        {query.data.map((parcel) => (
          <AppText key={parcel.id} variant="bodyStrong">{parcel.reference}</AppText>
        ))}
      </Panel>
    );
  };

  return (
    <InnerScreenFrame contentStyle={styles.content}>
      <PageHeader title={copy.title} subtitle={copy.subtitle} style={styles.header} />
      {body()}
    </InnerScreenFrame>
  );
}
```

```ts
// src/screens/DeliveriesScreen/DeliveriesScreen.styles.ts
import { StyleSheet } from 'react-native';

import { layout } from '../../theme';
import type { AppTheme } from '../../types/theme.types';

/** Measured from the design export. */
const GUTTER = layout.innerScreen.gutter;
const PANEL_PADDING = 18;

export function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    content: { paddingTop: theme.spacing.headerTop, paddingHorizontal: GUTTER, gap: theme.spacing.sm },
    header: { marginBottom: theme.spacing.lg },
    panel: { padding: PANEL_PADDING, gap: theme.spacing.md },
  });
}
```

```ts
// src/screens/DeliveriesScreen/DeliveriesScreen.data.ts
export const deliveriesCopy = {
  title: 'Deliveries',
  subtitle: 'Parcels the gate is holding for you.',
  loadFailed: 'Couldn’t load your parcels',
  retry: 'Try again',
} as const;
```

## 4. Features: `src/features/<domain>/`

- Folder name: the domain in camelCase (`parcels`, `lostItems`, `auth`, `payments`).
- **services/**: API clients and pure logic, no React. One file per concern: `parcelsApi.ts` (calls), `availability.ts` (rules), `storage.ts` (persistence). Plain functions are best:

  ```ts
  // src/features/parcels/services/parcelsApi.ts
  import type { Parcel } from '../types';
  import { call } from '../../auth/services/apiHttp';

  export const listParcels = () => call<Parcel[]>('/api/parcels', { retry: true });
  export const markCollected = (id: string) => call<Parcel>(`/api/parcels/${id}/collect`, { method: 'POST' });
  ```

- **The main backend client** (base URL, auth token, error shape) lives in the feature that owns the session, e.g. `features/auth/services/apiHttp.ts`. It exports `call<T>(path, options)` and an `ApiError` class with a `code`, so screens can tell "offline" from "signed out". It holds the session token in module scope (set by the auth context), so every service shares one session. It calls `timedFetch` from `lib/http`.
- **hooks/**: React state over the services: `useParcels`, `useLogin`. Name them `use<Thing>.ts`.
- **context/**: a provider that starts at launch and holds app-wide state for this domain (`AuthProvider`, `CartProvider`). Mounted in `App.tsx`.
- **components/**: UI only this domain uses (`DeviceCard.tsx`, `ParcelRow.tsx`).
- **types.ts**: the domain's own types. Types the backend shares live in `shared/contracts/` (see section 7).

## 5. Infrastructure, settings and app-wide code

### lib/http: the one fetch core

`lib/http/request.ts` is the only file in the app that calls `fetch`. It owns the timeout, the caller's cancel and the headers. Each API client words its own errors:

```ts
export interface TimedFetchOptions<T> {
  init?: Omit<RequestInit, 'signal'>;
  timeoutMs: number;
  signal?: AbortSignal;                                     // the caller's cancel
  noAnswer: (why: { timedOut: boolean; aborted: boolean }) => Error;
  read: (response: Response) => Promise<T>;                 // runs inside the timeout
}
export async function timedFetch<T>(url: string, options: TimedFetchOptions<T>): Promise<T> { /* AbortController + timer */ }
export function jsonRequest(method: string, body: unknown, token?: string | null): Omit<RequestInit, 'signal'> { /* headers + JSON body */ }
```

Next to it: `retry.ts` (`withRetry` for safe GETs), `upload.ts` (`timedUpload` for multipart), `envelope.ts` (reads the backend's `{ ok, data } | { ok: false, error }` shape, if it has one).

### lib/realtime

`ReconnectingSocket.ts`: a base class with backoff and reconnect. Every live channel extends it. No `new WebSocket(` anywhere else.

### lib/storage

Wrappers over `expo-secure-store` (tokens) and local storage (preferences), with a web fallback.

### config/

`config/env.ts` is the only file that reads `process.env`. Write every variable out in full, because Expo inlines only that exact form (no destructuring, no computed keys):

```ts
export const env = {
  /** The backend, e.g. https://api.example.com. */
  apiUrl: process.env.EXPO_PUBLIC_API_URL,
  /** `1` builds the store version. */
  storeMode: process.env.EXPO_PUBLIC_STORE_MODE,
} as const;
```

Other files in `config/` turn those raw values into typed settings per area (`config/api.ts`, `config/flags.ts`, `config/brand.ts`, `config/legal.ts`). Every new variable also goes in `.env.example` and in each `eas.json` build profile. Never put a secret in an `EXPO_PUBLIC_*` variable: it ships inside the app.

### context/ and hooks/ (app-wide UI only)

- `context/`: `ThemeContext`, `AppContext` (language, UI preferences), shell state. Domain state is a feature's `context/`, not this folder.
- `hooks/`: `useAppTheme()` (the current theme), `useScreenLayout()` (device class and widths), `useFocusQuery(fetcher)` (below), `useScreenMenu`, `useReduceMotion`.

`useFocusQuery` is the standard way for a screen to load data. It runs the fetcher again each time the screen gets focus, keeps the old data while reloading, and lets the newest answer win:

```ts
export function useFocusQuery<T>(fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);

  const reload = useCallback(() => {
    const mine = ++generation.current;
    setLoading(true);
    fetcher()
      .then((value) => { if (mine === generation.current) { setData(value); setError(null); } })
      .catch((e: unknown) => { if (mine === generation.current) setError(asApiError(e)); })
      .finally(() => { if (mine === generation.current) setLoading(false); });
  }, [fetcher]);

  useFocusEffect(reload);
  return { data, error, loading, reload };
}
```

### navigation/

- `navigation/AppNavigator.tsx` registers every route (`<Stack.Screen>`) and the web addresses (linking config). It is the only file that imports screens.
- `types/navigation.types.ts` holds `RootStackParamList`. A new route is added in both files.
- `navigation/navTabs.ts` holds the bottom tabs.

### types/, utils/, data/, constants/

- `types/`: app-wide types only (`navigation.types.ts`, `theme.types.ts`, `icons.types.ts`). A domain's types stay in its `features/<d>/types.ts`.
- `utils/`: small pure functions used by two or more domains (`format.ts`, `responsive.ts`, `share.ts`). Platform variants use `.web.ts` / `.native.ts`.
- `data/`: mock content shared by several screens.
- `constants/images.ts`: one table of `require()` calls for every bundled image, so screens import names, not paths.

## 6. Design system: `src/theme/`

- **Every** colour, font size, spacing, radius, shadow and animation value is a token in `src/theme/`. Outside that folder: no hex strings, no `rgba(...)` strings, no `fontSize: <number>`.
- Files: `colors.ts`, `typography.ts` (variants such as `title`, `body`, `bodyStrong`, `bodySmall`, `caption`, plus `fontFamily`), `spacing.ts`, `borderRadius.ts`, `shadows.ts`, `layout.ts` (shared screen rhythm such as gutters and button heights), `breakpoints.ts`, `motion.ts`, and `index.ts`.
- `theme/index.ts` exports each token group and one theme object:

  ```ts
  export const appTheme = { colors, typography, fontFamily, spacing, borderRadius, shadows, layout, breakpoints, motion } as const;
  ```

  `ThemeContext` provides it, `useAppTheme()` returns it, and `types/theme.types.ts` exports `type AppTheme = typeof appTheme`.
- Text goes through `<AppText variant="...">`, which maps the variant to the typography token.
- The app's signature card or surface look lives in **one** component in `components/common/` (for example `GlassSurface.tsx` or `Surface.tsx`). Cards, fields and buttons are built on it, never re-created.
- If no token fits, add one in `src/theme/`, then use it.
- Responsive: phone layouts stay as designed. Wider screens reflow through `useScreenLayout()` and layout components (`ResponsiveColumns`, `ResponsiveGrid`), with breakpoints from `theme/breakpoints.ts`. Size from `useScreenLayout()`, never from `Dimensions` directly.

## 7. Shared API types (only if the repo has a backend)

- `shared/contracts/<area>.ts` holds the request and response types (`parcels.ts`, `auth.ts`, `errors.ts`), re-exported from `shared/contracts/index.ts`.
- Types only: `type`, `interface`, `import type`, `export type`. Nothing that runs.
- Both sides import them with `import type { ... }` only, never a value import.
- An API change starts in `shared/contracts`, then the backend, then the app.

## 8. When this project does not fit

- **Expo Router instead of React Navigation:** keep the `app/` folder, but make every route file thin: it imports the screen from `src/screens/<Name>Screen` and default-exports it. All screen code lives in `src/screens/`. `app/` and `src/navigation/` are then the only places that import screens.
- **Redux / Zustand / Jotai:** a domain's store goes in `features/<domain>/context/` (it is app-wide domain state), its selector hooks in `features/<domain>/hooks/`. The root store setup and provider go in `App.tsx`. Ask me if you think it needs another place.
- **React Query / SWR:** the `QueryClient` provider goes in `App.tsx`. Each query is a feature hook (`useParcels`) that calls a service function. Screens never call `useQuery` with an inline `fetch`.
- **axios or another HTTP client:** wrap it once in `lib/http/`, and let only `lib/http` import it.
- **A path alias (`@/`):** keep it if the project already has one. Do not add one in the middle of the refactor.
- **Plain React Native (no Expo):** skip the Expo-only items (EAS, `expo install`, Continuous Native Generation). The `src/` structure is the same.
- **Code that does not fit any folder:** stop, show me the file, and suggest two options.

## 9. Plan of work

### Phase 1: survey (change nothing)

Report back, then wait for my OK:

1. Expo SDK, React Native, navigation library, state library, HTTP client, styling approach.
2. Every screen, with the file it lives in now.
3. The business domains you see (auth, payments, profile …) and which files belong to each.
4. Where colours, font sizes and spacing are written today, roughly how many raw values.
5. Every place that calls `fetch` / axios and every place that reads `process.env`.
6. A **mapping table: current path → new path** for every source file.
7. Risks: circular imports, files that mix UI and logic, very large files.

### Phase 2: skeleton and theme

Create the empty folders. Move or extract every colour, font size, spacing and radius into `src/theme/` tokens, add `useAppTheme()` and `AppText`. Replace the raw values. Nothing may change visually.

### Phase 3: lib and config

Build `lib/http/request.ts` (`timedFetch`, `jsonRequest`), `lib/realtime` and `lib/storage` if needed. Create `config/env.ts` and move every `process.env` read into it.

### Phase 4: features

For each domain: move API calls and business rules into `features/<d>/services/`, React state into `hooks/`, app-wide providers into `context/`, domain-only UI into `components/`, types into `types.ts`. Create the main backend client (`call()` + `ApiError`).

### Phase 5: shared components

Move UI used by two or more screens into `components/<group>/`. Remove any feature or screen import from them: data comes through props.

### Phase 6: screens

One folder per route, split into `.tsx`, `.styles.ts`, `.data.ts` and `index.ts`. Replace inline fetch and logic with feature hooks or `useFocusQuery(service)`. Use `LoadingState`, `ErrorNotice` and `Notice` for every loading and error state. Remove every import of another screen.

### Phase 7: navigation and entry

All routes in `navigation/AppNavigator.tsx` and typed in `types/navigation.types.ts`. `App.tsx` only loads fonts, mounts providers and renders the navigator.

### Phase 8: document and guard

1. Write `docs/PROJECT_STRUCTURE.md`: the tree, the request flow, a "where new code goes" table, and one worked example of adding a feature.
2. Write `AGENTS.md` (and a `CLAUDE.md` containing `@AGENTS.md`) with the short version of the rules, so future AI work keeps the structure.
3. Optional, ask me first: a `scripts/check-structure` script that runs the checks in section 10 and fails CI on a new violation.

## 10. Checks: run after every phase, and all of them at the end

From the app root:

```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```

Structure checks (each command should print nothing):

```bash
# fetch only in lib/http
grep -rnE "(^|[^.[:alnum:]_])fetch\(" src --include=*.ts --include=*.tsx | grep -v "^src/lib/http/"
# WebSocket only in lib/realtime
grep -rn "new WebSocket(" src | grep -v "^src/lib/realtime/"
# process.env only in config/env.ts
grep -rn "process\.env" src App.tsx | grep -v "^src/config/env.ts"
# no raw colours or font sizes outside theme
grep -rnE "['\"\`]#[0-9a-fA-F]{3,8}['\"\`]|['\"\`](rgba?|hsla?)\(" src | grep -v "^src/theme/"
grep -rnE "fontSize:[[:space:]]*[0-9]" src | grep -v "^src/theme/"
# a screen never imports another screen
grep -rnE "from '\.\./[^.]" src/screens
# only navigation imports screens
grep -rnE "from '[^']*/screens/" src | grep -vE "^src/(navigation|screens)/"
# components never import features or screens
grep -rnE "from '[^']*/(features|screens)/" src/components
# lib never imports app code
grep -rnE "from '[^']*/(features|screens|components|navigation)/" src/lib
# no React in services
grep -rnE "from 'react'" src/features/*/services
# no files directly in src/
find src -maxdepth 1 -type f
```

Then:

1. Start the app (`npx expo start`) and open every screen on at least one platform. If you can, take a screenshot of each screen before Phase 2 and after Phase 7 and compare them.
2. Report plainly: what moved, which checks you ran and what they printed, any exception you left in place and why, and anything you could not verify.
