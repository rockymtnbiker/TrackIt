import { useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { COMMUNITY_GUIDELINES_BODY, COMMUNITY_GUIDELINES_TITLE } from '../constants/communitySafety';
import { groupErrorMessage } from '../lib/groupsApi';
import { agreeToCommunityGuidelines } from '../lib/profileApi';
import { colors, fonts, radius, space } from '../theme';

/**
 * The guidelines popup for group chat and partner chat. Agreeing in one counts for both
 * (profiles.guidelines_agreed_at). It has no close: chat needs the agreement.
 */
export function GuidelinesSheet({ visible, onAgreed }: { visible: boolean; onAgreed: () => void }) {
  const [agreeing, setAgreeing] = useState(false);

  const agree = async () => {
    setAgreeing(true);
    try {
      await agreeToCommunityGuidelines();
      onAgreed();
    } catch (error) {
      Alert.alert('Could not save', groupErrorMessage(error, 'The guidelines were not saved.'));
    } finally {
      setAgreeing(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => undefined}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{COMMUNITY_GUIDELINES_TITLE}</Text>
          <Text style={styles.body}>{COMMUNITY_GUIDELINES_BODY}</Text>
          <Pressable
            onPress={() => void agree()}
            disabled={agreeing}
            style={({ pressed }) => [styles.agree, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="I agree"
          >
            {agreeing ? (
              <ActivityIndicator color={colors.card} />
            ) : (
              <Text style={styles.agreeText}>I agree</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    paddingTop: space.md,
    paddingBottom: space.xl,
  },
  title: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    textAlign: 'center',
    paddingBottom: space.sm,
  },
  body: {
    fontSize: 17,
    lineHeight: 24,
    color: colors.text,
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
  },
  agree: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreeText: {
    color: colors.card,
    fontSize: 17,
    fontWeight: fonts.semibold,
  },
  pressed: {
    opacity: 0.7,
  },
});
