import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachChangeTime'>;

/** Temporary target of the booked card's Change time (24a). Coach booking step 7 builds it. */
export default function CoachChangeTimeSoonScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Pressable
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.text} />
      </Pressable>
      <View style={styles.content}>
        <Text style={styles.body}>Changing the time is coming soon.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.lg,
    marginTop: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
  },
  body: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: fonts.medium,
    color: colors.text,
  },
});
