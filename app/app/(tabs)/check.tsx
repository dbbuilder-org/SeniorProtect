import { View, StyleSheet, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';

export default function CheckScreen() {
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <SafeText variant="h1" style={styles.heading}>Check Something</SafeText>
        <SafeText variant="body" color="#616161" style={styles.sub}>
          Not sure if something is safe? Check it here.
        </SafeText>
        <BigButton
          title="Check a Text Message"
          onPress={() => router.push('/(tabs)/check-text')}
          style={styles.btn}
          accessibilityLabel="Check a text message for scams"
        />
        <BigButton
          title="Check an Email"
          onPress={() => router.push('/(tabs)/check-email')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check an email for scams"
        />
        <BigButton
          title="Check a Link"
          onPress={() => router.push('/(tabs)/check-url')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check a link or website for scams"
        />
        <BigButton
          title="Check a Phone Number"
          onPress={() => router.push('/(tabs)/check-phone')}
          style={styles.btn}
          variant="outline"
          accessibilityLabel="Check a phone number"
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { padding: 20, paddingTop: 24 },
  heading: { marginBottom: 4 },
  sub: { marginBottom: 24 },
  btn: { marginBottom: 12 },
});
