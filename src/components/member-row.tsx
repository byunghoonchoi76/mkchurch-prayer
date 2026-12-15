import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Badge, Button } from '@/components/ui';
import { PARISH_OPTIONS } from '@/constants/church-roles';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { repository } from '@/lib/data';
import type { AppMember } from '@/lib/data/types';
import { formatDate } from '@/lib/format';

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

  // 교구 교역자는 '본인 교구'만 열람하므로, 교구가 지정된 성도만 지정할 수 있습니다.
  const canBeParishAdmin = !!member.parish && member.parish.trim() !== '' && member.parish !== '미정';

  const toggleParishAdmin = async () => {
    setPBusy(true);
    setError(undefined);
    try {
      await repository.setParishAdmin(member.id, !member.parishAdmin);
      onDeleted(); // 목록 새로고침 (상태 반영)
    } catch (e) {
      setError(e instanceof Error ? e.message : '변경하지 못했습니다.');
    } finally {
      setPBusy(false);
    }
  };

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
          {member.parishAdmin ? <Badge label="교구교역자" tone="success" /> : null}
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
              disabled={!canBeParishAdmin}
              style={({ pressed }) => [
                styles.actionItem,
                pressed && canBeParishAdmin && { backgroundColor: theme.backgroundElement },
                !canBeParishAdmin && styles.actionDisabled,
              ]}
              onPress={() => {
                setMenuOpen(false);
                void toggleParishAdmin();
              }}>
              <Ionicons
                name={member.parishAdmin ? 'shield-checkmark' : 'shield-checkmark-outline'}
                size={22}
                color={member.parishAdmin ? theme.success : theme.textSecondary}
                style={styles.actionIcon}
              />
              <View style={styles.flex}>
                <ThemedText type="small">{member.parishAdmin ? '교구교역자 해제' : '교구교역자 지정'}</ThemedText>
                <ThemedText type="caption" themeColor="textMuted">
                  {canBeParishAdmin
                    ? member.parishAdmin
                      ? '이 성도의 교구교역자 권한을 해제합니다'
                      : '본인 교구 현황을 볼 수 있게 합니다'
                    : '교구를 먼저 지정하세요'}
                </ThemedText>
              </View>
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
              교구를 선택하면 바로 반영됩니다. (교구교역자로 지정하려면 교구가 필요해요)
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
  parishChips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, justifyContent: 'center', marginTop: Spacing.three },
  pChip: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
