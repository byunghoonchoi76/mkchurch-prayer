import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * 일정 기간만 뜨는 앱 안내 팝업(공지).
 * - `expiresAt` 이 지나면 코드 수정 없이 자동으로 사라집니다.
 * - 기본 동작: 앱을 새로 열 때마다(세션마다) 한 번 보여 줍니다.
 * - 사용자가 '다시 열지 않기'를 선택하면 그 기기에서 영구히 숨깁니다(AsyncStorage).
 *
 * 2026-12-14 오전, 기도 시간 저장 오류(그날 첫 기도 저장 실패)로 일부 기록이 유실되어,
 * 성도들께 '기도 기록 > 기도 시간 직접 입력'으로 보완하실 수 있음을 안내합니다.
 */
export const NOTICE = {
  id: 'prayer-time-20261214',
  title: '📢 기도 시간 기록 안내',
  message:
    "12월 14일 오전, 일시적인 오류로 기도 시간이 저장되지 않았습니다. 지금은 정상으로 복구되었어요. 그날 기도하신 시간은 '기도 기록 > 기도 시간 직접 입력'에서 더하실 수 있습니다. 불편을 드려 죄송합니다. 🙏",
  // 2026-12-18 00:00 KST 이후 자동 종료 (= 12월 17일까지 표시)
  expiresAt: Date.parse('2026-12-17T15:00:00Z'),
} as const;

/** 아직 표시 기간 안인가요? */
export function isNoticeActive(now: number = Date.now()): boolean {
  return now < NOTICE.expiresAt;
}

const DISMISS_KEY = `church-app/notice-dismissed/${NOTICE.id}`;

/** 이 기기에서 '다시 열지 않기'로 영구히 숨겼는가요? */
export async function isNoticeDismissedForever(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(DISMISS_KEY)) === '1';
  } catch {
    return false;
  }
}

/** 이 기기에서 영구히 숨깁니다. */
export async function dismissNoticeForever(): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISS_KEY, '1');
  } catch {
    /* 저장 실패는 무시 — 다음에 다시 안내됩니다. */
  }
}

// 같은 앱 실행(세션) 중, 사용자가 한 번 닫은 뒤에는 다시 뜨지 않도록 하는 플래그.
// - 플래그는 '표시할 때'가 아니라 '사용자가 닫을 때' 켭니다. (시작 시 화면이 잠깐 두 번
//   마운트되어도 미리 소모되지 않아, 공지가 확실히 한 번은 보이게 됩니다.)
// - 앱을 새로 열면 이 모듈이 다시 평가되어 false 로 돌아가 또 보여 줍니다('열 때마다').
let sessionDismissed = false;
export function isNoticeSessionDismissed(): boolean {
  return sessionDismissed;
}
export function markNoticeSessionDismissed(): void {
  sessionDismissed = true;
}
