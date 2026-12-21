import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import bnMessages from "@/messages/bn.json";
import enMessages from "@/messages/en.json";

export type AppLocale = "en" | "bn";

type MessageTree = Record<string, unknown>;

const MESSAGES_BY_LOCALE: Record<AppLocale, MessageTree> = {
  en: enMessages as MessageTree,
  bn: bnMessages as MessageTree,
};

const LOCALE_COOKIE = "NEXT_LOCALE";

function readInitialLocale(): AppLocale {
  if (typeof document !== "undefined") {
    const match = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${LOCALE_COOKIE}=`));
    const cookieVal = match?.split("=")[1];
    if (cookieVal === "bn") return "bn";
    if (cookieVal === "en") return "en";
  }
  if (typeof window !== "undefined") {
    try {
      const saved = window.localStorage.getItem("gantavya_locale");
      if (saved === "bn") return "bn";
    } catch {
      // ignore
    }
  }
  return "en";
}

function resolveKey(tree: MessageTree, path: string): string | undefined {
  let cur: unknown = tree;
  for (const part of path.split(".")) {
    if (!cur || typeof cur !== "object" || !(part in cur)) {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === "string" ? cur : undefined;
}

function formatPlural(body: string, count: number): string {
  // Parse branches like "=0 {Direct} =1 {1 transfer} other {# transfers}"
  const branches = new Map<string, string>();
  let idx = 0;
  while (idx < body.length) {
    while (idx < body.length && /\s/.test(body[idx])) idx += 1;
    if (idx >= body.length) break;
    const startKey = idx;
    while (idx < body.length && body[idx] !== "{" && !/\s/.test(body[idx])) idx += 1;
    const selector = body.slice(startKey, idx).trim();
    while (idx < body.length && body[idx] !== "{") idx += 1;
    if (idx >= body.length) break;
    idx += 1; // skip '{'
    let depth = 1;
    const startVal = idx;
    while (idx < body.length && depth > 0) {
      if (body[idx] === "{") depth += 1;
      else if (body[idx] === "}") depth -= 1;
      idx += 1;
    }
    const val = body.slice(startVal, idx - 1);
    branches.set(selector, val);
  }

  const exact = branches.get(`=${count}`);
  const chosen = exact !== undefined ? exact : (branches.get("other") ?? "");
  return chosen.replaceAll("#", String(count));
}

function formatMessage(template: string, values?: Record<string, string | number>): string {
  if (!values) return template;
  let out = "";
  let i = 0;
  while (i < template.length) {
    if (template[i] !== "{") {
      out += template[i];
      i += 1;
      continue;
    }
    let depth = 1;
    const start = i + 1;
    i += 1;
    while (i < template.length && depth > 0) {
      if (template[i] === "{") depth += 1;
      else if (template[i] === "}") depth -= 1;
      i += 1;
    }
    const expr = template.slice(start, i - 1);
    const commaIdx = expr.indexOf(",");
    if (commaIdx === -1) {
      const key = expr.trim();
      out += key in values ? String(values[key]) : `{${expr}}`;
    } else {
      const key = expr.slice(0, commaIdx).trim();
      const rest = expr.slice(commaIdx + 1).trim();
      if (rest.startsWith("plural,")) {
        const pluralBody = rest.slice("plural,".length).trim();
        const count = Number(values[key] ?? 0);
        out += formatPlural(pluralBody, count);
      } else {
        out += key in values ? String(values[key]) : `{${expr}}`;
      }
    }
  }
  return out;
}

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  messages: MessageTree;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  messages: MESSAGES_BY_LOCALE.en,
});

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(readInitialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    if (typeof document !== "undefined") {
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=31536000; SameSite=Lax`;
      document.documentElement.lang = next;
    }
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("gantavya_locale", next);
      } catch {
        // ignore
      }
    }
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      messages: MESSAGES_BY_LOCALE[locale],
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useLocale(): AppLocale {
  return useContext(I18nContext).locale;
}

export function useSetLocale(): (next: AppLocale) => void {
  return useContext(I18nContext).setLocale;
}

export interface Translator {
  (key: string, values?: Record<string, string | number>): string;
  has: (key: string) => boolean;
}

export function useTranslations(namespace?: string): Translator {
  const { messages } = useContext(I18nContext);

  return useMemo(() => {
    const fn = ((key: string, values?: Record<string, string | number>) => {
      const fullKey = namespace ? `${namespace}.${key}` : key;
      const raw =
        resolveKey(messages, fullKey) ??
        resolveKey(MESSAGES_BY_LOCALE.en, fullKey) ??
        fullKey;
      return formatMessage(raw, values);
    }) as Translator;

    fn.has = (key: string) => {
      const fullKey = namespace ? `${namespace}.${key}` : key;
      return (
        resolveKey(messages, fullKey) !== undefined ||
        resolveKey(MESSAGES_BY_LOCALE.en, fullKey) !== undefined
      );
    };

    return fn;
  }, [messages, namespace]);
}
