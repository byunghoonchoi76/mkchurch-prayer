import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ChurchLogo } from '@/components/church-logo';
import { ConsentCheck } from '@/components/consent-check';
import { Screen } from '@/components/screen';
import { SelectField } from '@/components/select-field';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Field, FloatingField } from '@/components/ui';
import { PARISH_OPTIONS, POSITION_OPTIONS } from '@/constants/church-roles';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/lib/auth';
import { dataMode } from '@/lib/data';
import type { Role } from '@/lib/data/types';

export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const { signIn, signUp, requestPasswordReset, signOut } = useAuth();
  const isSupabase = dataMode === 'supabase';

  const [name, setName] = useState('');
  const [parish, setParish] = useState('');
  const [position, setPosition] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signIn' | 'signUp' | 'reset'>(params.mode === 'signUp' ? 'signUp' : 'signIn');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [error, setError] = useState<string>();
  // 로그인·가입 실패할 때마다 1씩 올려 비밀번호 칸을 흔듭니다.
  const [shake, setShake] = useState(0);
  // 회원가입 완료 안내 팝업
  const [signupDone, setSignupDone] = useState(false);
  const [signupNeedsEmail, setSignupNeedsEmail] = useState(false);

  const submitLocal = async (role: Role) => {
    setBusy(true);
    setError(undefined);
    try {
      await signIn({ name, role });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : '로그인하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      await requestPasswordReset(email);
      setNotice(`${email} 로 비밀번호 재설정 메일을 보냈습니다. 메일의 링크를 누른 뒤 새 비밀번호를 정해 주세요. (메일이 안 보이면 스팸함도 확인해 주세요)`);
    } catch (e) {
      setError(e instanceof Error ? e.message : '메일을 보내지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };

  const submitSupabase = async () => {
    // 회원가입은 모든 항목을 반드시 입력해야 진행됩니다.
    if (mode === 'signUp') {
      if (!name.trim()) {
        setError('이름을 입력해 주세요.');
        return;
      }
      if (!parish) {
        setError('교구를 선택해 주세요.');
        return;
      }
      if (!position) {
        setError('직분을 선택해 주세요.');
        return;
      }
      if (!email.trim()) {
        setError('이메일을 입력해 주세요.');
        return;
      }
      if (password.length < 6) {
        setError('비밀번호를 6자 이상 입력해 주세요.');
        return;
      }
      if (!agreed) {
        setError('이용약관 및 개인정보처리방침에 동의해 주세요.');
        return;
      }
    }
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'signUp') {
        const result = await signUp({
          name,
          email,
          password,
          position: position || undefined,
          parish: parish || undefined,
        });
        // 확인 메일이 필요 없어 자동 로그인된 경우에도, 가입과 로그인을 분리합니다.
        // (세션을 끊고 '회원가입 완료' 안내 후 직접 로그인하도록 유도)
        if (!result.needsEmailConfirmation) {
          await signOut();
        }
        setSignupNeedsEmail(result.needsEmailConfirmation);
        setPassword('');
        setSignupDone(true); // 완료 팝업 표시
        return;
      }
      await signIn({ email, password });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : '로그인하지 못했습니다.');
      setShake((n) => n + 1); // 비밀번호 틀림 등 실패 → 비밀번호 칸 흔들기
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={styles.logoRow}>
        <ChurchLogo size={40} />
      </View>
      {isSupabase ? (
        <Card>
          <ThemedText type="heading">
            {mode === 'reset' ? '비밀번호 찾기' : mode === 'signUp' ? '회원가입' : '로그인'}
          </ThemedText>
          {mode === 'reset' ? (
            <ThemedText type="small" themeColor="textSecondary">
              가입하신 이메일을 입력하면, 비밀번호를 새로 정할 수 있는 링크를 메일로 보내드려요.
            </ThemedText>
          ) : null}
          {mode === 'signUp' ? (
            <ThemedText type="caption" themeColor="textMuted">
              모든 항목(이름·교구·직분·이메일·비밀번호)을 입력해야 가입할 수 있어요.
            </ThemedText>
          ) : null}
          {mode === 'signUp' ? (
            <>
              <Field label="이름" value={name} onChangeText={setName} placeholder="홍길동" />
              <SelectField label="교구" value={parish} options={PARISH_OPTIONS} onChange={setParish} placeholder="교구를 선택하세요" />
              <SelectField label="직분" value={position} options={POSITION_OPTIONS} onChange={setPosition} placeholder="직분을 선택하세요" />
            </>
          ) : null}
          <FloatingField
            label="이메일"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
          />
          {mode !== 'reset' ? (
            <Field label="비밀번호" value={password} onChangeText={setPassword} secureTextEntry shakeSignal={shake} />
          ) : null}
          {mode === 'signUp' ? <ConsentCheck checked={agreed} onChange={setAgreed} withTerms /> : null}
          {notice ? (
            <ThemedText type="small" themeColor="success">
              {notice}
            </ThemedText>
          ) : null}
          {error ? (
            <ThemedText type="small" themeColor="danger">
              {error}
            </ThemedText>
          ) : null}
          {mode === 'reset' ? (
            <>
              <Button label="재설정 메일 보내기" loading={busy} onPress={() => void submitReset()} />
              <Button
                label="로그인으로 돌아가기"
                variant="ghost"
                onPress={() => {
                  setMode('signIn');
                  setNotice(undefined);
                  setError(undefined);
                }}
              />
            </>
          ) : (
            <>
              <Button
                label={mode === 'signUp' ? '가입하고 시작하기' : '로그인'}
                loading={busy}
                onPress={() => void submitSupabase()}
              />
              <Button
                label={mode === 'signUp' ? '이미 계정이 있어요' : '계정이 없으신가요? 가입하기'}
                variant="ghost"
                onPress={() => {
                  setMode(mode === 'signUp' ? 'signIn' : 'signUp');
                  setNotice(undefined);
                  setError(undefined);
                }}
              />
              {mode === 'signIn' ? (
                <Pressable
                  onPress={() => {
                    setMode('reset');
                    setNotice(undefined);
                    setError(undefined);
                  }}
                  hitSlop={8}
                  style={styles.forgotBtn}>
                  <ThemedText type="small" themeColor="textSecondary" style={styles.forgotText}>
                    비밀번호를 잊으셨나요?
                  </ThemedText>
                </Pressable>
              ) : null}
            </>
          )}
        </Card>
      ) : (
        <Card>
          <ThemedText type="heading">이름만 입력하면 시작할 수 있어요</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            샘플 모드에서는 계정 없이 체험할 수 있습니다. 관리자 화면을 보려면 &lsquo;관리자로 시작&rsquo; 을 선택하세요.
          </ThemedText>
          <Field label="이름" value={name} onChangeText={setName} placeholder="홍길동" />
          {error ? (
            <ThemedText type="small" themeColor="danger">
              {error}
            </ThemedText>
          ) : null}
          <View style={styles.buttonRow}>
            <Button
              label="성도로 시작"
              style={styles.flex}
              loading={busy}
              onPress={() => void submitLocal('member')}
            />
            <Button
              label="관리자로 시작"
              variant="secondary"
              style={styles.flex}
              loading={busy}
              onPress={() => void submitLocal('admin')}
            />
          </View>
        </Card>
      )}

      {/* 회원가입 완료 안내 팝업 → 확인하면 로그인 화면으로 */}
      <Modal visible={signupDone} transparent animationType="fade" onRequestClose={() => setSignupDone(false)}>
        <View style={styles.popupBackdrop}>
          <Card style={styles.popupCard}>
            <ThemedText type="heading" style={styles.popupCenter}>
              회원가입이 완료되었습니다 🎉
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.popupCenter}>
              {signupNeedsEmail
                ? `${email} 로 확인 메일을 보냈습니다. 메일의 링크를 누른 뒤, 이메일과 비밀번호로 로그인해 주세요.`
                : '이제 가입하신 이메일과 비밀번호로 로그인해 주세요.'}
            </ThemedText>
            <Button
              label="로그인하러 가기"
              onPress={() => {
                setSignupDone(false);
                setMode('signIn');
                setNotice(undefined);
                setError(undefined);
              }}
            />
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  logoRow: { alignItems: 'center', paddingVertical: Spacing.three },
  buttonRow: { flexDirection: 'row', gap: Spacing.two },
  forgotBtn: { alignItems: 'center', paddingVertical: Spacing.two },
  forgotText: { textDecorationLine: 'underline' },
  popupBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: Spacing.five },
  popupCard: { width: '100%', maxWidth: 360, gap: Spacing.three },
  popupCenter: { textAlign: 'center' },
});
