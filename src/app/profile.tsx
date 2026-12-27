import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Screen } from '@/components/screen';
import { SelectField } from '@/components/select-field';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, EmptyState, Field } from '@/components/ui';
import { PARISH_OPTIONS, POSITION_OPTIONS } from '@/constants/church-roles';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { dataMode } from '@/lib/data';

const CALENDARS = ['양력', '음력'] as const;

/** 내 정보 수정 — 이름·생년월일(양력/음력)·직분·소속. */
export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user, updateProfile, updatePassword } = useAuth();

  const [name, setName] = useState(user?.name ?? '');
  const [birthDate, setBirthDate] = useState(user?.birthDate ?? '');
  const [birthCalendar, setBirthCalendar] = useState<'양력' | '음력'>(user?.birthCalendar ?? '양력');
  const [position, setPosition] = useState(user?.position ?? '');
  const [parish, setParish] = useState(user?.parish ?? '');
  const [affiliation, setAffiliation] = useState(user?.affiliation ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);

  // 비밀번호 변경 (임시 비밀번호로 로그인한 성도가 새 비밀번호로 바꿀 때)
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string>();
  const [pwDone, setPwDone] = useState(false);
  const changePassword = async () => {
    setPwError(undefined);
    setPwDone(false);
    if (pw.length < 6) {
      setPwError('비밀번호는 6자 이상이어야 합니다.');
      return;
    }
    if (pw !== pw2) {
      setPwError('두 비밀번호가 서로 다릅니다. 다시 확인해 주세요.');
      return;
    }
    setPwSaving(true);
    try {
      await updatePassword(pw);
      setPw('');
      setPw2('');
      setPwDone(true);
    } catch (e) {
      setPwError(e instanceof Error ? e.message : '비밀번호를 바꾸지 못했습니다.');
    } finally {
      setPwSaving(false);
    }
  };

  if (!user) {
    return (
      <Screen>
        <Card>
          <EmptyState icon="person-outline" message="로그인한 성도만 내 정보를 수정할 수 있습니다." />
          <Button label="로그인" icon="log-in-outline" onPress={() => router.replace('/sign-in')} />
        </Card>
      </Screen>
    );
  }

  const save = async () => {
    if (!name.trim()) {
      setError('이름을 입력해 주세요.');
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await updateProfile({
        name: name.trim(),
        birthDate: birthDate.trim(),
        birthCalendar,
        position,
        parish,
        affiliation: affiliation.trim(),
      });
      setDone(true);
      setTimeout(() => router.back(), 700);
    } catch (e) {
      setError(e instanceof Error ? e.message : '저장하지 못했습니다.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      <ThemedText type="small" themeColor="textSecondary" style={styles.intro}>
        생년월일·교구·직분·소속은 선택 항목입니다. 입력하신 정보는 교회 안내 목적으로만 사용됩니다.
      </ThemedText>

      <View style={styles.form}>
        <Field label="이름" value={name} onChangeText={setName} placeholder="성함" />

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              생년월일 (선택)
            </ThemedText>
            <View style={styles.chipRow}>
              {CALENDARS.map((option) => {
                const active = option === birthCalendar;
                return (
                  <Pressable
                    key={option}
                    onPress={() => setBirthCalendar(option)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.primary : theme.backgroundElement,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}>
                    <ThemedText type="caption" style={{ color: active ? theme.onPrimary : theme.textSecondary, fontWeight: '700' }}>
                      {option}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <TextInput
            value={birthDate}
            onChangeText={setBirthDate}
            placeholder="예) 1976-03-15"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.backgroundElement, borderColor: theme.border, color: theme.text }]}
          />
        </View>

        <SelectField label="교구 (선택)" value={parish} options={PARISH_OPTIONS} onChange={setParish} placeholder="교구를 선택하세요" />
        <SelectField label="직분 (선택)" value={position} options={POSITION_OPTIONS} onChange={setPosition} placeholder="직분을 선택하세요" />
        <Field label="소속 (선택)" value={affiliation} onChangeText={setAffiliation} placeholder="예) OO구역 · OO팀" />

        {error ? (
          <ThemedText type="small" themeColor="danger">
            {error}
          </ThemedText>
        ) : null}
        {done ? (
          <ThemedText type="small" themeColor="success">
            저장되었습니다.
          </ThemedText>
        ) : null}

        <Button label="저장" icon="checkmark-circle-outline" loading={saving} onPress={() => void save()} />
      </View>

      {dataMode === 'supabase' ? (
        <Card style={styles.pwCard}>
          <ThemedText type="smallBold">비밀번호 변경</ThemedText>
          <ThemedText type="caption" themeColor="textMuted">
            임시 비밀번호로 로그인하셨다면 여기서 새 비밀번호로 바꿔 주세요. (6자 이상, 두 번 입력해 확인)
          </ThemedText>
          <Field label="새 비밀번호" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          <Field label="새 비밀번호 확인" value={pw2} onChangeText={setPw2} secureTextEntry autoCapitalize="none" autoCorrect={false} />
          {pwError ? (
            <ThemedText type="small" themeColor="danger">
              {pwError}
            </ThemedText>
          ) : null}
          {pwDone ? (
            <ThemedText type="small" themeColor="success">
              비밀번호가 변경되었습니다.
            </ThemedText>
          ) : null}
          <Button label="비밀번호 변경" icon="key-outline" loading={pwSaving} onPress={() => void changePassword()} />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { lineHeight: 20 },
  form: { gap: Spacing.three },
  pwCard: { gap: Spacing.three, marginTop: Spacing.four },
  field: { gap: Spacing.one },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  chipRow: { flexDirection: 'row', gap: Spacing.two },
  chip: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.one + 2,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  input: {
    minHeight: 48,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
});
