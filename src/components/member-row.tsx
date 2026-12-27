import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button, Field } from '@/components/ui';
import {
  ASSIGNABLE_PARISHES,
  ASSIGNMENT_OPTIONS,
  DEPARTMENT_OPTIONS,
  PARISH_OPTIONS,
  POSITION_OPTIONS,
  isParishAssignment,
} from '@/constants/church-roles';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { repository } from '@/lib/data';
import type { AppMember } from '@/lib/data/types';
import { formatDate } from '@/lib/format';

/** 담당 배열에서 유효한 값(교구/부서)만 — 그룹값('교역자' 등) 혼입 방어. */
const onlyAssignments = (list?: string[]) =>
  (list ?? []).filter((v) => (ASSIGNMENT_OPTIONS as readonly string[]).includes(v));

/** 어르신이 읽고 입력하기 쉬운 임시 비밀번호 생성 (혼동되는 0/O/1/l/I 제외, 6자리). */
function makeTempPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i += 1) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

/** 성도 한 명 행 — 이름·역할 + 교구·직분·가입일 + 삭제. (관리자 대시보드·명단 공통) */
export function MemberRow({ member, isMe, onDeleted }: { member: AppMember; isMe: boolean; onDeleted: () => void }) {
  const theme = useTheme();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pBusy, setPBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [menuOpen, setMenuOpen] = useState(false);

  // 교구 · 직분 · 가입일 을 한 줄로 (빈 값은 건너뜀)
  const meta = [member.parish, member.position].filter(Boolean).join(' · ');

  const assignments = onlyAssignments(member.assignments);

  const [parishOpen, setParishOpen] = useState(false);
  const chooseParish = async (value: string) => {
    setPBusy(true);
    setError(undefined);
    try {
      await repository.setMemberParish(member.id, value);
      setParishOpen(false);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : '교구를 바꾸지 못했습니다.');
    } finally {
      setPBusy(false);
    }
  };

  const [positionOpen, setPositionOpen] = useState(false);
  const choosePosition = async (value: string) => {
    setPBusy(true);
    setError(undefined);
    try {
      await repository.setMemberPosition(member.id, value);
      setPositionOpen(false);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : '직분을 바꾸지 못했습니다.');
    } finally {
      setPBusy(false);
    }
  };

  // 담당(교구/부서) 다중 선택 — 모달에서 임시로 고른 뒤 한 번에 저장
  const [assignOpen, setAssignOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(assignments);
  const openAssign = () => {
    setDraft(onlyAssignments(member.assignments));
    setError(undefined);
    setAssignOpen(true);
  };
  const toggleDraft = (value: string) => {
    setDraft((cur) => (cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value]));
  };
  const saveAssignments = async () => {
    setPBusy(true);
    setError(undefined);
    try {
      await repository.setMemberAssignments(member.id, draft);
      setAssignOpen(false);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : '담당을 저장하지 못했습니다.');
    } finally {
      setPBusy(false);
    }
  };
  const assignLabel = assignments.length ? assignments.join(' · ') : '없음';

  // 비밀번호 초기화 (관리자가 임시 비밀번호를 정해 재설정)
  const [resetOpen, setResetOpen] = useState(false);
  const [tempPw, setTempPw] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | undefined>();
  const [resetDone, setResetDone] = useState(false);
  const openReset = () => {
    setTempPw(makeTempPassword());
    setResetError(undefined);
    setResetDone(false);
    setResetOpen(true);
  };
  const doReset = async () => {
    const pw = tempPw.trim();
    if (pw.length < 6) {
      setResetError('비밀번호는 6자 이상이어야 합니다.');
      return;
    }
    setResetBusy(true);
    setResetError(undefined);
    try {
      await repository.resetMemberPassword(member.id, pw);
      setResetDone(true);
    } catch (e) {
      setResetError(e instanceof Error ? e.message : '초기화하지 못했습니다.');
    } finally {
      setResetBusy(false);
    }
  };
  const copyTempPw = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) void navigator.clipboard.writeText(tempPw.trim());
    } catch {
      /* 무시 */
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await repository.deleteMember(member.id);
      setConfirm(false);
      onDeleted();
    } catch (e) {
      setError(e instanceof Error ? e.message : '삭제하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.memberRow}>
      <View style={styles.memberInfo}>
        <View style={styles.memberNameRow}>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.flexShrink}>
            {member.name}
          </ThemedText>
          {member.role === 'admin' ? <Badge label="관리자" tone="accent" /> : null}
          {assignments.map((a) => (
            <Badge key={a} label={`${a} 담당`} tone={isParishAssignment(a) ? 'success' : 'primary'} />
          ))}
          {isMe ? <Badge label="나" tone="textSecondary" /> : null}
        </View>
        <ThemedText type="caption" themeColor="textMuted">
          {meta ? `${meta} · ` : ''}
          {formatDate(member.createdAt)} 가입
        </ThemedText>
        {error && !confirm ? (
          <ThemedText type="caption" themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
      </View>

      {isMe ? (
        <ThemedText type="caption" themeColor="textMuted" fixed style={styles.selfHint}>
          본인
        </ThemedText>
      ) : (
        <Pressable
          onPress={() => setMenuOpen(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`${member.name} 관리`}
          style={styles.delBtn}>
          <Ionicons name="ellipsis-horizontal" size={20} color={theme.textMuted} />
        </Pressable>
      )}

      <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.sheetBackdrop} onPress={() => setMenuOpen(false)}>
          <Pressable
            style={[styles.actionSheet, { backgroundColor: theme.card, borderColor: theme.border }]}
            onPress={() => {}}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <ThemedText type="smallBold" style={[styles.center, styles.mb4]}>
              {member.name} 관리
            </ThemedText>

            <Pressable
              style={({ pressed }) => [styles.actionItem, pressed && { backgroundColor: theme.backgroundElement }]}
              onPress={() => {
                setMenuOpen(false);
                setParishOpen(true);
              }}>
              <Ionicons name="location-outline" size={22} color={theme.textSecondary} style={styles.actionIcon} />
              <View style={styles.flex}>
                <ThemedText type="small">교구 지정</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  현재: {member.parish && member.parish.trim() !== '' ? member.parish : '미지정'}
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.actionItem, pressed && { backgroundColor: theme.backgroundElement }]}
              onPress={() => {
                setMenuOpen(false);
                setPositionOpen(true);
              }}>
              <Ionicons name="ribbon-outline" size={22} color={theme.textSecondary} style={styles.actionIcon} />
              <View style={styles.flex}>
                <ThemedText type="small">직분 지정</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  현재: {member.position && member.position.trim() !== '' ? member.position : '미지정'}
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.actionItem, pressed && { backgroundColor: theme.backgroundElement }]}
              onPress={() => {
                setMenuOpen(false);
                openAssign();
              }}>
              <Ionicons
                name={assignments.length ? 'shield-checkmark' : 'shield-checkmark-outline'}
                size={22}
                color={assignments.length ? theme.success : theme.textSecondary}
                style={styles.actionIcon}
              />
              <View style={styles.flex}>
                <ThemedText type="small">담당 지정</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  현재: {assignLabel} · 교구 담당은 해당 교구 현황을 볼 수 있어요
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.actionItem, pressed && { backgroundColor: theme.backgroundElement }]}
              onPress={() => {
                setMenuOpen(false);
                openReset();
              }}>
              <Ionicons name="key-outline" size={22} color={theme.textSecondary} style={styles.actionIcon} />
              <View style={styles.flex}>
                <ThemedText type="small">비밀번호 초기화</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  임시 비밀번호를 만들어 성도에게 알려줄 수 있어요
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.actionItem, pressed && { backgroundColor: theme.backgroundElement }]}
              onPress={() => {
                setMenuOpen(false);
                setConfirm(true);
              }}>
              <Ionicons name="trash-outline" size={22} color={theme.danger} style={styles.actionIcon} />
              <View style={styles.flex}>
                <ThemedText type="small" style={{ color: theme.danger }}>
                  성도 삭제
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  계정이 삭제됩니다. 되돌릴 수 없습니다
                </ThemedText>
              </View>
            </Pressable>

            <View style={styles.btnRow}>
              <Button label="닫기" variant="ghost" style={styles.flex} onPress={() => setMenuOpen(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={confirm} transparent animationType="fade" onRequestClose={() => setConfirm(false)}>
        <Pressable style={styles.backdrop} onPress={() => (busy ? null : setConfirm(false))}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
            <ThemedText type="smallBold" style={styles.center}>
              {member.name} 님을 삭제할까요?
            </ThemedText>
            <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
              이 성도의 계정이 삭제됩니다. 되돌릴 수 없습니다.
            </ThemedText>
            {error ? (
              <ThemedText type="caption" themeColor="danger" style={[styles.center, styles.mt4]}>
                {error}
              </ThemedText>
            ) : null}
            <View style={styles.btnRow}>
              <Button label="취소" variant="ghost" style={styles.flex} onPress={() => setConfirm(false)} />
              <Button label="삭제" variant="danger" style={styles.flex} loading={busy} onPress={() => void remove()} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={parishOpen} transparent animationType="fade" onRequestClose={() => setParishOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => (pBusy ? null : setParishOpen(false))}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
            <ThemedText type="smallBold" style={styles.center}>
              {member.name} 님의 교구
            </ThemedText>
            <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
              교구를 선택하면 바로 반영됩니다.
            </ThemedText>
            {error ? (
              <ThemedText type="caption" themeColor="danger" style={[styles.center, styles.mt4]}>
                {error}
              </ThemedText>
            ) : null}
            <View style={styles.parishChips}>
              {PARISH_OPTIONS.map((p) => {
                const on = (member.parish ?? '') === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => void chooseParish(p)}
                    disabled={pBusy}
                    style={[styles.pChip, { backgroundColor: on ? theme.primary : theme.backgroundElement, borderColor: on ? theme.primary : theme.border }]}>
                    <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : theme.textSecondary }}>
                      {p}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.btnRow}>
              <Button label="닫기" variant="ghost" style={styles.flex} onPress={() => setParishOpen(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={positionOpen} transparent animationType="fade" onRequestClose={() => setPositionOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => (pBusy ? null : setPositionOpen(false))}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
            <ThemedText type="smallBold" style={styles.center}>
              {member.name} 님의 직분
            </ThemedText>
            <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
              직분을 선택하면 바로 반영됩니다.
            </ThemedText>
            {error ? (
              <ThemedText type="caption" themeColor="danger" style={[styles.center, styles.mt4]}>
                {error}
              </ThemedText>
            ) : null}
            <View style={styles.parishChips}>
              {POSITION_OPTIONS.map((p) => {
                const on = (member.position ?? '') === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => void choosePosition(p)}
                    disabled={pBusy}
                    style={[styles.pChip, { backgroundColor: on ? theme.primary : theme.backgroundElement, borderColor: on ? theme.primary : theme.border }]}>
                    <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : theme.textSecondary }}>
                      {p}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.btnRow}>
              <Button label="닫기" variant="ghost" style={styles.flex} onPress={() => setPositionOpen(false)} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={assignOpen} transparent animationType="fade" onRequestClose={() => setAssignOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => (pBusy ? null : setAssignOpen(false))}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
            <ThemedText type="smallBold" style={styles.center}>
              {member.name} 님의 담당
            </ThemedText>
            <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
              여러 개 선택할 수 있어요. 교구 담당만 해당 교구 현황을 볼 수 있고, 부서는 구분 표시만 됩니다.
            </ThemedText>
            {error ? (
              <ThemedText type="caption" themeColor="danger" style={[styles.center, styles.mt4]}>
                {error}
              </ThemedText>
            ) : null}

            <ThemedText type="caption" themeColor="textMuted" style={styles.groupLabel}>
              교구 담당 (현황 열람)
            </ThemedText>
            <View style={styles.parishChips}>
              {ASSIGNABLE_PARISHES.map((p) => {
                const on = draft.includes(p);
                return (
                  <Pressable
                    key={p}
                    onPress={() => toggleDraft(p)}
                    disabled={pBusy}
                    style={[styles.pChip, { backgroundColor: on ? theme.success : theme.backgroundElement, borderColor: on ? theme.success : theme.border }]}>
                    <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : theme.textSecondary }}>
                      {on ? '✓ ' : ''}
                      {p}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <ThemedText type="caption" themeColor="textMuted" style={styles.groupLabel}>
              부서 담당 (구분 표시)
            </ThemedText>
            <View style={styles.parishChips}>
              {DEPARTMENT_OPTIONS.map((p) => {
                const on = draft.includes(p);
                return (
                  <Pressable
                    key={p}
                    onPress={() => toggleDraft(p)}
                    disabled={pBusy}
                    style={[styles.pChip, { backgroundColor: on ? theme.primary : theme.backgroundElement, borderColor: on ? theme.primary : theme.border }]}>
                    <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : theme.textSecondary }}>
                      {on ? '✓ ' : ''}
                      {p}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.btnRow}>
              <Button label="취소" variant="ghost" style={styles.flex} onPress={() => setAssignOpen(false)} />
              <Button label="저장" style={styles.flex} loading={pBusy} onPress={() => void saveAssignments()} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={resetOpen} transparent animationType="fade" onRequestClose={() => setResetOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => (resetBusy ? null : setResetOpen(false))}>
          <Pressable style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]} onPress={() => {}}>
            {resetDone ? (
              <>
                <ThemedText type="smallBold" style={styles.center}>
                  {member.name} 님 비밀번호 초기화 완료
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
                  아래 임시 비밀번호를 성도에게 알려주세요. 성도는 이 비밀번호로 로그인한 뒤, 로그인 화면의 &lsquo;비밀번호를 잊으셨나요?&rsquo; 또는 내 정보에서 바꾸시면 됩니다.
                </ThemedText>
                <View style={[styles.tempPwBox, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
                  <ThemedText type="heading" style={styles.tempPwText}>
                    {tempPw.trim()}
                  </ThemedText>
                </View>
                <View style={styles.btnRow}>
                  {Platform.OS === 'web' ? (
                    <Button label="복사" variant="secondary" style={styles.flex} onPress={copyTempPw} />
                  ) : null}
                  <Button
                    label="닫기"
                    style={styles.flex}
                    onPress={() => {
                      setResetOpen(false);
                      onDeleted();
                    }}
                  />
                </View>
              </>
            ) : (
              <>
                <ThemedText type="smallBold" style={styles.center}>
                  {member.name} 님 비밀번호 초기화
                </ThemedText>
                <ThemedText type="caption" themeColor="textMuted" style={[styles.center, styles.mt4]}>
                  임시 비밀번호를 정해 초기화합니다. 아래 값을 그대로 쓰거나, 원하는 값으로 바꿀 수 있어요. (6자 이상)
                </ThemedText>
                <Field label="임시 비밀번호" value={tempPw} onChangeText={setTempPw} autoCapitalize="none" autoCorrect={false} />
                {resetError ? (
                  <ThemedText type="caption" themeColor="danger" style={[styles.center, styles.mt4]}>
                    {resetError}
                  </ThemedText>
                ) : null}
                <View style={styles.btnRow}>
                  <Button label="취소" variant="ghost" style={styles.flex} onPress={() => setResetOpen(false)} />
                  <Button label="초기화" style={styles.flex} loading={resetBusy} onPress={() => void doReset()} />
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** 성도 목록 구분선. */
export function MemberListDivider() {
  const theme = useTheme();
  return <View style={[styles.divider, { backgroundColor: theme.border }]} />;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  flexShrink: { flexShrink: 1 },
  center: { alignItems: 'center', textAlign: 'center' },
  mt4: { marginTop: 4 },
  mb4: { marginBottom: Spacing.three },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.two },
  memberInfo: { flex: 1, gap: 2 },
  memberNameRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  selfHint: { paddingHorizontal: Spacing.two },
  delBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', padding: Spacing.five },
  sheet: { width: '86%', maxWidth: 340, borderRadius: Radius.large, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.four },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  actionSheet: {
    width: '100%',
    borderTopLeftRadius: Radius.large,
    borderTopRightRadius: Radius.large,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderRightWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.five,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: Spacing.three },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.two,
    borderRadius: Radius.medium,
  },
  actionIcon: { width: 24, textAlign: 'center' },
  actionDisabled: { opacity: 0.45 },
  btnRow: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.four },
  parishChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center', marginTop: Spacing.two },
  groupLabel: { marginTop: Spacing.three, textAlign: 'center' },
  pChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tempPwBox: {
    marginTop: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
  },
  tempPwText: { letterSpacing: 2, textAlign: 'center' },
});
