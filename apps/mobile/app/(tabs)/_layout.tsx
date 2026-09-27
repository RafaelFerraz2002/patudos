import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { type ColorValue } from 'react-native';
import { UnreadBell } from '@/features/notifications/UnreadBell';
import { MIN_TOUCH, useTheme } from '@/theme';

type IconName = keyof typeof Ionicons.glyphMap;

interface TabIconProps {
  name: IconName;
  focusedName: IconName;
  color: ColorValue;
  focused: boolean;
}

function TabIcon({ name, focusedName, color, focused }: TabIconProps) {
  return <Ionicons name={focused ? focusedName : name} size={26} color={color} />;
}

export default function TabLayout() {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          minHeight: MIN_TOUCH + 12,
        },
        tabBarLabelStyle: { fontSize: 12 },
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.feed'),
          tabBarAccessibilityLabel: t('tabs.feed'),
          headerRight: () => <UnreadBell />,
          tabBarIcon: (p) => <TabIcon {...p} name="home-outline" focusedName="home" />,
        }}
      />
      <Tabs.Screen
        name="map"
        options={{
          title: t('tabs.map'),
          tabBarAccessibilityLabel: t('tabs.map'),
          tabBarIcon: (p) => <TabIcon {...p} name="map-outline" focusedName="map" />,
        }}
      />
      <Tabs.Screen
        name="lost-found"
        options={{
          title: t('tabs.lostFound'),
          tabBarLabel: t('tabs.lostFoundTab'),
          tabBarAccessibilityLabel: t('tabs.lostFound'),
          tabBarButtonTestID: 'tab-lost-found',
          tabBarIcon: (p) => (
            <TabIcon {...p} name="alert-circle-outline" focusedName="alert-circle" />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tabs.profile'),
          tabBarAccessibilityLabel: t('tabs.profile'),
          tabBarIcon: (p) => <TabIcon {...p} name="person-outline" focusedName="person" />,
        }}
      />
    </Tabs>
  );
}
