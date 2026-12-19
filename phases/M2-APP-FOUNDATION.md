# M2 — App Foundation
**Status:** Pending (blocked on M1)  
**Goal:** Every app screen is complete, correct, and connected to the real API. Three real gaps fixed: URL checking has no UI, photo mode sends fake base64, font size doesn't sync to server.

---

## What Exists (Better Than Expected)

After reading every screen:

| Screen | State |
|--------|-------|
| `login.tsx` | ✅ Complete — Clerk `useSignIn`, error handling, navigation |
| `register.tsx` | ✅ Complete — Clerk `useSignUp`, 2-step verification flow |
| `check-email.tsx` | ✅ Complete — thin wrapper over `CheckForm` |
| `check-text.tsx` | ✅ Complete — thin wrapper over `CheckForm` |
| `check-results.tsx` | ✅ Complete — Three Questions, signals, threat level styling |
| `sites.tsx` | ✅ Complete — 449 lines, search, category filter, favorites, local sites |
| `alerts.tsx` | ✅ Complete — FTC + news, pull-to-refresh, link confirmation |
| `settings.tsx` | ✅ Complete — font size control, sign out |
| `index.tsx` | ✅ Mostly complete — favorites, zip modal, quick-check buttons |

---

## Real Gaps (3 Confirmed)

### Gap 1: No URL Check Screen

The API has `POST /api/v1/check/url`. The app has no tab or entry point for URL checking. Users can check emails and texts but not links — despite links being one of the highest-volume scam vectors.

**Fix:** Add URL check to the existing `CheckForm` pattern + add a "Check a Link" entry on the home screen.

### Gap 2: Photo Mode Sends Base64 as Text (Fake Feature)

`CheckForm` has a photo/screenshot mode that encodes the image as base64 and sends it as a string: `` `[IMAGE SCREENSHOT]\n${imageBase64}` ``. The analysis engine then pattern-matches on the raw base64 string, which produces no useful signals. This is:
- A fake feature (it does nothing useful)
- A security concern per project guardrails ("NEVER accept base64-encoded image data in JSON")
- A bandwidth waste (base64 images are large)

**Fix:** Remove the photo mode from `CheckForm` and replace it with a clearly labeled "Coming Soon" note. OCR image analysis is planned for Milestone 3+ (server-side Whisper or Google Vision). Don't fake it.

### Gap 3: Font Size Preference Not Synced to Server

`settings.tsx` changes font size via `TextSizeContext` which saves to `AsyncStorage`. But `PUT /api/v1/user/profile` (added in M0) is never called. This means font size is device-local and resets on reinstall.

**Fix:** In `settings.tsx` after updating font size, call `api.updateProfile({ fontSizePreference: newStep })`.

---

## Changes

### 1. Remove Photo Mode from `CheckForm`

**`app/components/CheckForm.tsx`** — remove `InputMode`, `imageUri`, `imageBase64`, `pickImage`, `clearImage`, photo mode toggle, and photo preview. Replace the mode toggle section with a simple "Coming Soon" notice for image checking:

```typescript
// Remove from imports:
// import * as ImagePicker from 'expo-image-picker';
// import { Image, Pressable } from 'react-native';  (keep Pressable if used elsewhere)

// Remove state:
// const [inputMode, setInputMode] = useState<InputMode>('text');
// const [imageUri, setImageUri] = useState<string | null>(null);
// const [imageBase64, setImageBase64] = useState<string | null>(null);

// Replace modeToggle and photo section with:
<View style={styles.screenshotNotice}>
  <SafeText variant="caption" color="#757575" align="center">
    📷 Screenshot analysis coming soon — for now, type or paste the text content
  </SafeText>
</View>
```

Add to `CheckFormProps`: remove `subjectField` boolean — make it optional with default `false`.

The simplified `handleCheck`:
```typescript
async function handleCheck() {
  if (!content.trim()) return;
  setError('');
  setLoading(true);
  try {
    const metadata: { sender?: string; subject?: string } = {};
    if (sender) metadata.sender = sender;
    if (subject) metadata.subject = subject;

    const result = type === 'email'
      ? await api.checkEmail(content, metadata)
      : await api.checkText(content, metadata);

    router.push({ pathname: '/(tabs)/check-results', params: { data: JSON.stringify(result) } });
  } catch (err: any) {
    setError(err.message || 'Check failed. Please try again.');
  } finally {
    setLoading(false);
  }
}
```

### 2. Add URL Check Screen

**`app/app/(tabs)/check-url.tsx`** (new file):
```typescript
import { useState } from 'react';
import { View, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { SafeText } from '../../components/ui/SafeText';
import { BigButton } from '../../components/ui/BigButton';
import { Input } from '../../components/ui/Input';
import { LoadingSpinner } from '../../components/ui/LoadingSpinner';
import { api } from '../../lib/api';

export default function CheckUrlScreen() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCheck() {
    const trimmed = url.trim();
    if (!trimmed) return;
    const withProtocol = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`;
    setError('');
    setLoading(true);
    try {
      const result = await api.checkUrl(withProtocol);
      router.push({ pathname: '/(tabs)/check-results', params: { data: JSON.stringify(result) } });
    } catch (err: any) {
      setError(err.message || 'Could not check that link. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <LoadingSpinner message="Checking link..." />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SafeText variant="h1">Check a Link</SafeText>
          <SafeText variant="body" color="#616161" style={styles.desc}>
            Paste any link here and we'll check if it's safe before you open it.
          </SafeText>
          {error && (
            <View style={styles.errorBox}>
              <SafeText color="#B71C1C">{error}</SafeText>
            </View>
          )}
          <Input
            label="Link or Web Address"
            value={url}
            onChangeText={setUrl}
            placeholder="Paste the link here"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="Link to check"
            accessibilityHint="Paste the link or web address you want to check for safety"
          />
          <BigButton
            title="Check This Link"
            onPress={handleCheck}
            disabled={!url.trim()}
            accessibilityLabel="Check this link for scams"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  content: { padding: 20, paddingTop: 16 },
  desc: { marginTop: 2, marginBottom: 12 },
  errorBox: { backgroundColor: '#FFEBEE', padding: 12, borderRadius: 8, marginBottom: 12 },
});
```

### 3. Update Tab Layout — Replace Email Tab with URL, Collapse Check Screens

**`app/app/(tabs)/_layout.tsx`** — current tabs: Status, Alerts, Text, Email, Sites, Settings (6 tabs). Replace "Email" tab with "Link" tab since URL checking is more universal and the email check is accessible from home. Alternatively — keep all but add "Link":

**Preferred approach:** Add URL tab and keep the layout at 6. The tab bar comfortably fits 6 on most phones. The check-url screen goes where "Email" sits, or add it. A cleaner solution:

```
Status | Alerts | Check | Sites | Settings    ← 5 tabs
```

Where "Check" opens a screen with three big cards: "Check a Text", "Check an Email", "Check a Link" — eliminating the per-type tabs and reducing to 5.

**`app/app/(tabs)/check.tsx`** (new file) — Check hub:
```typescript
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
```

**`app/app/(tabs)/check-phone.tsx`** (new file — thin wrapper):
```typescript
import { useState } from 'react';
// Same pattern as check-url.tsx but calls api.checkPhone()
// Returns caution with ftc.gov guidance message
```

Update `_layout.tsx` to 5 tabs:
```typescript
// Remove: check-email, check-text as top-level tabs
// Add: check as the hub
// Keep: check-email, check-text, check-url, check-phone as hidden routes (href: null)

// New tab order: index | alerts | check | sites | settings
```

### 4. Add `checkPhone` and `updateProfile` to `api.ts`

**`app/lib/api.ts`** — add methods:
```typescript
async checkPhone(phoneNumber: string): Promise<CheckResult> {
  return this.fetch<CheckResult>('/api/v1/check/phone', {
    method: 'POST',
    body: JSON.stringify({ content: phoneNumber }),
    auth: true,
  });
}

async checkUrl(url: string): Promise<CheckResult> {
  return this.fetch<CheckResult>('/api/v1/check/url', {
    method: 'POST',
    body: JSON.stringify({ content: url }),
    auth: true,
  });
}

async updateProfile(data: { displayName?: string; fontSizePreference?: number }): Promise<UserProfile> {
  return this.fetch<UserProfile>('/api/v1/user/profile', {
    method: 'PUT',
    body: JSON.stringify(data),
    auth: true,
  });
}
```

Add proper return types using shared types:
```typescript
import type { CheckResult, TrustedSite, LocalSite, UserProfile, UserStats, ThreatCheck } from '@senior-protect/shared';
```

Replace `any[]` return types in `getSites`, `getLocalSites`, `getRecentChecks` with proper types.

### 5. Sync Font Size to Server

**`app/app/(tabs)/settings.tsx`** — in the font size change handler:
```typescript
async function handleFontSizeChange(newStep: number) {
  textSizeContext.setStep(newStep);
  // Persist to server (fire-and-forget; AsyncStorage is the source of truth on device)
  api.updateProfile({ fontSizePreference: newStep }).catch(() => {
    // Non-critical — AsyncStorage value persists on device
  });
}
```

On app startup (in `AuthContext` or `app/_layout.tsx`), load the server's `font_size_preference` and reconcile with AsyncStorage (server wins if both exist and differ).

### 6. Fix Zip Modal One-Time Behavior

**`app/app/(tabs)/index.tsx`** — the zip modal shows every time the home screen gains focus if `zipCode` state is empty. 

Fix: track whether the user has already been *asked* (not just whether they answered):
```typescript
const [zipPrompted, setZipPrompted] = useState(false);

// On initial load, check AsyncStorage:
const alreadyPrompted = await AsyncStorage.getItem('zip_modal_shown');
if (!alreadyPrompted && !storedZip) {
  setZipModalVisible(true);
  await AsyncStorage.setItem('zip_modal_shown', 'true');
}
```

The modal still shows on first launch. After any interaction (submit OR dismiss), it never shows automatically again. User can open it from Settings ("Update ZIP Code").

### 7. Add "Update ZIP Code" to Settings

**`app/app/(tabs)/settings.tsx`** — add an entry in the profile section:
```typescript
<Pressable
  style={styles.settingRow}
  onPress={() => setZipModalVisible(true)}
  accessibilityLabel="Update your ZIP code"
  accessibilityRole="button"
>
  <SafeText variant="body">ZIP Code</SafeText>
  <SafeText variant="body" color="#616161">{zipCode || 'Not set'}</SafeText>
</Pressable>
```

This requires extracting the zip modal into a shared component or using a navigation-based approach.

---

## Files to Create

```
app/app/(tabs)/check.tsx           — check hub (4 check type cards)
app/app/(tabs)/check-url.tsx       — URL check screen
app/app/(tabs)/check-phone.tsx     — phone check screen (caution stub)
```

## Files to Modify

```
app/components/CheckForm.tsx       — remove photo mode (base64 security issue)
app/app/(tabs)/_layout.tsx         — restructure to 5 tabs with check hub
app/app/(tabs)/index.tsx           — fix zip modal one-time behavior
app/app/(tabs)/settings.tsx        — sync font size to server, add zip update entry
app/lib/api.ts                     — add checkPhone, checkUrl, updateProfile; proper types
```

---

## Acceptance Criteria

- [ ] Tester can check a URL end-to-end (paste link → results with Three Questions)
- [ ] Tester can check a phone number (gets caution with ftc.gov guidance)
- [ ] Photo/screenshot mode removed from CheckForm; replaced with "coming soon" notice
- [ ] Zip modal appears once on first launch; never again unless opened from settings
- [ ] Changing font size in settings syncs to server
- [ ] `api.ts` uses `LocalSite`, `UserProfile`, `CheckResult` from shared types (no `any[]` returns)
- [ ] Tab bar shows 5 tabs: Status, Alerts, Check, Sites, Settings
- [ ] No TypeScript errors in app

---

## Commit Message

```
M2: App foundation — URL check, remove fake photo mode, fix zip modal, 5-tab layout

- Add check hub tab (check.tsx) with 4 check type cards
- Add check-url.tsx and check-phone.tsx screens
- Remove base64 photo mode from CheckForm (security concern, fake feature)
- Restructure tab bar from 6 to 5 tabs
- Fix zip modal: show once on first launch only
- Sync font size preference changes to server via PUT /user/profile
- Add checkPhone, checkUrl, updateProfile to api.ts
- Use shared types (LocalSite, UserProfile, ThreatCheck) throughout api.ts
```
