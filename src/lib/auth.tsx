import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isParishAssignment } from '@/constants/church-roles';
import type { AppUser, Role } from '@/lib/data/types';
import { hasSupabaseConfig, supabase } from '@/lib/supabase';

const STORAGE_KEY = 'church-app/local-user';

/** Supabase 가 돌려주는 영어 오류를 알아보기 쉬운 말로 바꿔 줍니다. */
function translateAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return '이메일 또는 비밀번호가 맞지 않습니다.';
  if (/email not confirmed/i.test(message)) return '가입 확인 메일의 링크를 먼저 눌러 주세요.';
  if (/user already registered/i.test(message)) return '이미 가입된 이메일입니다. 로그인해 주세요.';
  if (/password should be at least/i.test(message)) return '비밀번호는 6자 이상이어야 합니다.';
  if (/unable to validate email/i.test(message)) return '이메일 주소를 다시 확인해 주세요.';
  if (/rate limit|too many/i.test(message)) return '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.';
  return message;
}

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  isAdmin: boolean;
  /** 교구 교역자(본인 교구만 열람) 여부. 교구가 지정돼 있어야 유효합니다. */
  isParishAdmin: boolean;
  /** 이번 실행에서 '손님으로 둘러보기'를 선택했는지 (저장하지 않아 앱을 다시 열면 초기화됩니다). */
  guestAck: boolean;
  /** 손님으로 둘러보기를 선택합니다(이번 세션에만 유지). */
  chooseGuest: () => Promise<void>;
  /** 샘플 모드: 이름과 역할만으로 로그인. Supabase 모드: 이메일/비밀번호 로그인. */
  signIn: (params: { name?: string; role?: Role; email?: string; password?: string }) => Promise<void>;
  /** 가입 결과. 확인 메일을 눌러야 하는 경우 needsEmailConfirmation 이 true 입니다. */
  signUp: (params: {
    name: string;
    email: string;
    password: string;
    position?: string;
    parish?: string;
  }) => Promise<{ needsEmailConfirmation: boolean }>;
  /** 내 프로필(이름·생년월일·직분·교구·소속) 수정. */
  updateProfile: (
    patch: Partial<Pick<AppUser, 'name' | 'birthDate' | 'birthCalendar' | 'position' | 'parish' | 'affiliation'>>,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  /** 본인 계정과 관련 데이터를 영구히 삭제합니다. (복구 불가) */
  deleteAccount: () => Promise<void>;
  /** 비밀번호 재설정 메일을 보냅니다. (메일의 링크를 누르면 새 비밀번호 설정 화면으로 이동) */
  requestPasswordReset: (email: string) => Promise<void>;
  /** 재설정 링크로 들어온 상태에서 새 비밀번호를 저장합니다. */
  updatePassword: (newPassword: string) => Promise<void>;
  /** 재설정 메일 링크로 들어와 '새 비밀번호 설정'이 필요한 상태인지 여부. */
  recovering: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function loadSupabaseUser(): Promise<AppUser | null> {
  if (!supabase) return null;
  // 자동 로그인: 저장된 세션을 먼저 사용합니다. getSession() 은 기기에 저장된 세션을 읽고
  // (필요하면 조용히 갱신) 네트워크가 느리거나 끊겨도 로그인이 유지되게 합니다.
  // getUser() 는 매번 서버 검증(네트워크)을 해 느리거나 오프라인일 때 로그인이 풀린 것처럼 보였습니다.
  const { data } = await supabase.auth.getSession();
  const authUser = data.session?.user ?? null;
  if (!authUser) return null;

  // 역할·프로필 항목은 profiles 테이블에서 읽습니다. 행이 없으면 일반 성도로 처리합니다.
  // 선택 항목(생년월일·직분·소속) 마이그레이션 전이라도 로그인이 깨지지 않도록,
  // 확장 컬럼 조회가 실패하면 기본 컬럼만 다시 읽습니다.
  const ext = await supabase
    .from('profiles')
    .select('name, role, birth_date, birth_calendar, position, parish, affiliation, parish_admin, assignments')
    .eq('id', authUser.id)
    .maybeSingle();
  let profile = ext.data as Record<string, string | null> | null;
  if (ext.error) {
    const base = await supabase.from('profiles').select('name, role').eq('id', authUser.id).maybeSingle();
    profile = base.data as Record<string, string | null> | null;
  }

  return {
    id: authUser.id,
    email: authUser.email ?? undefined,
    name: profile?.name ?? authUser.email?.split('@')[0] ?? '성도',
    role: (profile?.role as Role) ?? 'member',
    birthDate: profile?.birth_date ?? undefined,
    birthCalendar: (profile?.birth_calendar as AppUser['birthCalendar']) ?? undefined,
    position: profile?.position ?? undefined,
    parish: profile?.parish ?? undefined,
    affiliation: profile?.affiliation ?? undefined,
    parishAdmin: Boolean((profile as Record<string, unknown> | null)?.parish_admin),
    assignments: Array.isArray((profile as Record<string, unknown> | null)?.assignments)
      ? ((profile as Record<string, unknown>).assignments as string[])
      : [],
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  // 저장하지 않는 세션 값 — 앱을 새로 열면 false 로 시작해 표어 시작 화면이 다시 뜹니다.
  const [guestAck, setGuestAck] = useState(false);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        if (hasSupabaseConfig && supabase) {
          const current = await loadSupabaseUser();
          if (active) setUser(current);
        } else {
          const stored = await AsyncStorage.getItem(STORAGE_KEY);
          if (active && stored) setUser(JSON.parse(stored) as AppUser);
        }
      } catch {
        // 로그인 정보를 못 읽어도 앱은 비로그인 상태로 계속 동작합니다.
      } finally {
        if (active) setLoading(false);
      }
    })();

    const subscription = supabase?.auth.onAuthStateChange((event) => {
      // 비밀번호 재설정 메일의 링크로 들어오면 'PASSWORD_RECOVERY' 가 발생합니다.
      // 이때는 바로 앱으로 보내지 말고 '새 비밀번호 설정' 화면을 띄웁니다.
      if (event === 'PASSWORD_RECOVERY' && active) setRecovering(true);
      loadSupabaseUser().then((next) => {
        if (active) setUser(next);
      });
    });

    return () => {
      active = false;
      subscription?.data.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback<AuthContextValue['signIn']>(async ({ name, role, email, password }) => {
    if (hasSupabaseConfig && supabase) {
      if (!email || !password) throw new Error('이메일과 비밀번호를 입력해 주세요.');
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(translateAuthError(error.message));
      setUser(await loadSupabaseUser());
      return;
    }

    const localUser: AppUser = {
      id: `local-${Date.now()}`,
      name: name?.trim() || '성도',
      role: role ?? 'member',
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(localUser));
    setUser(localUser);
  }, []);

  const signUp = useCallback<AuthContextValue['signUp']>(async ({ name, email, password, position, parish }) => {
    if (!hasSupabaseConfig || !supabase) {
      throw new Error('샘플 모드에서는 가입 없이 바로 시작할 수 있습니다.');
    }
    // 가입 메타데이터에 직분·교구를 함께 담아 둡니다. (확인 메일 후 프로필 생성 시에도 유지)
    const meta: Record<string, string> = { name };
    if (position) meta.position = position;
    if (parish) meta.parish = parish;
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: meta },
    });
    if (error) throw new Error(translateAuthError(error.message));

    // 확인 메일을 켜 둔 경우에는 아직 로그인 상태가 아닙니다.
    if (!data.session) {
      return { needsEmailConfirmation: true };
    }

    await supabase
      .from('profiles')
      .upsert({ id: data.user!.id, name, role: 'member', position: position ?? null, parish: parish ?? null });
    setUser(await loadSupabaseUser());
    return { needsEmailConfirmation: false };
  }, []);

  const chooseGuest = useCallback(async () => {
    setGuestAck(true);
  }, []);

  const updateProfile = useCallback<AuthContextValue['updateProfile']>(async (patch) => {
    if (hasSupabaseConfig && supabase) {
      const { data: auth } = await supabase.auth.getUser();
      const id = auth.user?.id;
      if (!id) throw new Error('로그인이 필요합니다.');
      // camelCase → DB 컬럼(snake_case) 로 변환. undefined 항목은 보내지 않습니다.
      const row: Record<string, string> = { id };
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.birthDate !== undefined) row.birth_date = patch.birthDate;
      if (patch.birthCalendar !== undefined) row.birth_calendar = patch.birthCalendar;
      if (patch.position !== undefined) row.position = patch.position;
      if (patch.parish !== undefined) row.parish = patch.parish;
      if (patch.affiliation !== undefined) row.affiliation = patch.affiliation;
      const { error } = await supabase.from('profiles').upsert(row);
      if (error) throw new Error(error.message);
      setUser(await loadSupabaseUser());
      return;
    }
    // 샘플 모드: 로컬 저장 사용자에 병합합니다.
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const requestPasswordReset = useCallback<AuthContextValue['requestPasswordReset']>(async (email) => {
    if (!hasSupabaseConfig || !supabase) {
      throw new Error('샘플 모드에서는 비밀번호 재설정이 없습니다.');
    }
    const addr = email.trim();
    if (!addr) throw new Error('이메일을 입력해 주세요.');
    // redirectTo 를 생략하면 Supabase 에 설정된 Site URL(앱 주소)로 돌아옵니다.
    const { error } = await supabase.auth.resetPasswordForEmail(addr);
    if (error) throw new Error(translateAuthError(error.message));
  }, []);

  const updatePassword = useCallback<AuthContextValue['updatePassword']>(async (newPassword) => {
    if (!hasSupabaseConfig || !supabase) {
      throw new Error('샘플 모드에서는 비밀번호 변경이 없습니다.');
    }
    if (!newPassword || newPassword.length < 6) throw new Error('비밀번호는 6자 이상이어야 합니다.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(translateAuthError(error.message));
    setRecovering(false);
    setUser(await loadSupabaseUser());
  }, []);

  const signOut = useCallback(async () => {
    if (hasSupabaseConfig && supabase) {
      await supabase.auth.signOut();
    } else {
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
    // 로그아웃하면 손님 선택도 초기화해 시작 화면이 다시 뜨게 합니다.
    setGuestAck(false);
    setRecovering(false);
    setUser(null);
  }, []);

  const deleteAccount = useCallback(async () => {
    if (hasSupabaseConfig && supabase) {
      // 서버 함수가 호출자 본인의 계정만 삭제합니다. (연쇄로 기도 기록·기도제목 등도 삭제)
      const { data, error } = await supabase.functions.invoke('delete-account');
      if (error) throw new Error(error.message);
      const res = data as { ok?: boolean; error?: string } | null;
      if (!res?.ok) throw new Error(res?.error ?? '계정을 삭제하지 못했습니다.');
      // 계정이 사라졌으니 로컬 세션도 정리합니다. (이미 무효가 되어 실패해도 무시)
      try {
        await supabase.auth.signOut();
      } catch {
        /* 무시 */
      }
    } else {
      // 샘플 모드: 이 기기에 저장된 사용자만 지웁니다.
      await AsyncStorage.removeItem(STORAGE_KEY);
    }
    setGuestAck(false);
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAdmin: user?.role === 'admin',
      isParishAdmin: !!user && Array.isArray(user.assignments) && user.assignments.some(isParishAssignment),
      guestAck,
      chooseGuest,
      signIn,
      signUp,
      updateProfile,
      signOut,
      deleteAccount,
      requestPasswordReset,
      updatePassword,
      recovering,
    }),
    [user, loading, guestAck, recovering, chooseGuest, signIn, signUp, updateProfile, signOut, deleteAccount, requestPasswordReset, updatePassword],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 는 AuthProvider 안에서만 사용할 수 있습니다.');
  return context;
}
