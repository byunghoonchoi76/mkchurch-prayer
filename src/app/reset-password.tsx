import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChurchLogo } from '@/components/church-logo';
import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Field } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';

/**
 * 비밀번호 재설정 메일의 링크로 들어왔을 때 보이는 '새 비밀번호 설정' 화면.
 * (auth 가 PASSWORD_RECOVERY 를 감지하면 _layout 의 게이트가 이 화면으로 보냅니다.)
 */
export default function ResetPasswordScreen() {
  const router = useRouter();
  const { updatePassword, recovering } = useAuth();

  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [shake, setShake] = useState(0);

  // 새 비밀번호가 저장되면 이미 로그인된 상태이므로, 잠깐 안내 후 자동으로 앱에 들어갑니다.
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => router.replace('/'), 1400);
    return () => clearTimeout(t);
  }, [done, router]);

  const submit = async () => {
    setError(undefined);
    if (pw.length < 6) {
      setError('비밀번호는 6자 이상이어야 합니다.');
      setShake((n) => n + 1);
      return;
    }
    if (pw !== pw2) {
      setError('두 비밀번호가 서로 다릅니다. 다시 확인해 주세요.');
      setShake((n) => n + 1);
      return;
    }
    setBusy(true);
    try {
      await updatePassword(pw);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : '비밀번호를 바꾸지 못했습니다.');
      setShake((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.logoRow}>
        <ChurchLogo size={40} />
      </View>
      <Card>
        {done ? (
          <>
            <ThemedText type="heading">비밀번호가 변경되었어요 🎉</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              새 비밀번호로 바뀌었고, 바로 로그인되었어요. 잠시 후 자동으로 앱으로 이동합니다.
            </ThemedText>
            <Button label="지금 바로 이동" onPress={() => router.replace('/')} />
          </>
        ) : !recovering ? (
          <>
            <ThemedText type="heading">링크가 만료되었어요</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              비밀번호 재설정 링크가 만료되었거나 이미 사용되었습니다. 로그인 화면에서 &lsquo;비밀번호를 잊으셨나요?&rsquo;로 다시 메일을 받아 주세요.
            </ThemedText>
            <Button label="로그인 화면으로" onPress={() => router.replace('/sign-in')} />
          </>
        ) : (
          <>
            <ThemedText type="heading">새 비밀번호 설정</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              앞으로 로그인할 때 쓸 새 비밀번호를 입력해 주세요. (6자 이상)
            </ThemedText>
            <Field label="새 비밀번호" value={pw} onChangeText={setPw} secureTextEntry shakeSignal={shake} />
            <Field label="새 비밀번호 확인" value={pw2} onChangeText={setPw2} secureTextEntry shakeSignal={shake} />
            {error ? (
              <ThemedText type="small" themeColor="danger">
                {error}
              </ThemedText>
            ) : null}
            <Button label="비밀번호 바꾸기" loading={busy} onPress={() => void submit()} />
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  logoRow: { alignItems: 'center', paddingVertical: Spacing.three },
});
