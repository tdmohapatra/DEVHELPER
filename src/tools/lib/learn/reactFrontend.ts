import type { Question } from "./types";

export const REACT_FRONTEND_QUESTIONS: Question[] = [
  {
    id: "fe-js-event-loop",
    topic: "react-frontend",
    subtopic: "JavaScript Core",
    level: "intermediate",
    mustKnow: true,
    question: "How do Closures and the JavaScript Event Loop (Microtasks vs Macrotasks) work?",
    answer:
      "A **Closure** lets an inner function retain access to outer lexical variables even after the outer function returns. In the **Event Loop**, synchronous call stack runs to completion, then **Microtasks** (`Promise.then`, `queueMicrotask`, `await` continuations) drain completely **before** the next **Macrotask** (`setTimeout`, DOM events, `requestAnimationFrame`).",
    language: "typescript",
    code: `console.log("1: sync");
setTimeout(() => console.log("4: macrotask"), 0);
Promise.resolve().then(() => console.log("3: microtask"));
console.log("2: sync");
// Output order: 1, 2, 3, 4`,
    useCases: ["Debouncers, event handlers, async UI state sequencing"],
    commonMistakes: ["Stale closures inside `useEffect` or `setInterval` referencing old state values"],
    prosCons: {
      pros: ["Non-blocking single-threaded UI concurrency"],
      cons: ["Infinite microtask loops starve UI rendering"],
    },
    bestPractices: ["Use functional state updates `setCount(c => c + 1)` inside callbacks to avoid stale closures."],
    exercises: ["Write a `debounce(fn, delayMs)` helper using a closure and `clearTimeout`."],
    revisionNotes: ["Sync stack → drain ALL Microtasks (`Promise`) → 1 Macrotask (`setTimeout`) → render."],
    tags: ["javascript", "event-loop", "closures", "async"],
  },
  {
    id: "fe-typescript",
    topic: "react-frontend",
    subtopic: "TypeScript",
    level: "intermediate",
    mustKnow: true,
    question: "How do Discriminated Unions and Type Narrowing make React state bug-free?",
    answer:
      "Instead of separate booleans `{ isLoading, isError, data }` (which allow impossible states like loading AND error simultaneously), **Discriminated Unions** use a literal tag (`status: \"loading\" | \"error\" | \"success\"`) so TypeScript narrows available properties exhaustively in `switch` statements.",
    language: "typescript",
    code: `type AsyncState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "success"; data: T };

function renderPrice(s: AsyncState<number>) {
  switch (s.status) {
    case "success": return \`$\${s.data.toFixed(2)}\`;
    case "error": return s.error;
    default: return "…";
  }
}`,
    useCases: ["API fetch states, Redux/reducer actions, multi-step wizard forms"],
    commonMistakes: ["Overusing `any` or non-null assertions (`!`) instead of `unknown` + type guards"],
    prosCons: {
      pros: ["Compiler enforces exhaustive handling and eliminates undefined runtime crashes"],
      cons: ["Slightly more upfront type modeling"],
    },
    bestPractices: ["Enable `strict: true`, use `unknown` for external JSON, and model UI states with discriminated unions."],
    exercises: ["Model a `FormStatus` union covering `editing`, `submitting`, `submitted`, and `failed`."],
    revisionNotes: ["Discriminated Union = shared literal tag + exhaustive `switch` narrowing."],
    tags: ["typescript", "unions", "type-narrowing", "react"],
  },
  {
    id: "fe-react-fundamentals",
    topic: "react-frontend",
    subtopic: "React Fundamentals",
    level: "basic",
    mustKnow: true,
    question: "How do React Reconciliation, Keys, Props, and Immutability work?",
    answer:
      "React builds a lightweight UI tree (Fiber) from component state and props. When state updates, React diffs the new tree against the previous one. **Props** flow top-down (read-only), **State** is local & must be updated immutably (`[...items, newItem]`), and stable **`key`** props tell React which list item moved rather than recreating DOM nodes.",
    language: "tsx",
    code: `// Always use stable unique IDs as keys — never array index for dynamic lists!
{users.map((u) => (
  <UserRow key={u.id} user={u} onSelect={handleSelect} />
))}`,
    useCases: ["All dynamic React lists, controlled inputs, reusable UI components"],
    commonMistakes: ["Mutating arrays/objects directly (`items.push(x); setItems(items)`)—React skips re-render because reference didn't change", "Using array index as `key` on reorderable/filterable lists"],
    prosCons: {
      pros: ["Declarative UI synced with state automatically"],
      cons: ["Unstable keys or inline state mutations cause subtle UI/input focus bugs"],
    },
    bestPractices: ["Keep state minimal and normalized; derive computed values during render rather than duplicating into extra `useState`."],
    exercises: ["Explain what breaks if you use `key={index}` on a list with checkboxes when an item is deleted from the top."],
    revisionNotes: ["Props = read-only inputs; State = immutable updates; Keys = stable identity across renders."],
    tags: ["react", "reconciliation", "keys", "props", "state"],
  },
  {
    id: "fe-hooks-effect",
    topic: "react-frontend",
    subtopic: "Hooks",
    level: "intermediate",
    mustKnow: true,
    question: "When should you use `useEffect` (and when should you NOT use it)?",
    answer:
      "`useEffect` synchronizes a component with an **external system** (subscriptions, timers, WebSockets, DOM APIs, fetching with cleanup). You do **NOT** need `useEffect` to derive state from props (`const fullName = first + ' ' + last` directly in render) or handle user click events.",
    language: "tsx",
    code: `useEffect(() => {
  const controller = new AbortController();
  fetch(\`/api/users?q=\${encodeURIComponent(query)}\`, { signal: controller.signal })
    .then((r) => r.json())
    .then(setResults)
    .catch((e) => { if (e.name !== "AbortError") setError(e.message); });
  return () => controller.abort(); // prevents race condition on fast typing!
}, [query]);`,
    useCases: ["Event listeners, timers, AbortController fetches, third-party map/editor mounts"],
    commonMistakes: ["Using `useEffect` to sync derived props into state (causes double render)", "Omitting cleanup for subscriptions/fetches (race conditions & leaks)"],
    prosCons: {
      pros: ["Clean lifecycle tie-in with automatic cleanup on dependency change/unmount"],
      cons: ["Overuse leads to tangled render cascades"],
    },
    bestPractices: ["Compute derived data inline or with `useMemo`; always return a cleanup function for timers/listeners/fetches."],
    exercises: ["Replace a `useEffect` that computes `filteredItems` from `items + search` with plain `useMemo`."],
    revisionNotes: ["`useEffect` = sync with external systems + return cleanup. Never use it just to derive values."],
    tags: ["react", "hooks", "useEffect", "abortcontroller"],
  },
  {
    id: "fe-custom-hooks",
    topic: "react-frontend",
    subtopic: "Hooks",
    level: "intermediate",
    question: "How do Custom Hooks reuse stateful logic cleanly across React components?",
    answer:
      "A **Custom Hook** (`useSomething`) is a plain function calling built-in hooks (`useState`, `useEffect`, `useRef`). Each component calling the hook gets its own isolated state, letting you extract debouncing, keyboard shortcuts, localStorage persistence, or fetch logic without wrapper-component nesting.",
    language: "tsx",
    code: `export function useDebounce<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}`,
    useCases: ["`useDebounce`, `useLocalStorage`, `useMediaQuery`, `usePagination`"],
    commonMistakes: ["Calling hooks conditionally (`if (x) useDebounce(...)`)—violates Rules of Hooks"],
    prosCons: {
      pros: ["Composable, testable logic reuse with zero JSX wrapper hell"],
      cons: ["Must follow Rules of Hooks (top-level only)"],
    },
    bestPractices: ["Prefix with `use`, accept clean typed inputs, and clean up side effects inside."],
    exercises: ["Write a `useLocalStorage<T>(key, initial)` hook."],
    revisionNotes: ["Custom hooks share stateful logic, NOT shared state instances (use Zustand/Context for shared state)."],
    tags: ["custom-hooks", "react", "reuse"],
  },
  {
    id: "fe-context-api",
    topic: "react-frontend",
    subtopic: "State Management",
    level: "basic",
    question: "What is React Context API best used for, and why can it hurt performance if misused?",
    answer:
      "**Context** passes values (theme, current user, locale, router) down the tree without prop-drilling. However, **every consumer re-renders** whenever the Provider's `value` object changes identity—making raw Context poor for rapidly changing global state (like typing or mouse coordinates) unless split or replaced with Zustand/Redux.",
    language: "tsx",
    code: `const ThemeCtx = createContext<{ theme: "dark" | "light"; toggle: () => void } | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const value = useMemo(() => ({ theme, toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")) }), [theme]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}`,
    useCases: ["Theme, Auth session, i18n locale, compound component coordination"],
    commonMistakes: ["Passing an un-memoized inline object `value={{ state, dispatch }}` causing every consumer to re-render on parent renders"],
    prosCons: {
      pros: ["Built into React, zero dependencies"],
      cons: ["No selector subscriptions—updates wake all consumers of that Context"],
    },
    bestPractices: ["Memoize `value` with `useMemo`, split state/dispatch contexts, or use Zustand selectors for fast-changing stores."],
    exercises: ["Split a single `AppContext` into `UserContext` and `ThemeContext` to prevent unnecessary re-renders."],
    revisionNotes: ["Context = dependency injection for rare-changing tree data; Zustand/Redux = high-frequency selector state."],
    tags: ["context-api", "react", "state-management"],
  },
  {
    id: "fe-redux-toolkit",
    topic: "react-frontend",
    subtopic: "State Management",
    level: "intermediate",
    mustKnow: true,
    question: "How does Redux Toolkit (`createSlice`, `createAsyncThunk`, RTK Query) simplify Redux?",
    answer:
      "**Redux Toolkit (RTK)** eliminates legacy Redux boilerplate: `configureStore` wires DevTools + thunk middleware; `createSlice` uses **Immer** so you can write mutating syntax (`state.items.push(...)`) safely producing immutable updates; and **RTK Query** provides caching, deduplication, and invalidation tags for APIs.",
    language: "typescript",
    code: `import { createSlice, PayloadAction } from "@reduxjs/toolkit";

const cartSlice = createSlice({
  name: "cart",
  initialState: { items: [] as { id: string; qty: number }[] },
  reducers: {
    addItem(state, action: PayloadAction<string>) {
      const found = state.items.find((i) => i.id === action.payload);
      if (found) found.qty += 1;
      else state.items.push({ id: action.payload, qty: 1 });
    },
  },
});`,
    useCases: ["Large multi-team enterprise apps needing strict action logs, time-travel debugging, or RTK Query caching"],
    commonMistakes: ["Storing server-fetched cache manually in Redux slices when RTK Query or TanStack Query handles loading/caching/refetching automatically"],
    prosCons: {
      pros: ["Predictable unidirectional state, DevTools, Immer immutability, RTK Query"],
      cons: ["Heavier than Zustand for small/medium apps"],
    },
    bestPractices: ["Use RTK Query / TanStack Query for server state and keep client UI state minimal."],
    exercises: ["Define a `createSlice` with `addNotification` and `dismissNotification` reducers."],
    revisionNotes: ["RTK = `configureStore` + `createSlice` (Immer) + RTK Query (server cache)."],
    tags: ["redux-toolkit", "immer", "state-management", "rtk"],
  },
  {
    id: "fe-react-router",
    topic: "react-frontend",
    subtopic: "Routing",
    level: "basic",
    question: "How do React Router nested routes, URL params, and protected route guards work?",
    answer:
      "Modern React Router (`v6/v7`) uses `<Route>` nesting with `<Outlet />` for shared layouts (navbar/sidebar), `useParams()` / `useSearchParams()` for URL state, and wrapper guard components (`<RequireAuth />`) that redirect unauthenticated users with `<Navigate to=\"/login\" replace />`.",
    language: "tsx",
    code: `function RequireAuth({ isAuthenticated }: { isAuthenticated: boolean }) {
  const location = useLocation();
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}`,
    useCases: ["Multi-page SPAs, deep-linked dashboards, auth-gated routes"],
    commonMistakes: ["Checking auth only on the frontend without enforcing JWT/cookie authorization on the backend API"],
    prosCons: {
      pros: ["Shareable bookmarkable URLs, nested layouts, lazy route code-splitting"],
      cons: ["Frontend route guards are UX only—never a security boundary"],
    },
    bestPractices: ["Store shareable filters/tabs in `useSearchParams` and lazy-load heavy route pages with `React.lazy`."],
    exercises: ["Build a `RequireRole` route wrapper accepting `allowedRoles: string[]`."],
    revisionNotes: ["`<Outlet />` renders child route; `useSearchParams` keeps filters in URL."],
    tags: ["react-router", "routing", "protected-routes"],
  },
  {
    id: "fe-api-integration",
    topic: "react-frontend",
    subtopic: "API & Auth",
    level: "intermediate",
    question: "What are best practices for API integration and Frontend Authentication?",
    answer:
      "Centralize HTTP calls in a typed API client module handling base URLs, `AbortController` timeouts, standardized error parsing, and automatic token refresh/401 handling. For web SPAs, prefer **BFF `HttpOnly` cookies** over `localStorage` JWTs to protect tokens against XSS.",
    language: "typescript",
    code: `export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(\`\${API_BASE}\${path}\`, {
    credentials: "include",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(\`HTTP \${res.status}: \${await res.text()}\`);
  return res.json() as Promise<T>;
}`,
    useCases: ["React SPAs talking to .NET/FastAPI backends"],
    commonMistakes: ["Ignoring 401 refresh races (firing 5 parallel refresh calls when 5 requests expire at once—coalesce into one refresh promise!)"],
    prosCons: {
      pros: ["Typed contracts, consistent error handling, single-flight token refresh"],
      cons: ["Requires CORS `AllowCredentials` alignment if API is on a different origin"],
    },
    bestPractices: ["Coalesce concurrent 401 refresh requests into one shared promise and never log tokens."],
    exercises: ["Write a `refreshOnce()` wrapper ensuring multiple 401s share a single `/auth/refresh` call."],
    revisionNotes: ["Coalesce 401 refreshes; prefer HttpOnly BFF cookies; always pass `AbortSignal`."],
    tags: ["api-integration", "auth", "fetch", "typescript"],
  },
  {
    id: "fe-form-validation",
    topic: "react-frontend",
    subtopic: "Forms & Validation",
    level: "intermediate",
    question: "Why combine React Hook Form with Zod for complex React forms?",
    answer:
      "Controlled inputs (`useState` on every keystroke) re-render large forms repeatedly. **React Hook Form (RHF)** tracks inputs via refs (uncontrolled by default) for minimal re-renders, while **Zod** defines a single TypeScript schema that both infers static form types (`z.infer`) and runs fast client-side validation.",
    language: "typescript",
    code: `import { z } from "zod";

export const LoginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(10, "At least 10 characters"),
});
export type LoginForm = z.infer<typeof LoginSchema>;`,
    useCases: ["Multi-step forms, settings pages, database connection forms"],
    commonMistakes: ["Relying solely on frontend Zod validation without re-validating on the backend API"],
    prosCons: {
      pros: ["Single source of truth for TS types + validation rules, minimal re-renders"],
      cons: ["Learning curve for dynamic `useFieldArray`"],
    },
    bestPractices: ["Show inline accessible error messages (`aria-invalid`, `aria-describedby`) and always re-validate on the server."],
    exercises: ["Add a `.refine()` rule to `SignupSchema` checking `password === confirmPassword`."],
    revisionNotes: ["RHF = minimal re-renders; Zod = schema validation + `z.infer` TS types."],
    tags: ["forms", "zod", "react-hook-form", "validation"],
  },
  {
    id: "fe-performance",
    topic: "react-frontend",
    subtopic: "Performance Optimization",
    level: "advanced",
    mustKnow: true,
    question: "How do you diagnose and optimize React rendering and bundle performance?",
    answer:
      "Profile first with **React DevTools Profiler** before optimizing! High-impact wins:\n1. **Code splitting** heavy routes/editors (`React.lazy` + `Suspense`).\n2. **List virtualization** (`@tanstack/react-virtual`) for >500-row tables.\n3. **Colocate state** so typing in a search box doesn't re-render the whole page.\n4. Use `useMemo`/`useCallback`/`React.memo` specifically on expensive trees or memoized children.",
    language: "tsx",
    code: `const HeavyEditor = lazy(() => import("./MonacoWrapper"));
// Only downloaded when the user actually opens the editor tab!`,
    useCases: ["Large data grids (Database Studio), Monaco editors, high-frequency dashboards"],
    commonMistakes: ["Wrapping every trivial `<div>` or primitive callback in `useCallback` (adds memory/comparison cost for zero gain)"],
    prosCons: {
      pros: ["Fast initial startup (DevHelper lazy-loads all 45+ tool screens!) and smooth 60fps scrolling"],
      cons: ["Premature memoization clutters code"],
    },
    bestPractices: ["Lazy-load heavy modules, paginate/virtualize large tables, and colocate fast-changing state."],
    exercises: ["Measure re-renders when typing into a search input and move the input state into a child component."],
    revisionNotes: ["Profile first → Colocate state → Virtualize long lists → `React.lazy` heavy chunks."],
    tags: ["performance", "react-lazy", "memoization", "virtualization"],
  },
  {
    id: "fe-testing",
    topic: "react-frontend",
    subtopic: "Testing",
    level: "intermediate",
    question: "What is React Testing Library's philosophy (`getByRole`, `userEvent`) vs testing internals?",
    answer:
      "**React Testing Library (RTL)** tests components the way users interact with them—querying by accessible roles/labels (`getByRole('button', { name: /save/i })`), typing/clicking via `userEvent`, and asserting visible DOM outcomes rather than internal component state or CSS class names. Pair with **MSW** or `vi.fn()` mocks for network calls.",
    language: "tsx",
    code: `import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

it("submits email when valid", async () => {
  const onSubmit = vi.fn();
  render(<SubscribeForm onSubmit={onSubmit} />);
  await userEvent.type(screen.getByLabelText(/email/i), "dev@example.com");
  await userEvent.click(screen.getByRole("button", { name: /subscribe/i }));
  expect(onSubmit).toHaveBeenCalledWith("dev@example.com");
});`,
    useCases: ["Component integration tests, form validation tests, accessibility checks"],
    commonMistakes: ["Using `container.querySelector('.btn-primary')` or `fireEvent` instead of `getByRole` + `userEvent`"],
    prosCons: {
      pros: ["Refactor-resilient tests that also verify accessibility"],
      cons: ["Requires proper `aria-label` / `<label>` markup (which improves your app anyway!)"],
    },
    bestPractices: ["Query priority: `getByRole` > `getByLabelText` > `getByText` > `getByTestId` (last resort)."],
    exercises: ["Write a Vitest + RTL test for a modal dialog closing on `Escape`."],
    revisionNotes: ["Test user-visible behavior via `getByRole` + `userEvent`, not internal state."],
    tags: ["testing", "react-testing-library", "vitest", "accessibility"],
  },
  {
    id: "fe-component-arch",
    topic: "react-frontend",
    subtopic: "Component Architecture",
    level: "intermediate",
    question: "Compare Compound Components, Composition (`children`), and Presentational/Container patterns.",
    answer:
      "Prefer **Component Composition (`children` / slots)** over rigid boolean prop explosion (`hasHeader`, `showFooter`, `isCompact`). **Compound Components** (`<Tabs><Tabs.List/><Tabs.Panel/></Tabs>`) share implicit state via Context so callers compose flexible layouts cleanly without prop-drilling.",
    language: "tsx",
    code: `// Composition beats 10 boolean configuration props:
<ToolShell title="SQL Studio" actions={<Button>New</Button>}>
  <SqlWorkspace />
</ToolShell>`,
    useCases: ["Design systems, modals, toolbars, tabs, accordions"],
    commonMistakes: ["Creating 'God components' with 25 optional boolean props for every layout variation"],
    prosCons: {
      pros: ["Flexible, readable JSX without prop-drilling"],
      cons: ["Compound components require Context if nesting depth varies"],
    },
    bestPractices: ["Pass JSX slots (`actions`, `children`) and keep pure business logic in `lib/*.ts` unit-testable functions."],
    exercises: ["Refactor a component taking `iconName`, `badgeText`, `footerText` props into slot props."],
    revisionNotes: ["Composition (`children` / slots) prevents boolean-prop explosion; separate pure logic into `lib/`."],
    tags: ["component-architecture", "composition", "react"],
  },
  {
    id: "fe-error-boundaries",
    topic: "react-frontend",
    subtopic: "Resilience",
    level: "basic",
    question: "What do React Error Boundaries catch (and what do they NOT catch)?",
    answer:
      "An **Error Boundary** (`componentDidCatch` / `getDerivedStateFromError` class component) catches rendering, lifecycle, and constructor errors in its child tree and shows a fallback UI instead of a blank white screen. It does **NOT** catch async `fetch` errors, event handler clicks, or errors inside the Error Boundary itself—handle those with `try/catch` and global `unhandledrejection` listeners.",
    language: "tsx",
    code: `<ErrorBoundary key={activeToolId} onReset={() => setView("dashboard")}>
  <ActiveTool />
</ErrorBoundary>`,
    useCases: ["Isolating crashing widgets/tools in multi-tool dashboards like DevHelper"],
    commonMistakes: ["Expecting an Error Boundary to catch `async onClick` exceptions"],
    prosCons: {
      pros: ["Graceful degradation per pane/route"],
      cons: ["Still requires a class component (or `react-error-boundary` wrapper)"],
    },
    bestPractices: ["Wrap independent panes in Error Boundaries with a reset `key` and log errors to telemetry."],
    exercises: ["Explain why changing `key={viewKey}` on `<ErrorBoundary>` resets its crashed state when switching pages."],
    revisionNotes: ["Error Boundaries catch render-phase errors; `try/catch` handles event handlers & async promises."],
    tags: ["error-boundary", "react", "resilience"],
  },
  {
    id: "fe-use-ref-imperative",
    topic: "react-frontend",
    subtopic: "Hooks",
    level: "basic",
    question: "When should you use `useRef` instead of `useState`?",
    answer:
      "Updating `useState` triggers a re-render; mutating `ref.current` does **not**. Use `useRef` for: (1) direct DOM element access (focus input, scroll container, mount Leaflet/Monaco), and (2) mutable instance values that shouldn't trigger re-renders (timer IDs, `AbortController`, previous render values).",
    language: "tsx",
    code: `const abortRef = useRef<AbortController | null>(null);
const startFetch = () => {
  abortRef.current?.abort();
  abortRef.current = new AbortController();
};`,
    useCases: ["DOM focus/scroll, Leaflet/Canvas/Monaco mounts, AbortController & timer handles"],
    commonMistakes: ["Reading or writing `ref.current` during render logic to control JSX output (causes stale UI)"],
    prosCons: {
      pros: ["Zero unnecessary re-renders for mutable imperative handles"],
      cons: ["UI does not automatically update when `ref.current` changes"],
    },
    bestPractices: ["If it affects rendered JSX, use `useState`; if it's an imperative handle or DOM node, use `useRef`."],
    exercises: ["Mount a third-party map instance inside a `useRef<HTMLDivElement>` and destroy it in `useEffect` cleanup."],
    revisionNotes: ["`useState` = reactive UI state; `useRef` = mutable box + DOM handle without re-render."],
    tags: ["useRef", "react", "hooks", "dom"],
  },
  {
    id: "fe-accessibility",
    topic: "react-frontend",
    subtopic: "UI Craft & Accessibility",
    level: "basic",
    question: "What are essential Accessibility (a11y) practices in React UIs?",
    answer:
      "Use semantic HTML first (`<button>`, `<a href>`, `<nav>`, `<main>`, `<label>` instead of clickable `<div>`s), ensure full keyboard navigation (`Tab`, `Enter`, `Escape` on modals), provide `aria-label` on icon-only buttons, preserve visible `:focus-visible` rings, and respect `prefers-reduced-motion`.",
    language: "tsx",
    code: `<button type="button" aria-label="Close modal" onClick={onClose}>
  <X className="size-4" aria-hidden />
</button>`,
    useCases: ["Command palettes, dialogs, toolbars, forms"],
    commonMistakes: ["Attaching `onClick` to `<div className=\"btn\">` (inaccessible to keyboard & screen readers)"],
    prosCons: {
      pros: ["Usable by keyboard power users and assistive tech simultaneously"],
      cons: ["Requires discipline on custom dropdowns/modals"],
    },
    bestPractices: ["Never remove focus outlines without replacing them with `:focus-visible`; use real `<button>` elements."],
    exercises: ["Audit an icon-only button toolbar and ensure every button has `aria-label` and `type=\"button\"`."],
    revisionNotes: ["Semantic `<button>` > `<div onClick>`; `Escape` closes modals; keep `:focus-visible`."],
    tags: ["accessibility", "a11y", "react", "keyboard"],
  },
];
