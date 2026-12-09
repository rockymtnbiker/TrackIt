import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showActionSheet } from '../../components/showActionSheet';
import { TimeWheelSheet } from '../../components/TimeWheelSheet';
import { useSettings } from '../../context/SettingsContext';
import { dateAtClock } from '../../lib/clock';
import { WEEKDAY_NAMES } from '../../lib/goalDetailText';
import {
  getGroupNotifyModes,
  saveGroupNotifyMode,
  type GroupNotifyMode,
} from '../../lib/groupNotifyApi';
import { listMyGroups, type MyGroup } from '../../lib/groupsApi';
import {
  DEFAULT_NOTIFICATION_PREFS,
  getNotificationPrefs,
  saveNotificationPrefs,
  type NotificationPrefs,
} from '../../lib/notificationPrefsApi';
import { registerPushToken, watchPushDiagnostic } from '../../lib/pushTokens';
import {
  DEFAULT_CHECKIN,
  ensureNotificationPermission,
  notificationPermission,
  rebuildReminders,
} from '../../lib/reminders';
import type { WeekdayIndex } from '../../lib/settingsApi';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { formatTime } from '../../utils/formatTime';

type Props = NativeStackScreenProps<YouStackParamList, 'Notifications'>;

type Choice = 'daily' | 'per_goal' | 'off';

const CHOICES: { key: Choice; label: string }[] = [
  { key: 'daily', label: 'Daily check-in' },
  { key: 'per_goal', label: 'Per goal' },
  { key: 'off', label: 'Off' },
];

const DAY_CHIPS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const GROUP_MODE_LABEL: Record<GroupNotifyMode, string> = {
  instant: 'Right away',
  summary: 'Daily summary',
};

/**
 * Settings > Notifications (boards 30, 30b, 30c; journey 11). Reminders Off is saved as a daily
 * check-in with no time. The People toggles are saved now and used by server push later.
 */
export default function NotificationSettingsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings, updateSettings } = useSettings();
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [phoneOff, setPhoneOff] = useState(false);
  /** iOS has never been asked: the "Allow notifications" banner with Turn on. */
  const [phoneUnasked, setPhoneUnasked] = useState(false);
  const [sheet, setSheet] = useState<'checkin' | 'reflection' | null>(null);
  const [reflectionDay, setReflectionDay] = useState<WeekdayIndex>(settings.reflectionDay);
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [groupModes, setGroupModes] = useState<Map<string, GroupNotifyMode>>(new Map());
  // TEMPORARY 17b diagnostic: remove.
  const [pushStatus, setPushStatus] = useState('');
  useEffect(() => watchPushDiagnostic(setPushStatus), []);

  const choice: Choice =
    settings.reminderMode === 'per_goal' ? 'per_goal' : settings.checkinTime ? 'daily' : 'off';

  const checkPhone = useCallback(() => {
    void notificationPermission().then((status) => {
      setPhoneOff(status === 'denied');
      setPhoneUnasked(status === 'undetermined');
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      checkPhone();
      let cancelled = false;
      void getNotificationPrefs().then((next) => {
        if (!cancelled) {
          setPrefs(next);
        }
      });
      void Promise.all([listMyGroups().catch(() => [] as MyGroup[]), getGroupNotifyModes()]).then(
        ([mine, modes]) => {
          if (!cancelled) {
            setGroups(mine);
            setGroupModes(modes);
          }
        },
      );
      return () => {
        cancelled = true;
      };
    }, [checkPhone]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkPhone();
      }
    });
    return () => subscription.remove();
  }, [checkPhone]);

  /** Asks iOS the first time something is turned on; a "no" shows the banner. */
  const askPhone = async () => {
    const granted = await ensureNotificationPermission();
    const status = granted ? 'granted' : await notificationPermission();
    setPhoneOff(status === 'denied');
    setPhoneUnasked(status === 'undetermined');
    if (granted) {
      void registerPushToken();
    }
  };

  /** The "Allow notifications" banner: shows the iOS prompt, then reminders and the push token. */
  const turnOn = async () => {
    const granted = await ensureNotificationPermission();
    const status = granted ? 'granted' : await notificationPermission();
    setPhoneOff(status === 'denied');
    setPhoneUnasked(status === 'undetermined');
    if (granted) {
      void rebuildReminders();
      void registerPushToken();
    }
  };

  const pickGroupMode = (group: MyGroup) => {
    const modes: GroupNotifyMode[] = ['instant', 'summary'];
    showActionSheet(
      group.name,
      modes.map((mode) => GROUP_MODE_LABEL[mode]),
      (index) => {
        const mode = modes[index];
        if (!mode) {
          return;
        }
        setGroupModes((current) => new Map(current).set(group.id, mode));
        void askPhone();
        void saveGroupNotifyMode(group.id, mode);
      },
      [],
    );
  };

  const choose = (next: Choice) => {
    if (next === choice) {
      return;
    }
    if (next === 'off') {
      void updateSettings({ reminderMode: 'daily', checkinTime: null });
      return;
    }
    void askPhone();
    if (next === 'per_goal') {
      void updateSettings({ reminderMode: 'per_goal' });
      return;
    }
    void updateSettings({ reminderMode: 'daily', checkinTime: settings.checkinTime ?? DEFAULT_CHECKIN });
  };

  const setPref = (key: keyof NotificationPrefs, on: boolean) => {
    const next = { ...prefs, [key]: on };
    setPrefs(next);
    if (on) {
      void askPhone();
    }
    void saveNotificationPrefs(next).then(() => {
      if (key === 'reflectionOn' || key === 'nudgesOn') {
        void rebuildReminders();
      }
    });
  };

  const timeText = (clock: string | null, fallbackHour: number) =>
    formatTime(dateAtClock(clock ?? '', fallbackHour, 0));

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
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}>
        <Text style={styles.title} accessibilityRole="header">
          Notifications
        </Text>

        {phoneUnasked ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              Allow notifications so TrackIt can send your reminders and tell you when a partner
              writes.
            </Text>
            <Pressable
              onPress={() => void turnOn()}
              accessibilityRole="button"
              style={({ pressed }) => [styles.bannerLink, pressed && styles.pressed]}
            >
              <Text style={styles.bannerLinkText}>Turn on</Text>
            </Pressable>
          </View>
        ) : null}
        {phoneOff ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              TrackIt can't send reminders because notifications are off on your phone.
            </Text>
            <Pressable
              onPress={() => void Linking.openSettings()}
              accessibilityRole="link"
              style={({ pressed }) => [styles.bannerLink, pressed && styles.pressed]}
            >
              <Text style={styles.bannerLinkText}>Turn on in Settings</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.header}>REMINDERS</Text>
        <View style={styles.segment} accessibilityRole="tablist">
          {CHOICES.map((item) => {
            const on = item.key === choice;
            return (
              <Pressable
                key={item.key}
                onPress={() => choose(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.segmentItem, on && styles.segmentItemOn]}
              >
                <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{item.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {choice === 'daily' ? (
          <Row
            title="Check-in time"
            subtitle="Only if something is left that day"
            onPress={() => setSheet('checkin')}
            end={<ValueChevron value={timeText(settings.checkinTime, 20)} />}
          />
        ) : (
          <Text style={styles.note}>
            {choice === 'per_goal'
              ? "Set a reminder time on each goal's Details screen. It is skipped if that goal is done for the day."
              : 'No reminders from TrackIt, except the ones below.'}
          </Text>
        )}

        <Text style={styles.header}>WEEKLY</Text>
        <Row
          title="Weekly reflection"
          subtitle="Reminds you to look back on the week"
          end={<Toggle label="Weekly reflection" on={prefs.reflectionOn} onChange={(on) => setPref('reflectionOn', on)} />}
        />
        {prefs.reflectionOn ? (
          <Row
            title="Day and time"
            onPress={() => {
              setReflectionDay(settings.reflectionDay);
              setSheet('reflection');
            }}
            end={
              <ValueChevron
                value={`${WEEKDAY_NAMES[settings.reflectionDay]} ${timeText(settings.reflectionTime, 19)}`}
              />
            }
          />
        ) : null}

        <Text style={styles.header}>PEOPLE</Text>
        <Row
          title="Messages and invites"
          subtitle="Sent right away"
          end={
            <Toggle
              label="Messages and invites"
              on={prefs.peopleMessagesOn}
              onChange={(on) => setPref('peopleMessagesOn', on)}
            />
          }
        />
        <Row
          title="Partner and group activity"
          subtitle="Kudos and wins right away; group summary once a day"
          end={
            <Toggle
              label="Partner and group activity"
              on={prefs.peopleActivityOn}
              onChange={(on) => setPref('peopleActivityOn', on)}
            />
          }
        />

        {groups.length > 0 ? (
          <>
            <Text style={styles.header}>GROUP MESSAGES</Text>
            <Text style={styles.note}>Right away, or one summary at 7:00 PM.</Text>
            {groups.map((group) => (
              <Row
                key={group.id}
                title={group.name}
                onPress={() => pickGroupMode(group)}
                end={<ValueChevron value={GROUP_MODE_LABEL[groupModes.get(group.id) ?? 'instant']} />}
              />
            ))}
          </>
        ) : null}

        <Text style={styles.header}>OTHER</Text>
        <Row
          title="Gentle nudges"
          subtitle="If you have been away"
          end={<Toggle label="Gentle nudges" on={prefs.nudgesOn} onChange={(on) => setPref('nudgesOn', on)} />}
        />
        {/* TEMPORARY 17b diagnostic: remove. */}
        <Text style={styles.diagnostic} selectable>
          Push: {pushStatus}
        </Text>
      </ScrollView>

      <TimeWheelSheet
        visible={sheet === 'checkin'}
        title="Check-in time"
        subtitle="Only if something is left that day"
        value={settings.checkinTime}
        fallbackHour={20}
        onClose={() => setSheet(null)}
        onDone={(clock) => {
          setSheet(null);
          void updateSettings({ reminderMode: 'daily', checkinTime: clock });
        }}
      />
      <TimeWheelSheet
        visible={sheet === 'reflection'}
        title="Weekly reflection"
        subtitle="Day and time for the reminder"
        value={settings.reflectionTime}
        fallbackHour={19}
        onClose={() => setSheet(null)}
        onDone={(clock) => {
          setSheet(null);
          void updateSettings({ reflectionDay, reflectionTime: clock });
        }}
      >
        <View style={styles.days}>
          {DAY_CHIPS.map((label, index) => {
            const on = index === reflectionDay;
            return (
              <Pressable
                key={label}
                onPress={() => setReflectionDay(index as WeekdayIndex)}
                accessibilityRole="button"
                accessibilityLabel={WEEKDAY_NAMES[index]}
                accessibilityState={{ selected: on }}
                style={[styles.day, on && styles.dayOn]}
              >
                <Text style={[styles.dayText, on && styles.dayTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </TimeWheelSheet>
    </View>
  );
}

function Row({
  title,
  subtitle,
  end,
  onPress,
}: {
  title: string;
  subtitle?: string;
  end: ReactNode;
  onPress?: () => void;
}) {
  const body = (
    <>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
      </View>
      {end}
    </>
  );
  if (!onPress) {
    return <View style={styles.row}>{body}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

function ValueChevron({ value }: { value: string }) {
  return (
    <View style={styles.valueWrap}>
      <Text style={styles.value}>{value}</Text>
      <Ionicons name="chevron-forward" size={16} color={colors.outline} />
    </View>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Switch
      value={on}
      onValueChange={onChange}
      trackColor={{ false: colors.outline, true: colors.blue }}
      thumbColor={colors.bg}
      ios_backgroundColor={colors.outline}
      accessibilityLabel={label}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg + space.xs,
    height: tap,
    justifyContent: 'center',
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
    paddingHorizontal: space.lg + space.xs,
  },
  title: {
    marginTop: space.lg,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  banner: {
    marginTop: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  bannerText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  bannerLink: {
    minHeight: tap,
    justifyContent: 'center',
  },
  bannerLinkText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  header: {
    marginTop: 20,
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 0.5,
  },
  segment: {
    marginTop: space.sm,
    flexDirection: 'row',
    padding: space.xs,
    borderRadius: 24,
    backgroundColor: colors.fill,
  },
  segmentItem: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemOn: {
    backgroundColor: colors.card,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  segmentTextOn: {
    color: colors.text,
  },
  note: {
    marginTop: space.sm,
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
  },
  row: {
    marginTop: space.sm,
    minHeight: 56,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowSubtitle: {
    marginTop: 2,
    fontSize: 12,
    color: colors.muted,
  },
  valueWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  value: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  days: {
    marginTop: space.lg,
    flexDirection: 'row',
    gap: 6,
  },
  day: {
    flex: 1,
    height: tap,
    borderRadius: radius.md,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayOn: {
    backgroundColor: colors.blue,
  },
  dayText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  dayTextOn: {
    color: colors.card,
  },
  // TEMPORARY 17b diagnostic: remove.
  diagnostic: {
    marginTop: space.xl,
    fontSize: 11,
    lineHeight: 15,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
