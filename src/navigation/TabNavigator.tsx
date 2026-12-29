import { Ionicons } from '@expo/vector-icons';
import {
  type BottomTabBarProps,
  type BottomTabNavigationEventMap,
  type BottomTabNavigationOptions,
  type BottomTabNavigatorProps,
  type BottomTabTypeBag,
} from '@react-navigation/bottom-tabs';
import {
  CommonActions,
  createNavigatorFactory,
  TabRouter,
  useNavigationBuilder,
  type NavigatorTypeBagBase,
  type ParamListBase,
  type StaticConfig,
  type TabActionHelpers,
  type TabNavigationState,
  type TabRouterOptions,
  type TypedNavigator,
  type NavigatorScreenParams,
} from '@react-navigation/native';
import { SafeAreaProviderCompat } from '@react-navigation/elements';
import { FloatingTabBar, FloatingTabBarHeightProvider } from './FloatingTabBar';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { CommunityProvider, useCommunity } from '../context/CommunityContext';
import { ReflectMayaProvider } from '../context/ReflectMayaContext';
import ChatScreen from '../screens/ChatScreen';
import MayaFlowScreen from '../screens/MayaFlowScreen';
import PartnerScreen from '../screens/PartnerScreen';
import DashboardScreen from '../screens/DashboardScreen';
import LearnArticleScreen from '../screens/LearnArticleScreen';
import LearnScreen from '../screens/LearnScreen';
import { HowItWorksReplayScreen } from '../screens/onboarding/HowItWorksScreen';
import WeeklyReflectionScreen from '../screens/WeeklyReflectionScreen';
import GoalScreen from '../screens/goal/GoalScreenV2';
import GoalAchievedScreen from '../screens/goal/GoalAchievedScreen';
import GoalClosedScreen from '../screens/goal/GoalClosedScreen';
import GoalSetupScreen from '../screens/GoalSetupScreen';
import CoachBookedScreen from '../screens/coach/CoachBookedScreen';
import CoachGoalPickScreen from '../screens/coach/CoachGoalPickScreen';
import CoachPickTimeScreen from '../screens/coach/CoachPickTimeScreen';
import CoachWeekFullScreen from '../screens/coach/CoachWeekFullScreen';
import InvitePartnerScreen from '../screens/InvitePartnerScreen';
import CreateGoalScreen from '../screens/CreateGoalScreen';
import { GoalAddedToast } from '../components/GoalAddedToast';
import TodayScreen from '../screens/TodayScreen';
import ProgressScreen from '../screens/progress/ProgressScreen';
import { ReflectWaitingProvider, useReflectWaiting } from '../lib/reflect/reflectWaiting';
import ReflectHubScreen from '../screens/reflect/ReflectHubScreen';
import WeekReflectedScreen from '../screens/reflect/WeekReflectedScreen';
import WrapUpScreen from '../screens/reflect/WrapUpScreen';
import { CreatePlaceholderScreen } from '../screens/PlaceholderScreens';
import YouStackNavigator, { youRouteShowsBar, type YouStackParamList } from './YouStackNavigator';
import { useAuth } from '../context/AuthContext';
import { useMyIconLetters } from '../lib/identity';
import { colors, fonts, radius } from '../theme';
import CommunityStackNavigator, { type CommunityStackParamList } from './CommunityStackNavigator';
import GoalsStackNavigator, {
  type ChatParams,
  type FinishParams,
  type GoalRouteParams,
  type InvitePartnerParams,
  type TodayStackParamList,
} from './GoalsStackNavigator';

export type RootTabParamList = {
  Today: NavigatorScreenParams<TodayStackParamList> | undefined;
  /** Progress: the week chart and the reflect flow (its stack shares Home's routes). */
  Progress: NavigatorScreenParams<TodayStackParamList> | undefined;
  Goals: undefined;
  Dashboard: NavigatorScreenParams<DashboardStackParamList> | undefined;
  Community: NavigatorScreenParams<CommunityStackParamList> | undefined;
  /** The + button. Its press opens the Create sheet (Today > CreateGoal); this screen is not shown. */
  Create: undefined;
  /** The letters circle: You and the screens opened from it. */
  You: NavigatorScreenParams<YouStackParamList> | undefined;
};

export type { TodayStackParamList };

/** Swipeable pages behind the bar, in this order (the Tab.Screen order): Home, Progress, People, You. */
const PAGE_ROUTES: readonly string[] = ['Today', 'Progress', 'Community', 'You'];
/** Full-screen routes that cover the bar. */
const FULL_SCREEN_ROUTES: readonly string[] = ['Create'];
/**
 * The bar hides while one of these is anywhere under the current screen in a tab's stack: the
 * Reflect hub pins its own button, and so do the goals and steps opened from it.
 */
const BARLESS_STACK_ROUTES: readonly string[] = ['ReflectHub', 'WrapUp', 'WeekReflected'];
/** Task screens that hide the bar while they are on top (the composer sits at the bottom). */
const TOP_BARLESS_ROUTES: readonly string[] = [
  'Chat',
  'ShareGoals',
  'InvitePartner',
  'InviteCode',
  'InviteAccept',
  'GroupInvite',
  'GroupJoin',
  'StartGroup',
  'GroupReady',
  'GroupGoalForm',
];
/** You is a top-level tab; which of its screens keep the bar is set in YouStackNavigator. */
const YOU_ROUTE = 'You';
// Every other route (version 1's Plan and Reflect) draws over the pages with the bar still showing.

export type DashboardStackParamList = {
  DashboardMain: undefined;
  WeeklyReflection: { weekStart: string; readOnly?: boolean };
  GoalSetup: undefined;
  Maya: undefined;
  Partner: { connectionId: string; name: string; partnerId: string | null; tab?: 'overview' | 'chat' };
  Goal: GoalRouteParams;
  GoalAchieved: FinishParams['GoalAchieved'];
  GoalClosed: FinishParams['GoalClosed'];
  Chat: ChatParams;
  InvitePartner: InvitePartnerParams;
  Learn: { tab?: 'plan' | 'do' | 'reflect' | 'connect' } | undefined;
  LearnArticle: { id: string };
  HowItWorks: undefined;
};

/**
 * Pages sit side by side in a normal scroll view and follow the finger.
 * The SwiftUI tab pager aborts on iOS 26 when a page holds a native-stack screen.
 */
function SlidingPager({ state, navigation, descriptors }: Omit<BottomTabBarProps, 'insets'>) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const offsetX = useRef(0);
  const widthRef = useRef(0);
  const placed = useRef(false);
  const initialOffset = useRef<{ x: number; y: number } | null>(null);
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const focused = state.routes[state.index];
  const nestedIndex =
    focused?.state && typeof focused.state.index === 'number' ? focused.state.index : 0;

  const pages = state.routes.filter((route) => PAGE_ROUTES.includes(route.name));
  const covers = state.routes.filter((route) => !PAGE_ROUTES.includes(route.name));
  const focusedPage = pages.findIndex((route) => route.key === focused?.key);
  const onPage = focusedPage >= 0;
  // While a covering route is open, the pager stays on the last page shown.
  const lastPage = useRef(Math.max(0, focusedPage));
  if (onPage) {
    lastPage.current = focusedPage;
  }
  const pageIndex = onPage ? focusedPage : lastPage.current;
  const nestedName =
    focused?.state && typeof focused.state.index === 'number'
      ? focused.state.routes[focused.state.index]?.name
      : undefined;
  // Slice 14g: the Chat tab of the Group and Partner screens hides the bar, as the Chat screen does.
  const nestedRoute =
    focused?.state && typeof focused.state.index === 'number'
      ? focused.state.routes[focused.state.index]
      : undefined;
  const onChatTab =
    (nestedName === 'Group' || nestedName === 'Partner') &&
    (nestedRoute?.params as { tab?: unknown } | undefined)?.tab === 'chat';
  const nestedIndexNow =
    focused?.state && typeof focused.state.index === 'number' ? focused.state.index : -1;
  const underBarless =
    focused?.state?.routes
      .slice(0, nestedIndexNow + 1)
      .some((nested) => BARLESS_STACK_ROUTES.includes(nested.name)) ?? false;
  const showBar =
    !FULL_SCREEN_ROUTES.includes(focused?.name ?? '') &&
    !underBarless &&
    !TOP_BARLESS_ROUTES.includes(nestedName ?? '') &&
    !onChatTab &&
    (focused?.name !== YOU_ROUTE || youRouteShowsBar(nestedName));

  if (initialOffset.current == null && frame.width > 0) {
    initialOffset.current = { x: pageIndex * frame.width, y: 0 };
  }

  useEffect(() => {
    if (frame.width <= 0) {
      return;
    }
    const target = pageIndex * frame.width;
    if (!placed.current) {
      placed.current = true;
      offsetX.current = target;
      widthRef.current = frame.width;
      return;
    }
    const widthChanged = widthRef.current !== frame.width;
    widthRef.current = frame.width;
    if (!widthChanged && Math.abs(offsetX.current - target) < 2) {
      return;
    }
    offsetX.current = target;
    scrollRef.current?.scrollTo({ x: target, y: 0, animated: !widthChanged });
  }, [frame.width, pageIndex]);

  const onPagerLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setFrame((current) =>
      current.width === width && current.height === height ? current : { width, height },
    );
  };

  const onSettle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (frame.width <= 0) {
      return;
    }
    const x = event.nativeEvent.contentOffset.x;
    offsetX.current = x;
    const next = Math.max(0, Math.min(pages.length - 1, Math.round(x / frame.width)));
    const route = pages[next];
    if (!route || route.key === focused?.key) {
      return;
    }
    navigation.dispatch({
      ...CommonActions.navigate(route.name),
      target: state.key,
    });
  };

  return (
    <SafeAreaProviderCompat style={styles.column}>
    <FloatingTabBarHeightProvider>
    <View style={styles.column}>
      <View style={styles.pager} onLayout={onPagerLayout}>
        {frame.width > 0 && frame.height > 0 ? (
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            disableIntervalMomentum
            directionalLockEnabled
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            scrollEnabled={onPage && nestedIndex === 0}
            contentInsetAdjustmentBehavior="never"
            contentOffset={initialOffset.current ?? undefined}
            onMomentumScrollEnd={onSettle}
            removeClippedSubviews={false}
            style={styles.pager}
          >
            {pages.map((route) => (
              <View
                key={route.key}
                collapsable={false}
                style={{ width: frame.width, height: frame.height, overflow: 'hidden' }}
              >
                {descriptors[route.key].render()}
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>
      {covers.map((route) => {
        const shown = route.key === focused?.key;
        return (
          <View
            key={route.key}
            collapsable={false}
            pointerEvents={shown ? 'auto' : 'none'}
            style={[StyleSheet.absoluteFill, { display: shown ? 'flex' : 'none' }]}
          >
            {descriptors[route.key].render()}
          </View>
        );
      })}
      {showBar ? (
        <GoalAddedToast
          onView={(goalId) => navigation.navigate('Today', { screen: 'Goal', params: { goalId } })}
        />
      ) : null}
      {showBar ? (
        <FloatingTabBar state={state} navigation={navigation} descriptors={descriptors} />
      ) : null}
    </View>
    </FloatingTabBarHeightProvider>
    </SafeAreaProviderCompat>
  );
}

function SlidingTabNavigator({
  id,
  initialRouteName,
  backBehavior,
  UNSTABLE_routeNamesChangeBehavior,
  children,
  layout,
  screenListeners,
  screenOptions,
  screenLayout,
  UNSTABLE_router,
}: BottomTabNavigatorProps) {
  const { state, descriptors, navigation, NavigationContent } = useNavigationBuilder<
    TabNavigationState<ParamListBase>,
    TabRouterOptions,
    TabActionHelpers<ParamListBase>,
    BottomTabNavigationOptions,
    BottomTabNavigationEventMap
  >(TabRouter, {
    id,
    initialRouteName,
    backBehavior,
    UNSTABLE_routeNamesChangeBehavior,
    children,
    layout,
    screenListeners,
    screenOptions,
    screenLayout,
    UNSTABLE_router,
  });

  return (
    <NavigationContent>
      <SlidingPager state={state} navigation={navigation} descriptors={descriptors} />
    </NavigationContent>
  );
}

function createSlidingTabNavigator<
  const ParamList extends ParamListBase,
  const NavigatorID extends string | undefined = string | undefined,
  const TypeBag extends NavigatorTypeBagBase = BottomTabTypeBag<ParamList, NavigatorID>,
  const Config extends StaticConfig<TypeBag> = StaticConfig<TypeBag>,
>(config?: Config): TypedNavigator<TypeBag, Config> {
  return createNavigatorFactory(SlidingTabNavigator)(config);
}

const Tab = createSlidingTabNavigator<RootTabParamList>();
const TodayStack = createNativeStackNavigator<TodayStackParamList>();
/** Opened from Ava's goal chat: covers its sheet, so the chat stays as it is underneath. */
const overAva = { headerShown: false, presentation: 'fullScreenModal' } as const;
const DashboardStack = createNativeStackNavigator<DashboardStackParamList>();

/** Keeps the same stack header chrome bottom tabs previously provided. */
function TodayStackNavigator() {
  return (
    <TodayStack.Navigator>
      <TodayStack.Screen
        name="TodayMain"
        component={TodayScreen}
        options={{ headerShown: false, title: 'Do', headerBackTitle: 'Do' }}
      />
      <TodayStack.Screen
        name="GoalSetup"
        component={GoalSetupScreen}
        options={{ title: 'Step 1 of 3', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="CreateGoal"
        component={CreateGoalScreen}
        options={{ presentation: 'modal', headerShown: false }}
      />
      <TodayStack.Screen
        name="Maya"
        component={MayaFlowScreen}
        options={{
          presentation: 'fullScreenModal',
          title: 'Ava',
          headerTitleAlign: 'center',
          headerBackVisible: false,
        }}
      />
      <TodayStack.Screen
        name="Goal"
        component={GoalScreen}
        options={{ title: '', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen name="GoalAchieved" component={GoalAchievedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <TodayStack.Screen name="GoalClosed" component={GoalClosedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <TodayStack.Screen
        name="InvitePartner"
        component={InvitePartnerScreen}
        options={({ route }) => (route.params?.overAva ? overAva : { headerShown: false })}
      />
      <TodayStack.Screen name="CoachBooking" component={CoachGoalPickScreen} options={overAva} />
      <TodayStack.Screen name="CoachWeekFull" component={CoachWeekFullScreen} options={overAva} />
      <TodayStack.Screen name="CoachPickTime" component={CoachPickTimeScreen} options={overAva} />
      <TodayStack.Screen
        name="CoachBooked"
        component={CoachBookedScreen}
        options={{ ...overAva, gestureEnabled: false }}
      />
      <TodayStack.Screen
        name="Chat"
        component={ChatScreen}
        options={{ headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="Learn"
        component={LearnScreen}
        options={{ title: 'Learn', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{ title: 'Learn', headerBackTitle: 'Learn', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="HowItWorks"
        component={HowItWorksReplayScreen}
        options={{ headerShown: false }}
      />
    </TodayStack.Navigator>
  );
}

/**
 * The Progress tab (bar chart): the week chart and goals, and the reflect flow, which hides the
 * bar (reflect screen, its goals, Wrap up, Week reflected). Back or finishing returns here.
 */
function ProgressStackNavigator() {
  return (
    <TodayStack.Navigator initialRouteName="ProgressMain">
      <TodayStack.Screen
        name="ProgressMain"
        component={ProgressScreen}
        options={{ headerShown: false }}
      />
      <TodayStack.Screen
        name="ReflectHub"
        component={ReflectHubScreen}
        options={{ headerShown: false }}
      />
      <TodayStack.Screen
        name="WrapUp"
        component={WrapUpScreen}
        options={{ headerShown: false }}
      />
      <TodayStack.Screen
        name="WeekReflected"
        component={WeekReflectedScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <TodayStack.Screen
        name="CreateGoal"
        component={CreateGoalScreen}
        options={{ presentation: 'modal', headerShown: false }}
      />
      <TodayStack.Screen
        name="Goal"
        component={GoalScreen}
        options={{ title: '', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen name="GoalAchieved" component={GoalAchievedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <TodayStack.Screen name="GoalClosed" component={GoalClosedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <TodayStack.Screen
        name="InvitePartner"
        component={InvitePartnerScreen}
        options={({ route }) => (route.params?.overAva ? overAva : { headerShown: false })}
      />
      <TodayStack.Screen name="CoachBooking" component={CoachGoalPickScreen} options={overAva} />
      <TodayStack.Screen name="CoachWeekFull" component={CoachWeekFullScreen} options={overAva} />
      <TodayStack.Screen name="CoachPickTime" component={CoachPickTimeScreen} options={overAva} />
      <TodayStack.Screen
        name="CoachBooked"
        component={CoachBookedScreen}
        options={{ ...overAva, gestureEnabled: false }}
      />
      <TodayStack.Screen
        name="Chat"
        component={ChatScreen}
        options={{ headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="Learn"
        component={LearnScreen}
        options={{ title: 'Learn', headerTitleAlign: 'center' }}
      />
      <TodayStack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{ title: 'Learn', headerBackTitle: 'Learn', headerTitleAlign: 'center' }}
      />
    </TodayStack.Navigator>
  );
}

function DashboardStackNavigator() {
  return (
    <ReflectMayaProvider>
    <DashboardStack.Navigator>
      <DashboardStack.Screen
        name="DashboardMain"
        component={DashboardScreen}
        options={{
          headerShown: false,
          title: 'Reflect',
          headerBackTitle: 'Reflect',
        }}
      />
      <DashboardStack.Screen
        name="WeeklyReflection"
        component={WeeklyReflectionScreen}
        options={{
          presentation: 'fullScreenModal',
          title: 'Weekly reflection',
          headerTitleAlign: 'center',
          headerBackVisible: false,
        }}
      />
      <DashboardStack.Screen
        name="GoalSetup"
        component={GoalSetupScreen}
        options={{ title: 'Step 1 of 3', headerTitleAlign: 'center' }}
      />
      <DashboardStack.Screen
        name="Maya"
        component={MayaFlowScreen}
        options={{
          presentation: 'fullScreenModal',
          title: 'Ava',
          headerTitleAlign: 'center',
          headerBackVisible: false,
        }}
      />
      <DashboardStack.Screen
        name="Goal"
        component={GoalScreen}
        options={{ title: '', headerTitleAlign: 'center' }}
      />
      <DashboardStack.Screen name="GoalAchieved" component={GoalAchievedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <DashboardStack.Screen name="GoalClosed" component={GoalClosedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <DashboardStack.Screen
        name="InvitePartner"
        component={InvitePartnerScreen}
        options={{ headerShown: false }}
      />
      <DashboardStack.Screen
        name="Chat"
        component={ChatScreen}
        options={{ headerTitleAlign: 'center' }}
      />
      <DashboardStack.Screen
        name="Partner"
        component={PartnerScreen}
        options={({ route }) => ({
          title: route.params.name,
          headerTitleAlign: 'center',
        })}
      />
      <DashboardStack.Screen
        name="Learn"
        component={LearnScreen}
        options={{ title: 'Learn', headerTitleAlign: 'center' }}
      />
      <DashboardStack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{ title: 'Learn', headerBackTitle: 'Learn', headerTitleAlign: 'center' }}
      />
      <DashboardStack.Screen
        name="HowItWorks"
        component={HowItWorksReplayScreen}
        options={{ headerShown: false }}
      />
    </DashboardStack.Navigator>
    </ReflectMayaProvider>
  );
}

function TabScreens() {
  const { hasAttention } = useCommunity();
  const { waiting } = useReflectWaiting();
  const { user } = useAuth();
  // His icon letters (Your icon, 66); the first letter of his name until he picks some.
  const letter = useMyIconLetters(user?.id);

  return (
    <Tab.Navigator
      initialRouteName="Today"
      backBehavior="history"
      detachInactiveScreens={false}
      screenOptions={{
        headerShown: false,
        lazy: false,
        animation: 'none',
        tabBarActiveTintColor: colors.card,
        tabBarInactiveTintColor: colors.text,
      }}
    >
      {/* TEMP: remove when replaced. Version 1 Plan; no bar button, opened from the You placeholder. */}
      <Tab.Screen name="Goals" component={GoalsStackNavigator} options={{ tabBarLabel: 'Plan' }} />
      <Tab.Screen
        name="Today"
        component={TodayStackNavigator}
        options={{
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Progress"
        component={ProgressStackNavigator}
        options={{
          tabBarLabel: 'Progress',
          // The same blue dot as People: last week or the week before is waiting to be reflected.
          tabBarBadge: waiting.length > 0 ? 1 : undefined,
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={size} color={color} />
          ),
        }}
      />
      {/* TEMP: remove when replaced. Version 1 Reflect; no bar button. */}
      <Tab.Screen
        name="Dashboard"
        component={DashboardStackNavigator}
        options={{ tabBarLabel: 'Reflect' }}
      />
      <Tab.Screen
        name="Community"
        component={CommunityStackNavigator}
        options={{
          tabBarLabel: 'People',
          // The bar draws a blue dot for a badge; the number is not shown.
          tabBarBadge: hasAttention ? 1 : undefined,
          tabBarIcon: ({ focused, color, size }) => (
            <Ionicons name={focused ? 'people' : 'people-outline'} size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Create"
        component={CreatePlaceholderScreen}
        listeners={({ navigation }) => ({
          // The + opens the Create sheet over Home instead of switching to this tab.
          tabPress: (e) => {
            e.preventDefault();
            navigation.navigate('Today', { screen: 'CreateGoal' });
          },
        })}
        options={{
          tabBarLabel: 'Create a goal',
          tabBarIcon: ({ color, size }) => <Ionicons name="add" size={size + 4} color={color} />,
        }}
      />
      <Tab.Screen
        name="You"
        component={YouStackNavigator}
        options={{
          tabBarLabel: 'You',
          tabBarIcon: ({ color, size }) =>
            letter ? (
              <Text style={[styles.letter, { color }]}>{letter}</Text>
            ) : (
              <Ionicons name="person-outline" size={size} color={color} />
            ),
        }}
      />
    </Tab.Navigator>
  );
}

export default function TabNavigator() {
  return (
    <CommunityProvider>
      <ReflectWaitingProvider>
        <TabScreens />
      </ReflectWaitingProvider>
    </CommunityProvider>
  );
}

const styles = StyleSheet.create({
  column: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  letter: {
    fontWeight: fonts.bold,
    fontSize: 18,
  },
});
