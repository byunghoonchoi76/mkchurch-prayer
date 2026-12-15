/**
 * 회원가입·내 정보에서 고르는 교구·직분 목록.
 * 교회 실정에 맞게 이 목록만 고치면 앱 전체(가입·프로필)에 반영됩니다.
 */

/** 교구에 속하지 않는 담임목사·교역자 그룹. '돌봄이 필요한 성도' 명단에서는 제외합니다. */
export const MINISTER_PARISH = '교역자';

/** 교구 목록 — 1~6교구 + 청년교구 + 교역자(교구에 속하지 않는 담임목사·교역자) + 미정 */
export const PARISH_OPTIONS = ['1교구', '2교구', '3교구', '4교구', '5교구', '6교구', '청년교구', '교역자', '미정'] as const;

/** 직분 목록 — 성도·집사·권사·안수집사·장로·전도사·목사·사모 */
export const POSITION_OPTIONS = ['성도', '집사', '권사', '안수집사', '장로', '전도사', '목사', '사모'] as const;

/**
 * 교역자의 '담당' — 교구 담당(1~6·청년교구)과 부서 담당(교육부·시니어·미디어·찬양/예배)으로 나뉩니다.
 * 한 교역자가 여러 담당을 가질 수 있습니다(중첩). 교구 담당만 해당 교구 현황 열람 권한이 생기고,
 * 부서 담당은 목록에서 구분 라벨로만 표시됩니다.
 */
export const ASSIGNABLE_PARISHES = ['1교구', '2교구', '3교구', '4교구', '5교구', '6교구', '청년교구'] as const;

/** 부서 담당 목록 — 필요하면 이 배열만 고치면 담당 선택지에 바로 반영됩니다. */
export const DEPARTMENT_OPTIONS = [
  '유아부',
  '유치부',
  '소년부',
  '초등부',
  '중등부',
  '고등부',
  '시니어',
  '미디어',
  '찬양/예배',
  '새가족부',
  '선교부',
] as const;

/** 담당으로 지정할 수 있는 전체 선택지(교구 + 부서). */
export const ASSIGNMENT_OPTIONS = [...ASSIGNABLE_PARISHES, ...DEPARTMENT_OPTIONS] as const;

/** 주어진 담당 값이 '교구 담당'인지(열람 권한이 생기는지) 여부. */
export function isParishAssignment(value: string): boolean {
  return (ASSIGNABLE_PARISHES as readonly string[]).includes(value);
}
