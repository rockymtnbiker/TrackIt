import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import Constants from 'expo-constants';
import { useCallback, useEffect, useState } from 'react';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FeedbackSheet } from '../components/FeedbackSheet';
import { TimePickerModal } from '../components/TimePickerModal';
import { SUPPORT_EMAIL } from '../constants/communitySafety';
import { MAYA_CHECKIN_OPTIONS, MAYA_DAILY } from '../constants/maya/daily';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { clockFromDate, dateAtClock } from '../lib/clock';
import { getAllGoals } from '../lib/goalTreeApi';
import { WEEKDAY_NAMES } from '../lib/goalDetailText';
import { calendarDayLabels } from '../lib/week';
import {
  getDisplayName,
  getStoredAgeRange,
  hasBirthdate,
  saveAgeRange,
  saveDisplayName,
  settingsAgeFromStored,
  type AgeRange,
  type SettingsAgeChoice,
} from '../lib/profileApi';
import { resetTips } from '../lib/tips';
import {
  DEFAULT_CHECKIN,
  ensureNotificationPermission,
  NOTIFICATION_DENIED_MESSAGE,
} from '../lib/reminders';
import type { MayaLevel, ReminderMode, WeekdayIndex, WeekStart } from '../lib/settingsApi';
import type { Goal } from '../types/goal';
import { formatTime } from '../utils/formatTime';

type Props = {
  navigation: {
    navigate: (
      screen: 'DeleteAccount' | 'Goal' | 'HowItWorks' | 'Learn' | 'CommunityGuidelines' | 'BlockedMembers',
      params?: { goalId: string; editReminder?: boolean },
    ) => void;
  };
};

const WEEK_OPTIONS: { value: WeekStart; label: string }[] = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
];

const REMINDER_OPTIONS: { value: ReminderMode; label: string }[] = [
  { value: 'daily', label: 'One daily check-in' },
  { value: 'per_goal', label: 'A reminder for each goal' },
];

const APP_VERSION = Constants.expoConfig?.version ?? '';

const AGE_OPTIONS: { value: SettingsAgeChoice; label: string }[] = [
  { value: 'under_13', label: 'Under 13' },
  { value: 'under_18', label: '13–17' },
  { value: '18_24', label: '18–24' },
  { value: '25_34', label: '25–34' },
  { value: '35_49', label: '35–49' },
  { value: '50_plus', label: '50+' },
  { value: 'prefer_not', label: 'Prefer not to say' },
];

function ChoiceRow<T extends string | number>({
  label,
  value,
  options,
  onChange,
  allowReselect = false,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  allowReselect?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value)?.label ?? '—';

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={styles.rowValue}>
          <Text style={styles.valueText}>{selected}</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </View>
      </Pressable>
      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.menuCard}>
            <Text style={styles.menuTitle}>{label}</Text>
            {options.map((option) => (
              <Pressable
                key={String(option.value)}
                onPress={() => {
                  setOpen(false);
                  if (allowReselect || option.value !== value) {
                    onChange(option.value);
                  }
                }}
                style={({ pressed }) => [
                  styles.choiceRow,
                  option.value === value && styles.choiceRowSelected,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.choiceText}>{option.label}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setOpen(false)} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message;
  }
  return fallback;
}

export default function ProfileScreen({ navigation }: Props) {
  const tabBarHeight = useFloatingTabBarHeight();
  const { user, signOut } = useAuth();
  const { settings, loading, updateSettings } = useSettings();
  const [signingOut, setSigningOut] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [savedName, setSavedName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [checkinPicker, setCheckinPicker] = useState(false);
  const [reflectionPicker, setReflectionPicker] = useState(false);
  const [reminderGoals, setReminderGoals] = useState<Goal[] | null>(null);
  const [ageChoice, setAgeChoice] = useState<SettingsAgeChoice | ''>('');
  // Accounts with a birthdate (version 2 sign-up) can't edit age range; the server locks it too.
  const [ageLocked, setAgeLocked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDisplayName()
      .then((name) => {
        if (cancelled) {
          return;
        }
        setDisplayName(name);
        setSavedName(name);
      })
      .catch((error) => {
        if (!cancelled) {
          Alert.alert(
            'Could not load display name',
            errorMessage(error, 'Display name was not loaded.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void hasBirthdate()
        .then((known) => {
          if (!cancelled) {
            setAgeLocked(known);
          }
        })
        .catch(() => {});
      void getStoredAgeRange()
        .then((stored) => {
          if (!cancelled) {
            setAgeChoice(settingsAgeFromStored(stored) ?? '');
          }
        })
        .catch((error) => {
          if (!cancelled) {
            Alert.alert(
              'Could not load your age range',
              errorMessage(error, 'Age range was not loaded.'),
            );
          }
        });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      if (settings.reminderMode !== 'per_goal') {
        return;
      }
      let cancelled = false;
      void getAllGoals()
        .then((nodes) => {
          if (cancelled) {
            return;
          }
          setReminderGoals(
            nodes
              .filter((node) => node.parentId == null && node.status === 'active')
              .sort((a, b) => a.sortOrder - b.sortOrder),
          );
        })
        .catch((error) => {
          console.warn('Failed to load goals for reminders', error);
          if (!cancelled) {
            setReminderGoals((current) => current ?? []);
          }
        });
      return () => {
        cancelled = true;
      };
    }, [settings.reminderMode]),
  );

  const persistDisplayName = async (value: string) => {
    const trimmed = value.trim();
    if (savingName) {
      return;
    }
    if (trimmed === savedName) {
      setDisplayName(savedName);
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      await saveDisplayName(trimmed);
      setDisplayName(trimmed);
      setSavedName(trimmed);
      setEditingName(false);
    } catch (error) {
      Alert.alert('Could not save', errorMessage(error, 'Display name was not saved.'));
    } finally {
      setSavingName(false);
    }
  };

  const chooseAge = async (choice: SettingsAgeChoice) => {
    if (choice === 'under_13') {
      Alert.alert('TrackIt is for people 13 and older.');
      return;
    }
    const next = choice as AgeRange;
    try {
      await saveAgeRange(next);
      setAgeChoice(next);
    } catch (error) {
      Alert.alert('Could not save your age range', errorMessage(error, 'Age range was not saved.'));
    }
  };

  const save = async (patch: Parameters<typeof updateSettings>[0]) => {
    try {
      await updateSettings(patch);
    } catch (error) {
      Alert.alert(
        'Could not save',
        error instanceof Error ? error.message : 'Settings were not saved.',
      );
    }
  };

  const setEvening = (on: boolean) => {
    void (async () => {
      if (on) {
        const granted = await ensureNotificationPermission();
        if (!granted) {
          Alert.alert('Notifications', NOTIFICATION_DENIED_MESSAGE);
        }
        await save({ checkinTime: settings.checkinTime ?? DEFAULT_CHECKIN });
        return;
      }
      await save({ checkinTime: null });
    })();
  };

  const showTipsAgain = () => {
    const userId = user?.id;
    if (!userId) {
      Alert.alert('Could not reset tips', 'Try again in a moment.');
      return;
    }
    void resetTips(userId).then((ok) => {
      if (ok) {
        Alert.alert('Tips will show again');
        return;
      }
      Alert.alert('Could not reset tips', 'Try again in a moment.');
    });
  };

  const confirmLogout = () => {
    if (signingOut) {
      return;
    }
    Alert.alert('Log out?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setSigningOut(true);
            const result = await signOut();
            if (result.error) {
              setSigningOut(false);
              Alert.alert('Log out failed', result.error);
            }
          })();
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#007aff" />
      </View>
    );
  }

  const initial = displayName.trim().charAt(0).toUpperCase();

  return (
    <>
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingBottom: 32 + tabBarHeight }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerCard}>
        <View style={styles.avatar}>
          {initial ? (
            <Text style={styles.avatarLetter}>{initial}</Text>
          ) : (
            <Ionicons name="person" size={28} color="#6B6B70" />
          )}
        </View>
        <View style={styles.headerText}>
          {editingName ? (
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              onEndEditing={(event) => {
                void persistDisplayName(event.nativeEvent.text);
              }}
              onSubmitEditing={(event) => {
                void persistDisplayName(event.nativeEvent.text);
              }}
              placeholder="Your name"
              placeholderTextColor="#c7c7cc"
              autoCapitalize="words"
              autoCorrect={false}
              autoFocus
              returnKeyType="done"
              style={styles.nameInput}
            />
          ) : (
            <Pressable
              onPress={() => setEditingName(true)}
              accessibilityRole="button"
              accessibilityLabel="Edit display name"
            >
              <Text style={[styles.displayName, !displayName.trim() && styles.namePlaceholder]}>
                {displayName.trim() || 'Your name'}
              </Text>
            </Pressable>
          )}
          <Text style={styles.email} numberOfLines={1}>
            {user?.email ?? '—'}
          </Text>
        </View>
      </View>

      <Text style={styles.section}>Subscription</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Free during testing</Text>
          <View style={styles.pill}>
            <Text style={styles.pillText}>Pro · Coming soon</Text>
          </View>
        </View>
      </View>

      <Text style={styles.section}>Settings</Text>
      <View style={styles.card}>
        {ageLocked ? null : (
          <>
            <ChoiceRow
              label="Age range"
              value={ageChoice}
              options={AGE_OPTIONS}
              allowReselect
              onChange={(choice) => {
                if (choice) {
                  void chooseAge(choice);
                }
              }}
            />
            <View style={styles.separator} />
          </>
        )}
        <ChoiceRow
          label="Week starts on"
          value={settings.weekStart}
          options={WEEK_OPTIONS}
          onChange={(weekStart) => void save({ weekStart })}
        />
        <View style={styles.separator} />
        <ChoiceRow
          label={MAYA_DAILY.checkIns}
          value={settings.mayaLevel}
          options={MAYA_CHECKIN_OPTIONS}
          onChange={(mayaLevel: MayaLevel) => void save({ mayaLevel })}
        />
        <View style={styles.separator} />
        <View style={styles.reflectionBlock}>
          <Text style={styles.rowLabel}>Weekly reflection</Text>
          <View style={styles.dayRow}>
            {calendarDayLabels().map((label, day) => {
              const selected = settings.reflectionDay === day;
              return (
                <Pressable
                  key={label}
                  onPress={() => {
                    if (!selected) {
                      void save({ reflectionDay: day as WeekdayIndex });
                    }
                  }}
                  style={({ pressed }) => [
                    styles.dayChip,
                    selected && styles.dayChipOn,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={WEEKDAY_NAMES[day]}
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.dayChipText, selected && styles.dayChipTextOn]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={styles.separator} />
        <Pressable
          onPress={() => setReflectionPicker(true)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Weekly reflection time"
        >
          <Text style={styles.rowLabel}>Time</Text>
          <Text style={styles.valueText}>
            {formatTime(dateAtClock(settings.reflectionTime, 19, 0))}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.section}>Reminders</Text>
      <View style={styles.card}>
        <ChoiceRow
          label="Reminders"
          value={settings.reminderMode}
          options={REMINDER_OPTIONS}
          onChange={(reminderMode) => void save({ reminderMode })}
        />
        {settings.reminderMode === 'per_goal' ? (
          reminderGoals === null ? (
            <ActivityIndicator color="#007aff" style={styles.badgeLoading} />
          ) : reminderGoals.length === 0 ? (
            <>
              <View style={styles.separator} />
              <Text style={styles.reminderNote}>Add a goal to set reminders.</Text>
            </>
          ) : (
            reminderGoals.map((goal) => {
              const title = goal.title.trim() || 'Untitled';
              const timeLabel = goal.reminderTime
                ? formatTime(dateAtClock(goal.reminderTime, 9, 0))
                : 'Off';
              return (
                <View key={goal.id}>
                  <View style={styles.separator} />
                  <Pressable
                    onPress={() =>
                      navigation.navigate('Goal', { goalId: goal.id, editReminder: true })
                    }
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`${title}, reminder ${timeLabel}`}
                  >
                    <Text style={styles.goalTitle} numberOfLines={1}>
                      {title}
                    </Text>
                    <View style={styles.goalReminderValue}>
                      <Text style={styles.valueText}>{timeLabel}</Text>
                      <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
                    </View>
                  </Pressable>
                </View>
              );
            })
          )
        ) : (
          <>
            <View style={styles.separator} />
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Evening check-in</Text>
              <Switch
                value={settings.checkinTime != null}
                onValueChange={setEvening}
                accessibilityLabel="Evening check-in"
              />
            </View>
            {settings.checkinTime != null ? (
              <>
                <View style={styles.separator} />
                <Pressable
                  onPress={() => setCheckinPicker(true)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Evening check-in time"
                >
                  <Text style={styles.rowLabel}>Time</Text>
                  <Text style={styles.valueText}>
                    {formatTime(dateAtClock(settings.checkinTime, 19, 0))}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </>
        )}
      </View>

      <Text style={styles.section}>Community</Text>
      <View style={styles.card}>
        <Pressable
          onPress={() => navigation.navigate('CommunityGuidelines')}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Community guidelines"
        >
          <Text style={styles.rowLabel}>Community guidelines</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </Pressable>
        <View style={styles.separator} />
        <Pressable
          onPress={() => {
            void Linking.openURL(`mailto:${SUPPORT_EMAIL}`);
          }}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Contact us"
        >
          <Text style={styles.rowLabel}>Contact us</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </Pressable>
        <View style={styles.separator} />
        <Pressable
          onPress={() => navigation.navigate('BlockedMembers')}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Blocked members"
        >
          <Text style={styles.rowLabel}>Blocked members</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </Pressable>
      </View>

      <Text style={styles.section}>Help</Text>
      <View style={styles.card}>
        <Pressable
          onPress={() => navigation.navigate('Learn')}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Learn"
        >
          <Text style={styles.rowLabel}>Learn</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </Pressable>
        <View style={styles.separator} />
        <Pressable
          onPress={showTipsAgain}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Show tips again"
        >
          <Text style={styles.rowLabel}>Show tips again</Text>
        </Pressable>
      </View>

      <Text style={styles.section}>Account</Text>
      <View style={styles.card}>
        <Pressable
          onPress={() => setFeedbackOpen(true)}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Send feedback"
        >
          <Text style={styles.rowLabel}>Send feedback</Text>
          <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
        </Pressable>
        <View style={styles.separator} />
        <Pressable
          onPress={confirmLogout}
          disabled={signingOut}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Log out"
        >
          {signingOut ? (
            <ActivityIndicator color="#ff3b30" />
          ) : (
            <Text style={styles.logout}>Log out</Text>
          )}
        </Pressable>
        <View style={styles.separator} />
        <Pressable
          onPress={() => navigation.navigate('DeleteAccount')}
          style={({ pressed }) => [styles.row, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Delete account"
        >
          <Text style={styles.logout}>Delete account</Text>
        </Pressable>
      </View>

      {APP_VERSION ? <Text style={styles.version}>Version {APP_VERSION}</Text> : null}
      {checkinPicker ? (
        <TimePickerModal
          title="Evening check-in"
          value={dateAtClock(settings.checkinTime ?? DEFAULT_CHECKIN, 19, 0)}
          onCancel={() => setCheckinPicker(false)}
          onConfirm={(date) => {
            setCheckinPicker(false);
            void save({ checkinTime: clockFromDate(date) });
          }}
        />
      ) : null}
      {reflectionPicker ? (
        <TimePickerModal
          title="Weekly reflection"
          value={dateAtClock(settings.reflectionTime, 19, 0)}
          onCancel={() => setReflectionPicker(false)}
          onConfirm={(date) => {
            setReflectionPicker(false);
            void save({ reflectionTime: clockFromDate(date) });
          }}
        />
      ) : null}
    </ScrollView>
    {feedbackOpen ? <FeedbackSheet onClose={() => setFeedbackOpen(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f2f2f7',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f2f2f7',
  },
  headerCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#e8f1ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    fontSize: 28,
    fontWeight: '600',
    color: '#007aff',
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  displayName: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111',
  },
  namePlaceholder: {
    color: '#c7c7cc',
    fontWeight: '400',
  },
  nameInput: {
    fontSize: 20,
    fontWeight: '600',
    color: '#111',
    paddingVertical: 0,
  },
  email: {
    fontSize: 15,
    color: '#8e8e93',
  },
  section: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: '#6B6B70',
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    marginBottom: 24,
    overflow: 'hidden',
  },
  badgeLoading: {
    margin: 16,
  },
  row: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowLabel: {
    fontSize: 17,
    color: '#111',
    flexShrink: 1,
  },
  rowValue: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  valueText: {
    fontSize: 17,
    color: '#8e8e93',
  },
  pill: {
    backgroundColor: '#ececf0',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6b6b70',
  },
  logout: {
    fontSize: 17,
    color: '#ff3b30',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#e5e5ea',
    marginLeft: 16,
  },
  reflectionBlock: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
    gap: 10,
  },
  dayRow: {
    flexDirection: 'row',
    gap: 4,
  },
  dayChip: {
    flex: 1,
    minHeight: 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f2f2f7',
  },
  dayChipOn: {
    backgroundColor: '#e8f1ff',
  },
  dayChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
  },
  dayChipTextOn: {
    color: '#007aff',
  },
  reminderNote: {
    fontSize: 15,
    lineHeight: 20,
    color: '#8e8e93',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  goalTitle: {
    flex: 1,
    fontSize: 17,
    color: '#111',
  },
  goalReminderValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  version: {
    fontSize: 13,
    color: '#8e8e93',
    textAlign: 'center',
    marginTop: -8,
  },
  pressed: {
    opacity: 0.55,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  menuCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  menuTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#111',
    marginBottom: 4,
  },
  choiceRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  choiceRowSelected: {
    backgroundColor: '#e8f1ff',
  },
  choiceText: {
    fontSize: 17,
    color: '#111',
  },
  cancelButton: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  cancelText: {
    fontSize: 17,
    color: '#007aff',
  },
});
