import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachPickTime'>;

/**
 * Temporary screen after 23b's Continue (coach booking step 3). Step 4 replaces it with the
 * Cal.com page, which gets route.params.bookingId as trackit_ref.
 */
export default function CoachPickTimeSoonScreen({ navigation }: Props) {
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
        <Text style={styles.body}>Pick a day and time is coming next.</Text>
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
