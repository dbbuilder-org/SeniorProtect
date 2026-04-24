import { Tabs } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

function TabIcon({ name, color, focused }: { name: keyof typeof Ionicons.glyphMap; color: string; focused: boolean }) {
  return (
    <View style={[styles.iconWrap, focused && styles.iconWrapFocused]}>
      <Ionicons name={name} size={22} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#FFFFFF',
        tabBarInactiveTintColor: '#FFFFFF',
        tabBarStyle: {
          backgroundColor: '#3A3A3C',
          borderTopWidth: 0,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Status',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="shield-half" color={focused ? '#C62828' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'Status',
          tabBarAccessibilityLabel: 'Status dashboard',
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="alert-circle" color={focused ? '#E65100' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'Alerts',
          tabBarAccessibilityLabel: 'Scam and fraud alerts',
        }}
      />
      <Tabs.Screen
        name="check"
        options={{
          title: 'Check',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="search" color={focused ? '#1565C0' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'Check',
          tabBarAccessibilityLabel: 'Check emails, texts, links, and phone numbers',
        }}
      />
      <Tabs.Screen
        name="sites"
        options={{
          title: 'Sites',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="shield-checkmark" color={focused ? '#2E7D32' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'Sites',
          tabBarAccessibilityLabel: 'Trusted websites directory',
        }}
      />
      <Tabs.Screen
        name="legacy"
        options={{
          title: 'My Story',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="book" color={focused ? '#7B1FA2' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'My Story',
          tabBarAccessibilityLabel: 'My Story — legacy memory capture',
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ focused }) => (
            <TabIcon name="settings" color={focused ? '#5E35B1' : '#FFFFFF'} focused={focused} />
          ),
          tabBarLabel: 'Settings',
          tabBarAccessibilityLabel: 'App settings',
        }}
      />
      {/* Hidden routes — accessible via push navigation from Check hub */}
      <Tabs.Screen name="check-email" options={{ href: null }} />
      <Tabs.Screen name="check-text" options={{ href: null }} />
      <Tabs.Screen name="check-url" options={{ href: null }} />
      <Tabs.Screen name="check-phone" options={{ href: null }} />
      <Tabs.Screen name="check-results" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    height: 28,
    borderRadius: 14,
  },
  iconWrapFocused: {
    backgroundColor: '#FFFFFF',
  },
});
