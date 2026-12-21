import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { HeroBanner } from '@/components/hero-banner';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, ListRow, SectionHeader } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { dataMode, repository, useAsyncData } from '@/lib/data';

/** 기도제목 화면 상단 배너 이미지 (두 손 들어 기도) */
const TOPICS_HERO = require('@/assets/images/prayer-topics-hero.jpg');

/** 기도제목 — 개인 · 공동 · 중보 기도제목을 한곳에서 */
export default function PrayerTopicsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const needsSignIn = dataMode === 'supabase' && !user;

  // 각 카테고리의 기도제목 개수를 미리 보여 줍니다. (로그인 필요하면 비움)
  const counts = useAsyncData(
    async () => {
      if (needsSignIn) return null;
      const [personal, communal, intercession] = await Promise.all([
        repository.listMyPrayerRequests().catch(() => []),
        repository.listCommunalPrayers().catch(() => []),
        repository.listSharedPrayerRequests().catch(() => []),
      ]);
      return { personal: personal.length, communal: communal.length, intercession: intercession.length };
    },
    [needsSignIn],
  );
  // 다른 화면에서 기도제목이 추가/삭제된 뒤 이 목록으로 돌아오면 건수를 다시 세어 최신으로 맞춥니다.
  // (이 새로고침이 없으면 처음 열 때의 숫자에 멈춰 상세 화면과 건수가 어긋납니다.)
  useFocusEffect(counts.reload);
  const c = counts.data ?? null;

  return (
    <Screen onRefresh={counts.reload}>
      <HeroBanner imageSource={TOPICS_HERO} height={168}>
        <ThemedText style={styles.heroTitle}>쉬지 말고 기도하라</ThemedText>
        <ThemedText style={styles.heroSubtitle}>서로를 위해 함께 기도해요 · 살전 5:17</ThemedText>
      </HeroBanner>

      <View>
        <SectionHeader title="나의 기도" />
        <Card>
          <ListRow
            icon="flower-outline"
            title="개인 기도제목"
            subtitle="나만 보는 기도제목"
            right={<CountRight n={c?.personal} />}
            onPress={() => router.push('/prayer/personal')}
          />
        </Card>
      </View>

      <View>
        <SectionHeader title="함께 드리는 기도" />
        <Card>
          <ListRow
            icon="people-outline"
            title="공동 기도제목"
            subtitle="온 성도가 함께 드리는 기도"
            right={<CountRight n={c?.communal} />}
            onPress={() => router.push('/prayer/communal')}
          />
          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
          <ListRow
            iconNode={<MaterialCommunityIcons name="charity" size={18} color={theme.primary} />}
            title="중보기도제목"
            subtitle="서로를 위해 드리는 기도"
            right={<CountRight n={c?.intercession} />}
            onPress={() => router.push('/prayer/requests')}
          />
        </Card>
      </View>

      <ThemedText type="caption" themeColor="textMuted" style={{ textAlign: 'center' }}>
        사랑하는 이들과 교회를 위해 함께 기도해요.
      </ThemedText>
    </Screen>
  );
}

/** 목록 행 오른쪽 — 개수 + 화살표. (개수를 아직 모르면 화살표만) */
function CountRight({ n }: { n?: number }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.two }}>
      {typeof n === 'number' ? (
        <View style={{ paddingHorizontal: Spacing.two, paddingVertical: 2, borderRadius: 999, backgroundColor: theme.backgroundSelected }}>
          <ThemedText type="caption" themeColor="textSecondary" fixed>
            {n}개
          </ThemedText>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
    </View>
  );
}

const styles = StyleSheet.create({
  heroTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    textShadowColor: 'rgba(0,0,0,0.4)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  heroSubtitle: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 13,
    marginTop: 3,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
