"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  deleteMe,
  getMyTrips,
  logoutAuth,
  refreshAuthToken,
  saveMyTrip,
  setAccessTokenProvider,
  setTokenRefresher,
  type AuthTokensResponse,
  type UserProfile,
} from "@/lib/api";
import {
  listSavedTripsOffline,
  setSavedTripsOffline,
  type SavedTripEntry,
} from "@/lib/offline";

const REFRESH_TOKEN_KEY = "gantavya_refresh_token";

let memoryAccessToken: string | null = null;
let pendingRefresh: Promise<string | null> | null = null;

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  applyAuthTokens: (tokens: AuthTokensResponse) => Promise<void>;
  setUser: (user: UserProfile | null) => void;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function mergeSavedTrips(): Promise<void> {
  try {
    const [localTrips, serverRes] = await Promise.all([
      listSavedTripsOffline(),
      getMyTrips(),
    ]);
    const byHash = new Map<string, SavedTripEntry>();
    for (const st of serverRes.trips) {
      byHash.set(st.snapshot_hash, {
        snapshotHash: st.snapshot_hash,
        savedAt: st.created_at,
        journey: st.journey,
        serverId: st.id,
      });
    }
    for (const lt of localTrips) {
      if (!byHash.has(lt.snapshotHash)) {
        try {
          const uploaded = await saveMyTrip(lt.journey, lt.snapshotHash);
          byHash.set(lt.snapshotHash, {
            snapshotHash: uploaded.snapshot_hash,
            savedAt: uploaded.created_at,
            journey: uploaded.journey,
            serverId: uploaded.id,
          });
        } catch {
          byHash.set(lt.snapshotHash, lt);
        }
      }
    }
    await setSavedTripsOffline(Array.from(byHash.values()));
  } catch {
    // offline or transient failure
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const performRefresh = useCallback(async (): Promise<string | null> => {
    if (pendingRefresh) return pendingRefresh;
    pendingRefresh = (async () => {
      if (typeof window === "undefined") return null;
      const storedRefresh = window.localStorage.getItem(REFRESH_TOKEN_KEY);
      if (!storedRefresh) return null;
      try {
        const res = await refreshAuthToken(storedRefresh);
        memoryAccessToken = res.access_token;
        window.localStorage.setItem(REFRESH_TOKEN_KEY, res.refresh_token);
        setUser(res.user);
        return res.access_token;
      } catch {
        memoryAccessToken = null;
        window.localStorage.removeItem(REFRESH_TOKEN_KEY);
        setUser(null);
        return null;
      } finally {
        pendingRefresh = null;
      }
    })();
    return pendingRefresh;
  }, []);

  useEffect(() => {
    setAccessTokenProvider(() => memoryAccessToken);
    setTokenRefresher(performRefresh);
    performRefresh().finally(() => setLoading(false));
    return () => {
      setAccessTokenProvider(null);
      setTokenRefresher(null);
    };
  }, [performRefresh]);

  const applyAuthTokens = useCallback(async (tokens: AuthTokensResponse) => {
    memoryAccessToken = tokens.access_token;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
    }
    setUser(tokens.user);
    await mergeSavedTrips();
  }, []);

  const logout = useCallback(async () => {
    const storedRefresh =
      typeof window !== "undefined" ? window.localStorage.getItem(REFRESH_TOKEN_KEY) : null;
    memoryAccessToken = null;
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
    setUser(null);
    if (storedRefresh) {
      await logoutAuth(storedRefresh).catch(() => null);
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    await deleteMe();
    memoryAccessToken = null;
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
    await setSavedTripsOffline([]);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, applyAuthTokens, setUser, logout, deleteAccount }),
    [user, loading, applyAuthTokens, logout, deleteAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
