import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PINNED_BOTTOM, PRIMARY_HEIGHT, PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupReady'>;

/** Board 22b (slice 14d): right after Start a group. No back button; Skip opens the group home. */
export default function GroupReadyScreen({ navigation, route }: Props) {
  const { groupId, groupName } = route.params;
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, PINNED_BOTTOM);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + PRIMARY_HEIGHT + 48 + space.xl }]}
      >
        <View style={styles.icon}>
          <Ionicons name="people-outline" size={44} color={colors.text} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {`${groupName} is ready`}
        </Text>
        <Text style={styles.lead}>
          Next, add a goal for the group. Everyone gets their own copy to log, and the group sees the total.
        </Text>
        <View style={styles.note}>
          <Text style={styles.noteText}>Invite people from Members when you're ready.</Text>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: bottom }]}>
        <TextLinkButton
          label="Skip for now"
          muted
          onPress={() => navigation.replace('Group', { groupId })}
        />
        <View style={styles.footerGap} />
        <PrimaryButton
          label="Add a group goal"
          onPress={() => navigation.replace('GroupGoalForm', { groupId, groupName, after: 'home' })}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  icon: {
    width: 96,
    height: 96,
    borderRadius: radius.card,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
    marginTop: space.xl,
  },
  lead: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  note: {
    marginTop: 28,
    borderRadius: radius.card,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: 14,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.blueText,
  },
  footer: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: 0,
  },
  footerGap: {
    height: 4,
  },
});
