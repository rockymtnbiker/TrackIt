import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InviteCodeForm } from '../components/InviteCodeForm';
import { BackCircle } from '../components/InviteParts';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { useCommunity } from '../context/CommunityContext';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, space } from '../theme';
import { afterPartnerAccepted } from './InviteAcceptScreen';

type Props = NativeStackScreenProps<CommunityStackParamList, 'InviteCode'>;

/**
 * Board InviteCode, opened from People's "Have a code?". Task screen: no bar, back circle. A partner
 * code goes on to Accept; a group code to board 47c (slice 14c).
 */
export default function InviteCodeScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { refreshConnections } = useCommunity();

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackCircle onPress={() => navigation.goBack()} />
      </View>
      <InviteCodeForm
        onNoCode={() => navigation.goBack()}
        onResult={(result) => {
          if (result.kind === 'group') {
            navigation.navigate('GroupJoin', { code: result.code, group: result.group });
            return;
          }
          if (result.kind === 'groupMember') {
            navigation.popTo('CommunityMain');
            navigation.navigate('Group', { groupId: result.groupId });
            return;
          }
          if (result.kind === 'found') {
            navigation.navigate('InviteAccept', {
              code: result.code,
              inviterName: result.lookup.inviterName,
              inviterLetters: result.lookup.inviterLetters,
              inviterId: result.lookup.inviterId,
            });
            return;
          }
          // Before the 12d migration the code connected straight away.
          void afterPartnerAccepted(navigation, refreshConnections, {
            inviterId: null,
            inviterName: result.inviterName,
          });
        }}
      />
    </KeyboardSafe>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
});
