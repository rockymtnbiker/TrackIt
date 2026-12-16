import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LEARN_SECTIONS, type LearnVideo } from '../../constants/learnVideos';
import { useCoachAvailable } from '../../lib/useCoachAvailable';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';

type Props = NativeStackScreenProps<YouStackParamList, 'LearnVideos'>;

const SIDE = 20;

/** Learn: 20 short videos in 6 sections. Links live in constants/learnVideos.ts. */
export default function LearnVideosScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  // Coaches are named only to people who can book one.
  const coachAvailable = useCoachAvailable();
  const titleOf = (video: LearnVideo) =>
    coachAvailable ? video.title : (video.titleNoCoach ?? video.title);

  // No video opens yet: every row shows Coming soon until links are wired up.
  const open = (video: LearnVideo) => {
    Alert.alert(titleOf(video), 'Coming soon.');
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xxl }]}
      >
        <Text style={styles.title} accessibilityRole="header">
          Learn
        </Text>
        <Text style={styles.sub}>Short, plain, and skippable.</Text>
        {LEARN_SECTIONS.map((section) => (
          <View key={section.title}>
            <Text style={styles.header} accessibilityRole="header">
              {section.title}
            </Text>
            <View style={styles.rows}>
              {section.videos.map((video) => (
                <Pressable
                  key={video.id}
                  onPress={() => open(video)}
                  accessibilityRole="button"
                  accessibilityLabel={`${titleOf(video)}${video.url ? '' : ', coming soon'}`}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                >
                  <View style={styles.thumb}>
                    <Ionicons name="play" size={16} color={colors.muted} />
                  </View>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {titleOf(video)}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: SIDE,
    paddingBottom: space.sm,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: SIDE,
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  sub: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
  },
  header: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
    marginLeft: space.xs,
  },
  rows: {
    gap: space.sm,
  },
  row: {
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.card,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  thumb: {
    width: 52,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  pressed: {
    opacity: 0.7,
  },
});
