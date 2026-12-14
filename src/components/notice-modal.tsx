import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Toggle } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * 일정 기간만 뜨는 안내 팝업.
 * - '기록하러 가기' / '닫기' 두 버튼.
 * - '다시 열지 않기' 체크 시, 어느 버튼을 눌러도(혹은 바깥을 눌러 닫아도) 그 기기에서 영구히 숨깁니다.
 *   체크 여부를 onConfirm/onClose 에 넘겨 줍니다.
 */
export function NoticeModal({
  visible,
  title,
  message,
  confirmLabel = '기록하기',
  closeLabel = '닫기',
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  closeLabel?: string;
  onConfirm: (dontShowAgain: boolean) => void;
  onClose: (dontShowAgain: boolean) => void;
}) {
  const theme = useTheme();
  const [dontShowAgain, setDontShowAgain] = useState(false);

  // 모달이 새로 열릴 때마다 체크 상태를 초기화합니다.
  useEffect(() => {
    if (visible) setDontShowAgain(false);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onClose(dontShowAgain)}>
      <Pressable style={styles.backdrop} onPress={() => onClose(dontShowAgain)}>
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.card, borderColor: theme.border }]}
          onPress={() => {}}>
          <ThemedText type="subtitle" style={styles.center}>
            {title}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={styles.message}>
            {message}
          </ThemedText>
          <View style={styles.checkRow}>
            <Toggle label="다시 열지 않기" value={dontShowAgain} onChange={setDontShowAgain} />
          </View>
          <View style={styles.btnRow}>
            <Button label={closeLabel} variant="ghost" style={styles.flex} onPress={() => onClose(dontShowAgain)} />
            <Button label={confirmLabel} variant="primary" style={styles.flex} onPress={() => onConfirm(dontShowAgain)} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.five,
  },
  sheet: {
    width: '88%',
    maxWidth: 360,
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.four,
    gap: Spacing.two,
  },
  center: { alignItems: 'center', textAlign: 'center' },
  message: { lineHeight: 21 },
  checkRow: { marginTop: Spacing.one },
  btnRow: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.three },
  flex: { flex: 1 },
});
