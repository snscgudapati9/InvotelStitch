import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { supabase } from "../supabaseClient";
import { normalizeRoleResolution } from "./roleResolution";

const AuthContext = createContext(null);

const EMPTY_STATE = {
  session: null,
  user: null,
  authStatus: "loading",
  role: null,
  departmentId: null,
};

export function AuthProvider({ children, resolveRole }) {
  const [auth, setAuth] = useState(EMPTY_STATE);
  const revision = useRef(0);
  const mounted = useRef(false);

  const applySession = useCallback(async (session) => {
    const currentRevision = ++revision.current;

    if (!session?.user?.id) {
      setAuth({
        session: null,
        user: null,
        authStatus: "signed_out",
        role: null,
        departmentId: null,
      });
      return;
    }

    setAuth({
      session,
      user: session.user,
      authStatus: "resolving_role",
      role: null,
      departmentId: null,
    });

    if (typeof resolveRole !== "function") {
      setAuth({
        session,
        user: session.user,
        authStatus: "verification_error",
        role: null,
        departmentId: null,
      });
      return;
    }

    try {
      // Resolver must query trusted server-side role records; never pass browser role claims.
      const result = await resolveRole(session.user);
      if (!mounted.current || currentRevision !== revision.current) return;
      const trusted = normalizeRoleResolution(result);
      setAuth({
        session,
        user: session.user,
        authStatus: trusted.status,
        role: trusted.role,
        departmentId: trusted.departmentId,
      });
    } catch {
      if (!mounted.current || currentRevision !== revision.current) return;
      setAuth({
        session,
        user: session.user,
        authStatus: "verification_error",
        role: null,
        departmentId: null,
      });
    }
  }, [resolveRole]);

  useEffect(() => {
    mounted.current = true;
    let active = true;

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // Defer async work outside the Supabase auth callback.
      Promise.resolve().then(() => {
        if (active) void applySession(session);
      });
    });

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          revision.current += 1;
          setAuth({ ...EMPTY_STATE, authStatus: "verification_error" });
          return;
        }
        void applySession(data?.session ?? null);
      })
      .catch(() => {
        if (active) {
          revision.current += 1;
          setAuth({ ...EMPTY_STATE, authStatus: "verification_error" });
        }
      });

    return () => {
      active = false;
      mounted.current = false;
      revision.current += 1;
      listener?.subscription?.unsubscribe();
    };
  }, [applySession]);

  const signOut = useCallback(async () => {
    revision.current += 1;
    setAuth({ ...EMPTY_STATE, authStatus: "loading" });
    const { error } = await supabase.auth.signOut();
    if (error) {
      setAuth({ ...EMPTY_STATE, authStatus: "verification_error" });
      throw error;
    }
  }, []);

  const refreshRole = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      setAuth({ ...EMPTY_STATE, authStatus: "verification_error" });
      throw error;
    }
    await applySession(data?.session ?? null);
  }, [applySession]);

  const value = useMemo(() => ({
    ...auth,
    signOut,
    refreshRole,
  }), [auth, signOut, refreshRole]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
