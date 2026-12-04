import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/lib/auth';
import { isAndroidApp, isNativeNotify, nativeRequest, postToNative } from '@/lib/native-bridge';
import { hasSupabaseConfig, supabase } from '@/lib/supabase';

/**
 * 기도 알림(웹 푸시).
 * - 사용자가 요일·시간을 정하면 이 기기의 구독 정보를 Supabase(push_subscriptions)에 저장합니다.
 * - 한 기기(사람)당 최대 3개의 알림을 서로 다른 요일·시간으로 설정할 수 있습니다(slot 0·1·2).
 * - 서버(send-reminders 함수)가 매분 확인해, 지정한 요일·시간에 이 기기로 푸시를 보냅니다.
 * - 웹에서만 동작합니다. (앱을 홈 화면에 추가하면 더 안정적으로 옵니다.)
 */

// VAPID 공개키 — 비밀이 아니며 앱에 넣어도 됩니다. (개인키는 Supabase 시크릿에만 둡니다.)
export const VAPID_PUBLIC_KEY = 'BPKaSQlaWOw4kO6oT5PMbWKeLK2AjYaA25wuA4t1O1asLehbbvvcAMI0auV9jy16VtOCV-31wb3QeUM43x_hRS0';

/** 한 사람이 설정할 수 있는 알림 최대 개수 */
export const MAX_REMINDERS = 3;

/** 알림 한 개의 설정 (요일·시간) */
export interface ReminderItem {
  slot: number; // 0·1·2
  days: number[]; // 0(일)~6(토)
  hour: number;
  minute: number;
}

/** push_get_slots RPC 가 돌려주는 한 행(암호키는 제외). */
interface PushSlotRow {
  slot: number;
  days: number[];
  time_hhmm: string;
  enabled: boolean;
}

export interface ReminderState {
  supported: boolean;
  reason?: string;
  permission: NotificationPermission | 'unsupported';
  /** 알림이 켜져 있는지(이 기기에서) */
  enabled: boolean;
  /** 설정된 알림 목록 (최대 3개) */
  items: ReminderItem[];
}

const DEFAULT_ITEM: Omit<ReminderItem, 'slot'> = { days: [0, 3], hour: 21, minute: 0 };

const DEFAULT_STATE: ReminderState = {
  supported: false,
  permission: 'unsupported',
  enabled: false,
  items: [{ slot: 0, ...DEFAULT_ITEM }],
};

function basePath(): string {
  if (typeof location === 'undefined') return '';
  return location.pathname.startsWith('/mkchurch-prayer') ? '/mkchurch-prayer' : '';
}

export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
  return arr;
}

function isSupported(): boolean {
  // iOS 앱(WebView)은 웹푸시가 안 되지만, 네이티브 로컬 알림으로 지원합니다.
  if (isNativeNotify()) return true;
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** 알림 권한이 막혔을 때, 지금 기기에 맞는 "허용하는 방법" 안내 문구. */
export function permissionHelpText(): string {
  if (isNativeNotify()) {
    return '알림 권한이 꺼져 있어요. 아이폰 설정 > 목양교회 기도 > 알림에서 허용해 주세요.';
  }
  if (isAndroidApp()) {
    return '알림 권한이 꺼져 있어요. 휴대폰 설정 > 앱 > 목양교회 기도 > 알림에서 켜 주세요. (앱 아이콘을 길게 눌러 ‘앱 정보 > 알림’에서도 켤 수 있어요.)';
  }
  return '알림 권한이 꺼져 있어요. 브라우저 주소창의 자물쇠(사이트 설정)에서 알림을 허용해 주세요.';
}

// ── 네이티브(iOS 앱) 로컬 알림 ─────────────────────────────────────
/** 네이티브 알림에 쓸 문구 (웹 푸시 메시지와 동일 톤). */
const NATIVE_MSG = { title: '기도할 시간이에요 🙏', body: '오늘도 기도로 하나님과 만나요.' };
/** 네이티브 알림 설정을 이 기기에 저장하는 키. (서버 없이 기기별로 유지) */
const NATIVE_STORE_KEY = 'church-app/native-reminders';

async function loadNativeReminders(): Promise<{ items: ReminderItem[]; enabled: boolean } | null> {
  try {
    const raw = await AsyncStorage.getItem(NATIVE_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { items?: ReminderItem[]; enabled?: boolean };
    if (!Array.isArray(parsed.items)) return null;
    return { items: parsed.items, enabled: !!parsed.enabled };
  } catch {
    return null;
  }
}

async function saveNativeReminders(items: ReminderItem[], enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(NATIVE_STORE_KEY, JSON.stringify({ items, enabled }));
  } catch {
    /* 저장 실패는 무시(다음 저장에서 반영) */
  }
}

async function getRegistration(): Promise<ServiceWorkerRegistration> {
  const url = `${basePath()}/sw.js`;
  const scope = `${basePath()}/`;
  const existing = await navigator.serviceWorker.getRegistration(scope);
  const reg = existing ?? (await navigator.serviceWorker.register(url, { scope }));
  await navigator.serviceWorker.ready;
  return reg;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * 이 기기가 푸시를 받을 수 있도록 구독을 보장합니다(소통방 알림 등에서 사용).
 * - 권한을 요청하고 구독을 만든 뒤, 없으면 '수신용' 기본 구독 행을 만듭니다(기도 리마인더는 off).
 * - 이미 구독 행이 있으면 user_id 만 채워 그룹 알림 대상 매칭이 되게 합니다.
 */
export async function ensurePushSubscription(userId: string | null): Promise<{ ok: boolean; reason?: string }> {
  if (!isSupported()) return { ok: false, reason: '이 브라우저·기기에서는 알림을 지원하지 않습니다.' };
  if (!hasSupabaseConfig || !supabase) return { ok: false, reason: '알림을 저장할 서버가 연결되어 있지 않습니다.' };
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: '알림 권한이 허용되지 않았습니다. 브라우저 설정에서 알림을 허용해 주세요.' };
  try {
    const reg = await getRegistration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
      }));
    const json = sub.toJSON();
    const { data } = await supabase.rpc('push_get_slots', { p_endpoint: sub.endpoint });
    if (!data || data.length === 0) {
      await supabase.rpc('push_upsert', {
        p_endpoint: sub.endpoint,
        p_slot: 0,
        p_p256dh: json.keys?.p256dh,
        p_auth: json.keys?.auth,
        p_days: [],
        p_time_hhmm: '21:00',
        p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        p_enabled: false, // 리마인더는 끈 상태 — 소통방 등 대상 알림에만 사용
      });
    } else if (userId) {
      // 로그아웃 상태에서 만든 구독이면 로그인한 본인 user_id 를 채워 둡니다.
      await supabase.rpc('push_claim', { p_endpoint: sub.endpoint });
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : '알림 구독을 만들지 못했습니다.' };
  }
}

/** 이미 있는 slot 을 피해 다음 빈 slot(0·1·2)을 고릅니다. */
function nextSlot(items: ReminderItem[]): number {
  for (let i = 0; i < MAX_REMINDERS; i += 1) {
    if (!items.some((it) => it.slot === i)) return i;
  }
  return items.length; // 이론상 도달하지 않음
}

/** 기도 알림 설정 훅 (웹 전용). */
export function useReminders() {
  const { user } = useAuth();
  const [state, setState] = useState<ReminderState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // 초기: 지원 여부 + 이 기기의 기존 구독 설정(여러 slot)을 불러옵니다.
  useEffect(() => {
    let active = true;
    (async () => {
      // iOS 앱(네이티브): 저장해 둔 설정을 불러오고, 네이티브 알림으로 지원합니다.
      if (isNativeNotify()) {
        const saved = await loadNativeReminders();
        if (active) {
          setState((s) => ({
            ...s,
            supported: true,
            permission: 'default',
            items: saved?.items && saved.items.length ? saved.items : s.items,
            enabled: saved?.enabled ?? false,
          }));
          setLoading(false);
        }
        return;
      }
      if (!isSupported()) {
        if (active) {
          setState((s) => ({ ...s, supported: false, reason: '이 브라우저·기기에서는 알림을 지원하지 않습니다.' }));
          setLoading(false);
        }
        return;
      }
      if (!hasSupabaseConfig || !supabase) {
        if (active) {
          setState((s) => ({ ...s, supported: false, reason: '알림을 저장할 서버(Supabase)가 연결되어 있지 않습니다.' }));
          setLoading(false);
        }
        return;
      }
      const permission = Notification.permission;
      let loaded: Partial<ReminderState> = {};
      try {
        const reg = await navigator.serviceWorker.getRegistration(`${basePath()}/`);
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const { data } = await supabase.rpc('push_get_slots', { p_endpoint: sub.endpoint });
          const rows = (data ?? []) as PushSlotRow[];
          if (rows.length > 0) {
            const items: ReminderItem[] = rows.slice(0, MAX_REMINDERS).map((row, i) => {
              const [h, m] = String(row.time_hhmm ?? '21:00').split(':').map((x) => parseInt(x, 10));
              return {
                slot: typeof row.slot === 'number' ? row.slot : i,
                days: Array.isArray(row.days) ? row.days : DEFAULT_ITEM.days,
                hour: Number.isFinite(h) ? h : 21,
                minute: Number.isFinite(m) ? m : 0,
              };
            });
            loaded = { items, enabled: rows.some((row) => row.enabled) };
          }
        }
      } catch {
        // 불러오기 실패해도 기본값으로 진행합니다.
      }
      if (active) {
        setState((s) => ({ ...s, ...loaded, supported: true, permission }));
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const addItem = useCallback(() => {
    setState((s) => {
      if (s.items.length >= MAX_REMINDERS) return s;
      return { ...s, items: [...s.items, { slot: nextSlot(s.items), ...DEFAULT_ITEM }] };
    });
  }, []);

  /** 알림 한 개 삭제 — 저장돼 있던 것이면 서버에서도 지웁니다. */
  const removeItem = useCallback(async (slot: number) => {
    setState((s) => ({ ...s, items: s.items.filter((it) => it.slot !== slot) }));
    try {
      if (!supabase) return;
      const reg = await navigator.serviceWorker.getRegistration(`${basePath()}/`);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await supabase.rpc('push_delete_slot', { p_endpoint: sub.endpoint, p_slot: slot });
      }
    } catch {
      /* 다음 저장에서 정리됩니다. */
    }
  }, []);

  const setItemDays = useCallback(
    (slot: number, days: number[]) =>
      setState((s) => ({ ...s, items: s.items.map((it) => (it.slot === slot ? { ...it, days } : it)) })),
    [],
  );
  const setItemTime = useCallback(
    (slot: number, hour: number, minute: number) =>
      setState((s) => ({ ...s, items: s.items.map((it) => (it.slot === slot ? { ...it, hour, minute } : it)) })),
    [],
  );

  /** 알림 켜기/저장: 권한 요청 → 구독 → 모든 알림(slot) 저장 */
  const save = useCallback(async () => {
    // iOS 앱: 네이티브 로컬 알림으로 예약합니다. (서버·웹푸시 대신)
    if (isNativeNotify()) {
      setBusy(true);
      setError(undefined);
      try {
        const items = state.items;
        const res = await nativeRequest({
          type: 'rem:set',
          items: items.map((it) => ({ days: it.days, hour: it.hour, minute: it.minute })),
          message: NATIVE_MSG,
        });
        if (res.ok) {
          await saveNativeReminders(items, true);
          setState((s) => ({ ...s, permission: 'granted', enabled: true }));
        } else {
          setError(
            res.timeout
              ? '앱 알림 설정에 응답이 없어요. 앱을 최신 버전으로 업데이트했는지 확인해 주세요.'
              : '알림 권한이 허용되지 않았어요. 아이폰 설정 > 목양교회 기도 > 알림에서 허용해 주세요.',
          );
          setState((s) => ({ ...s, permission: 'denied', enabled: false }));
        }
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!isSupported() || !supabase) return;
    setBusy(true);
    setError(undefined);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState((s) => ({ ...s, permission, enabled: false }));
        setError(permissionHelpText());
        return;
      }
      const reg = await getRegistration();
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as BufferSource,
        }));
      const json = sub.toJSON();
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

      const items = state.items;
      // user_id 는 서버(RPC)에서 로그인한 본인으로 자동 설정됩니다.
      for (const it of items) {
        const { error: upErr } = await supabase.rpc('push_upsert', {
          p_endpoint: sub.endpoint,
          p_slot: it.slot,
          p_p256dh: json.keys?.p256dh,
          p_auth: json.keys?.auth,
          p_days: it.days,
          p_time_hhmm: `${pad2(it.hour)}:${pad2(it.minute)}`,
          p_tz: tz,
          p_enabled: true,
        });
        if (upErr) throw new Error(upErr.message);
      }

      // 화면에서 지운 slot 이 서버에 남아 있으면 제거합니다.
      const keepSlots = items.map((it) => it.slot);
      if (keepSlots.length > 0) {
        await supabase.rpc('push_delete_others', { p_endpoint: sub.endpoint, p_keep: keepSlots });
      }

      setState((s) => ({ ...s, permission, enabled: true }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // 권한 관련(예: "No notification permission...")이면 원시 영문 대신 친절한 안내로.
      setError(/permission/i.test(msg) ? permissionHelpText() : msg || '알림을 저장하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, [state.items, user]);

  /** 테스트 알림 — 이 기기에서 알림 "표시"가 되는지 즉시 확인(서버를 거치지 않음). */
  const testNotify = useCallback(async () => {
    // iOS 앱: 2초 뒤 네이티브 테스트 알림.
    if (isNativeNotify()) {
      setBusy(true);
      setError(undefined);
      try {
        const res = await nativeRequest({ type: 'rem:test' });
        if (res.ok) setState((s) => ({ ...s, permission: 'granted' }));
        else
          setError(
            res.timeout
              ? '앱 알림 설정에 응답이 없어요. 앱을 최신 버전으로 업데이트했는지 확인해 주세요.'
              : '알림 권한이 허용되지 않았어요. 아이폰 설정 > 목양교회 기도 > 알림에서 허용해 주세요.',
          );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!isSupported()) return;
    setBusy(true);
    setError(undefined);
    try {
      let permission = Notification.permission;
      if (permission !== 'granted') {
        permission = await Notification.requestPermission();
      }
      if (permission !== 'granted') {
        setState((s) => ({ ...s, permission }));
        setError(permissionHelpText());
        return;
      }
      const reg = await getRegistration();
      await reg.showNotification('테스트 알림 🙏', {
        body: '이 알림이 보이면 표시는 정상입니다. 이제 실제 알림도 옵니다.',
        icon: `${basePath()}/app-icon.png`,
        badge: `${basePath()}/app-icon.png`,
        tag: 'prayer-test',
        renotify: true,
        requireInteraction: true,
        silent: false, // 소리·진동이 울리도록 명시(무음 아님)
        vibrate: [300, 150, 300, 150, 300],
      } as NotificationOptions);
      setState((s) => ({ ...s, permission }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      // "Failed to execute 'showNotification' ... No notification permission..." 같은
      // 원시 영문 오류 대신, 기기에 맞는 친절한 권한 안내를 보여 줍니다.
      setError(/permission/i.test(msg) ? permissionHelpText() : msg || '테스트 알림을 띄우지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, []);

  /** 알림 끄기 — 모든 slot 을 비활성화합니다(설정은 남겨 둡니다). */
  const disable = useCallback(async () => {
    // iOS 앱: 예약된 네이티브 알림을 모두 취소합니다.
    if (isNativeNotify()) {
      setBusy(true);
      setError(undefined);
      try {
        postToNative({ type: 'rem:disable' });
        await saveNativeReminders(state.items, false);
        setState((s) => ({ ...s, enabled: false }));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!isSupported() || !supabase) return;
    setBusy(true);
    setError(undefined);
    try {
      const reg = await navigator.serviceWorker.getRegistration(`${basePath()}/`);
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await supabase.rpc('push_disable', { p_endpoint: sub.endpoint });
      }
      setState((s) => ({ ...s, enabled: false }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '알림을 끄지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }, [state.items]);

  return { state, loading, busy, error, addItem, removeItem, setItemDays, setItemTime, save, disable, testNotify };
}
