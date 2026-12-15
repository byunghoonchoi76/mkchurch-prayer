import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, LoadingState } from '@/components/ui';
import { MINISTER_PARISH, PARISH_OPTIONS } from '@/constants/church-roles';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { repository, useAsyncData } from '@/lib/data';
import type { AdminMemberPrayerStat, AppMember } from '@/lib/data/types';

/** 오늘 날짜 'YYYY-MM-DD' (로컬 기준). */
function todayKey(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

const PERIODS = [7, 14, 30] as const;
const ALL = '전체';

type CareItem = { userId: string; name: string; parish: string; position?: string; days: number | null };

/**
 * 돌봄 명단 — '돌봄이 필요한 성도'(최근 N일 기도 기록 없음)를 교구별로 나누어 봅니다.
 * 기간(7·14·30일)과 교구를 골라 볼 수 있어, 심방·연락에 참고합니다.
 * (설정 › 관리자 › 관리자 대시보드 › 돌봄이 필요한 성도)
 */
export default function CareListScreen() {
  const theme = useTheme();
  const { isAdmin, isParishAdmin } = useAuth();
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7);
  const [parish, setParish] = useState<string>(ALL);

  const summary = useAsyncData(async () => {
    const [members, stats] = await Promise.all([
      repository.listMembers().catch(() => [] as AppMember[]),
      repository.getAdminPrayerStats().catch(() => [] as AdminMemberPrayerStat[]),
    ]);
    return { members, stats };
  }, []);

  const data = summary.data;

  // 성도 id → 교구/직분. 없으면 '미지정'.
  const memberOf = useMemo(() => {
    const m = new Map<string, AppMember>();
    (data?.members ?? []).forEach((x) => m.set(x.id, x));
    return m;
  }, [data]);

  // 선택한 기간 기준: 마지막 기도가 N일 이상 전이거나, 기록이 아예 없는 성도.
  const careAll = useMemo<CareItem[]>(() => {
    const today = todayKey();
    return (data?.stats ?? [])
      .map((s) => {
        const d = s.lastPrayed ? Math.round((Date.parse(today) - Date.parse(s.lastPrayed)) / 86400000) : null;
        const mem = memberOf.get(s.userId);
        const p = mem?.parish && mem.parish.trim() ? mem.parish.trim() : '미지정';
        return { userId: s.userId, name: s.name, parish: p, position: mem?.position, days: d };
      })
      .filter((x) => x.days === null || x.days >= days)
      // 교역자(담임목사·교역자) 그룹은 돌봄 대상이 아니므로 제외합니다.
      .filter((x) => x.parish !== MINISTER_PARISH)
      .sort((a, b) => (b.days ?? 99999) - (a.days ?? 99999));
  }, [data, memberOf, days]);

  // 교구 필터 칩: '전체' + 실제로 돌봄 대상이 있는 교구(설정 순서) + 미지정.
  const presentParishes = useMemo(() => {
    const set = new Set(careAll.map((x) => x.parish));
    const ordered = [
      ...PARISH_OPTIONS.filter((p) => p !== '미정' && set.has(p)),
      ...[...set].filter((k) => !(PARISH_OPTIONS as readonly string[]).includes(k) && k !== '미지정' && k !== '미정'),
      ...(set.has('미정') ? ['미정'] : []),
      ...(set.has('미지정') ? ['미지정'] : []),
    ];
    return ordered;
  }, [careAll]);

  // 선택한 교구로 거른 뒤, 교구별로 묶습니다.
  const groups = useMemo(() => {
    const visible = parish === ALL ? careAll : careAll.filter((x) => x.parish === parish);
    const keys = parish === ALL ? presentParishes : [parish];
    return keys
      .map((p) => ({ parish: p, rows: visible.filter((x) => x.parish === p) }))
      .filter((g) => g.rows.length > 0);
  }, [careAll, parish, presentParishes]);

  const visibleCount = parish === ALL ? careAll.length : careAll.filter((x) => x.parish === parish).length;

  if (!isAdmin && !isParishAdmin) {
    return (
      <Screen>
        <Stack.Screen options={{ title: '돌봄 명단' }} />
        <EmptyState icon="lock-closed-outline" message="관리자만 볼 수 있는 화면입니다." />
      </Screen>
    );
  }

  return (
    <Screen onRefresh={summary.reload}>
      <Stack.Screen options={{ title: '돌봄 명단' }} />

      <Card>
        <ThemedText type="caption" themeColor="textMuted" style={styles.label}>
          기간 — 이 기간 동안 기도 기록이 없는 성도
        </ThemedText>
        {/* 기간: 세그먼트 컨트롤 */}
        <View style={[styles.segment, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          {PERIODS.map((d) => {
            const on = days === d;
            return (
              <Pressable key={d} onPress={() => setDays(d)} style={[styles.segmentBtn, on && { backgroundColor: theme.primary }]}>
                <ThemedText type="smallBold" style={{ color: on ? theme.onPrimary : theme.textSecondary }}>
                  최근 {d}일
                </ThemedText>
              </Pressable>
            );
          })}
        </View>

        <ThemedText type="caption" themeColor="textMuted" style={[styles.label, styles.labelGap]}>
          교구
        </ThemedText>
        {/* 교구: 스크롤 탭 */}
        <View style={[styles.tabTrack, { borderColor: theme.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
            {[ALL, ...presentParishes].map((p) => {
              const on = parish === p;
              return (
                <Pressable key={p} onPress={() => setParish(p)} style={styles.tab}>
                  <ThemedText type="smallBold" style={{ color: on ? theme.primary : theme.textMuted }}>
                    {p}
                  </ThemedText>
                  <View style={[styles.tabUnderline, { backgroundColor: on ? theme.primary : 'transparent' }]} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Card>

      <View style={styles.summaryRow}>
        <Ionicons name="heart-outline" size={18} color={theme.accent} />
        <ThemedText type="small">
          {parish === ALL ? '전체' : parish} · 최근 {days}일 기도 없음{' '}
          <ThemedText type="smallBold" themeColor="primary">
            {visibleCount}명
          </ThemedText>
        </ThemedText>
      </View>

      {summary.loading && !data ? (
        <LoadingState />
      ) : visibleCount === 0 ? (
        <Card>
          <EmptyState icon="heart-outline" message={`최근 ${days}일간 ${parish === ALL ? '모든 성도가' : parish + ' 성도가 모두'} 기도에 참여했어요.`} />
        </Card>
      ) : (
        groups.map((g) => (
          <View key={g.parish} style={styles.group}>
            <View style={[styles.groupHead, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
              <ThemedText type="smallBold">{g.parish}</ThemedText>
              <ThemedText type="caption" themeColor="textMuted" fixed>
                {g.rows.length}명
              </ThemedText>
            </View>
            <Card style={styles.groupCard}>
              {g.rows.map((x, i) => (
                <View key={x.userId}>
                  {i > 0 ? <View style={[styles.divider, { backgroundColor: theme.border }]} /> : null}
                  <View style={styles.row}>
                    <Ionicons name="person-circle-outline" size={26} color={theme.textMuted} />
                    <View style={styles.rowText}>
                      <ThemedText type="small" numberOfLines={1}>
                        {x.name}
                      </ThemedText>
                      {x.position ? (
                        <ThemedText type="caption" themeColor="textMuted" numberOfLines={1}>
                          {x.position}
                        </ThemedText>
                      ) : null}
                    </View>
                    <ThemedText type="caption" themeColor={x.days === null ? 'danger' : 'textMuted'} fixed>
                      {x.days === null ? '기록 없음' : `${x.days}일 전`}
                    </ThemedText>
                  </View>
                </View>
              ))}
            </Card>
          </View>
        ))
      )}

      <ThemedText type="caption" themeColor="textMuted" style={styles.footNote}>
        심방·연락에 참고하세요. ‘기록 없음’은 아직 한 번도 기도를 기록하지 않은 성도입니다.
      </ThemedText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { marginBottom: Spacing.two },
  labelGap: { marginTop: Spacing.three },
  // 세그먼트 컨트롤(기간)
  segment: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segmentBtn: { flex: 1, alignItems: 'center', paddingVertical: Spacing.two, borderRadius: Radius.pill },
  // 스크롤 탭(교구)
  tabTrack: { borderBottomWidth: StyleSheet.hairlineWidth },
  tabRow: { flexDirection: 'row' },
  tab: { alignItems: 'center', paddingHorizontal: Spacing.three, paddingTop: Spacing.two, gap: Spacing.one },
  tabUnderline: { height: 2.5, borderRadius: 2, alignSelf: 'stretch' },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.four, marginBottom: Spacing.one },
  group: { marginTop: Spacing.three },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: Spacing.two,
  },
  groupCard: { gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.two },
  rowText: { flex: 1 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.one },
  footNote: { marginTop: Spacing.four, textAlign: 'center' },
});
