# SeniorProtect Legacy Feature — Product & Technical Specification

## The Core Idea

SeniorProtect's mission is **protection**. We protect seniors from scams, phishing, and fraud. But there is a category of loss we haven't addressed — the most irreversible one of all.

When a senior dies, their voice goes silent. Their stories — the ones never written down, the small ones they told at dinner, the way they laughed, the phrases only they used — disappear. No firewall protects against that. No alert can recover it.

The **Legacy** feature extends SeniorProtect's protection mission to cover memory itself:

> *Protect your finances. Protect your information. Protect your web searches. And now — protect your story.*

This is not a bolt-on product. It is the natural culmination of what SeniorProtect already does: stand beside seniors and their families as a trusted companion.

---

## Why This Is the Killer Feature

### 1. The Scam Connection Is Real

AI voice cloning scams targeting seniors are growing rapidly. A scammer clones a grandchild's voice and calls grandma in a panic: "I'm in jail, I need $3,000, don't tell Mom." It works because grandma has no reference point — she has never catalogued what her grandchild sounds like, what they would say, what they would *never* say.

Legacy solves this. Once we know enough about a senior's family — their communication styles, their values, their phrases — we can flag when something "doesn't sound right." This is protection in the deepest sense.

### 2. The Trust Is Already There

Our users already trust SeniorProtect with their email content, their browsing habits, their financial contacts. Asking them to also share their memories is a natural extension. We aren't a new app — we're a trusted companion taking on a new responsibility.

### 3. The Lock-In Is Profound

A scam-checking app can be replaced by another scam-checking app. A repository of someone's voice, stories, and personality — built up over months of daily questions — cannot be replaced. It is the most powerful retention mechanism imaginable, and it creates genuine value.

### 4. The Market Is Underserved

LegaciesAI and similar apps ask families to sit a grandparent down for a structured interview. That's a high-commitment ask. SeniorProtect's approach — **one gentle question per day, built into the morning routine** — is frictionless by design. Seniors already open SeniorProtect to check a suspicious link. We just add "Good morning, Dorothy. Here's today's question."

---

## The Voice-First Principle

**Seniors understand conversation. They do not understand forms.**

Every other senior app treats text input as the primary modality and voice as an accessibility add-on. We invert this entirely. Voice — both directions — is the primary interface. Typing is the alternative.

This applies across the entire app, not just Legacy:

| Feature | Without Voice | With Voice |
|---------|--------------|------------|
| Legacy question | Read text, type answer | Hear question, speak answer |
| Scam check | Paste URL/text, read results | Speak suspicious content, hear verdict |
| Alert | Read notification, open app | Hear spoken summary on notification open |
| Trusted sites | Read list, tap to open | Hear site names, say "Open that one" |
| Check results | Read Three Questions | Hear Three Questions explained aloud |

The voice persona is consistent throughout: warm, patient, unhurried. It uses the senior's first name. It never says "Error." It adapts.

---

## Product Design

### Entry Point: The "My Story" Tab

Add a fifth tab to the existing tab bar: **My Story**.

The tab icon should feel warm — a book, a heart, a family silhouette. Not a database icon.

### Daily Question Flow (Voice-First)

**One question per day.** Not a session, not an interview — a morning moment.

**With voice enabled (default for Legacy subscribers):**
```
[App opens to My Story tab]
App speaks: "Good morning, Dorothy. Are you ready for today's question?"

[Senior taps Yes or says "Yes"]
App speaks: "Here it is..."
[Brief musical chime]
App speaks the question: "What did your house smell like when you came 
                          home from school?"
[1.5 second pause — generous thinking time]

[Listening indicator appears — waveform animation]
[Senior speaks their memory — as long as they want]
[3 seconds of silence → auto-stops]

App: "That's a beautiful memory. Would you like to add anything?"
Senior: "No, I think that's good."
App: "Your story is saved. You've shared 14 memories now. 
      Your family will treasure this one."
```

**With voice disabled or text preferred:**
```
┌─────────────────────────────────────┐
│  Good morning, Dorothy.             │
│                                     │
│  Today's question:                  │
│                                     │
│  ┌─────────────────────────────┐    │
│  │ "What did your house smell  │    │
│  │  like when you came home    │    │
│  │  from school?"              │    │
│  └─────────────────────────────┘    │
│                                     │
│  🔊 [Hear this question]            │
│                                     │
│  [ 🎤  Speak your answer ]          │
│  [ ✍️   Write instead ]             │
│                                     │
│  [ Not today — remind me tomorrow ] │
└─────────────────────────────────────┘
```

**Follow-up hints** (spoken or shown after initial response):
> "Wonderful. Would you like to say a little more? For instance — who else was in the house when you came home?"

These are drawn from the question's `followUpHints` array, served only for lower-emotional-weight questions. Deeper questions get space; lighter questions get gentle prompts.

**After responding:**
```
┌─────────────────────────────────────┐
│  ✓ Your story is safe.              │
│                                     │
│  "14 memories shared"               │
│  Your family will love this.        │
│                                     │
│  [ Hear it back ]  [ Done ]         │
└─────────────────────────────────────┘
```

"Hear it back" plays the senior's own recorded audio (or TTS of their text response) — a quiet, meaningful moment.

**Rules:**
- Maximum 1 question per day (never overwhelm)
- Skip is always available, no guilt, no follow-up about why
- Questions served in curated order; senior can also browse any question
- Voice and text responses are equal — never position one as better
- No minimum response length — even one sentence is captured
- Target response time: 2–5 minutes

### Spoken Scam Check (Voice Extension of Protection)

On the Home tab, the existing "Check This" input gets a microphone button alongside it.

**Flow:**
1. Senior taps the mic
2. App: *"What would you like me to check?"*
3. Senior describes or reads the suspicious content aloud
4. Whisper transcribes → existing analysis engine processes → result narrated back

**Spoken result example:**
> *"Dorothy, I looked at this message. It has three warning signs. Let me answer the Three Questions. Who is this from? The message claims to be from Social Security Administration. What do they want? They want you to call a number and provide your Social Security number. Should you trust this? No — Social Security never sends texts asking for your number. This is a known scam. I've saved this to your alerts. Would you like me to explain anything else?"*

This is the Three Questions framework made truly accessible — heard, not read.

### "My Story" — The Collected View

A scrollable timeline of captured memories, organized by category. Each entry:
- The question (smaller text, italicized)
- The response — with a **▶ Play** button if audio exists; otherwise the text
- A warmly AI-generated one-line summary
- The date

The senior can tap any entry to hear it read back to them (TTS of text, or their own audio).

### Family Sharing

A senior generates a **Family Access Link** — a unique token. Family members get read-only access. No account required.

Family view includes: questions, responses (audio + text), personality summary, key quotes. Private entries are hidden.

---

## The Question Bank

### Design Philosophy

Eight thematic categories, ordered from comfortable (childhood, humor) to deeper (values, legacy messages). Daily cadence moves through categories over ~90 days before cycling to follow-ups.

Questions must:
- Evoke a specific memory, not an abstract reflection (concrete > philosophical)
- Be answerable in a 2–5 minute audio response
- Use plain, warm language
- Never presuppose wealth, education level, or geography
- Work equally well spoken aloud as read on screen

### The Eight Categories

**1. Your Roots** *(Questions 1–15)*
Early life, home, family, food, neighborhood, traditions
- "What did your house smell like when you came home from school?"
- "What did your family do on Sunday mornings?"
- "What's the best meal you ever ate as a child?"
- "Who in your family did you feel most understood by?"
- "What was your neighborhood like — who were the neighbors you knew best?"
- "Did your family have any sayings or rules that stuck with you?"
- "What did your bedroom look like as a kid?"
- "What was your town known for?"
- "Were you more like your mother or your father — and how?"
- "What's a tradition from your childhood you wish had continued?"
- "What did your parents worry about most?"
- "What did Saturday mornings feel like when you were ten?"
- "Who was the funniest person in your family?"
- "What did you call your grandparents, and what do you remember most about them?"
- "What's a smell that instantly takes you back to childhood?"

**2. Coming of Age** *(Questions 16–28)*
Adolescence, identity, independence, first experiences
- "What did you want to be when you grew up — and did it change?"
- "What's the first thing you remember saving money for?"
- "Who was your best friend in your teens, and what did you do together?"
- "What's the first thing you did that made you feel like an adult?"
- "Was there a teacher or coach who changed how you saw yourself?"
- "What was happening in the world when you were a teenager that felt huge at the time?"
- "What's something you got in trouble for as a teenager?"
- "What music meant the most to you when you were young?"
- "Did you ever do something brave when you were young — something that surprised even you?"
- "What's advice you got when you were young that turned out to be wrong?"
- "What did you dream your life would look like at 30?"
- "What's the first trip you took on your own?"
- "Who was your first real crush, and what happened?"

**3. Love & Family** *(Questions 29–43)*
Relationships, marriage, parenthood, friendship, loss
- "How did you meet [spouse/partner], and what did you notice first?"
- "What surprised you most about being married?"
- "What did you and [spouse] disagree about the most — and how did you handle it?"
- "What was the moment you knew you were in love?"
- "What do you wish you'd known before becoming a parent?"
- "What's something your children said or did that stopped you cold — in the best way?"
- "Who is the friend you've known the longest, and what keeps you close?"
- "What's the hardest thing about losing someone you love?"
- "What do you know now about love that you wish you'd known at 25?"
- "Is there someone you've lost who you think about all the time?"
- "What's a thing you and [spouse/partner] laughed about that no one else would understand?"
- "What's the most important thing you tried to teach your children?"
- "How has your idea of family changed over your lifetime?"
- "Who in your life has surprised you the most — in a good way?"
- "What do you know about friendship that took you a long time to learn?"

**4. Work & Purpose** *(Questions 44–55)*
Career, contribution, money, hard work
- "What was your first real job, and what did you learn from it?"
- "What's the hardest work you've ever done — and were you proud of it?"
- "Did you ever do a job you loved? What made it good?"
- "What did you sacrifice for your work — and was it worth it?"
- "What's something you built, made, or accomplished that you're still proud of?"
- "Who was the best boss you ever had — what made them good?"
- "What did you think work was about when you were young, and how did that change?"
- "What do you know about money now that you didn't know at the start?"
- "Is there work you wish you'd done — a path you didn't take?"
- "What did your work mean to your identity — how much of who you were was tied to it?"
- "What's the best professional advice you ever received?"
- "What would you tell someone just starting out in life?"

**5. Hard Times & Triumphs** *(Questions 56–67)*
Resilience, struggle, survival, recovery
- "What's the hardest period of your life — and what got you through it?"
- "What's something you failed at that ended up being important?"
- "Has your faith — in God, in people, in yourself — ever been seriously tested?"
- "What's a time you were afraid and did it anyway?"
- "Did you ever have to start over? What did that feel like?"
- "What's something you survived that you don't think enough people know about?"
- "Who showed up for you when things were really hard?"
- "What did you learn about yourself from the worst times?"
- "Is there something you'd do differently if you could? Why?"
- "What kept you going when giving up would have been easier?"
- "What does resilience actually feel like from the inside?"
- "What's something hard that turned out to be a gift in disguise?"

**6. Joy & Laughter** *(Questions 68–77)*
Humor, delight, pleasure, play
- "What's the funniest thing that ever happened to you?"
- "What has always made you laugh — no matter what?"
- "What's a hobby or passion that's brought you real joy?"
- "What's the best vacation or trip you remember?"
- "What's a small, ordinary pleasure you've always loved?"
- "Is there a movie, book, or song that means something deep to you — and why?"
- "What did you do for fun before there was television? Before the internet?"
- "What's a family memory that still makes everyone laugh?"
- "What are you genuinely proud of getting good at?"
- "If you could do one thing just for the pure joy of it, what would it be?"

**7. Your Voice** *(Questions 78–88)*
The personality-capture category — speech patterns, phrases, mannerisms, texture. Designed specifically for audio responses. The STT transcript and audio file together form the richest part of the behavioral voice profile.
- "What's a saying your mother or father used all the time — one that stuck with you?"
- "Do you have expressions or sayings that are just yours — things your family knows you by?"
- "Tell me about a time everything went sideways — but use your own words, in your own way."
- "What's something people always get wrong about you at first?"
- "How do you comfort someone who's upset? What do you actually say?"
- "What's a piece of advice you've given so many times you should just record it once?"
- "If you were leaving a voicemail for your grandchildren to hear in 30 years, what would you say?" *(voice-only prompt — audio only, no text alternative)*
- "Tell me about your hands — what have they done?"
- "Say a prayer or a blessing that matters to you, in your own words." *(voice-only)*
- "Tell me the story of your name — where it came from, what it means to you."
- "Describe yourself the way your best friend would describe you."

**8. Your Legacy** *(Questions 89–100)*
Reflection, meaning, messages, final wisdom
- "What do you want people to know about you that they might not?"
- "What's the most important thing you believe — about life, about people?"
- "What have you changed your mind about over the years?"
- "Is there something you never got to say to someone who mattered?"
- "What do you hope your children or grandchildren inherit from you — not things, but qualities?"
- "What has love meant in your life?"
- "What would you want said about you at your memorial?"
- "If you could send a letter to your ten-year-old self, what would it say?"
- "What's something about you that your grandchildren don't know but should?"
- "What does a good life look like — based on the one you've lived?"
- "What's the last thing you want to say to the people you love, right now, today?"
- "Is there a story you've never told — one that's yours to give?"

### Question Metadata

```typescript
interface LegacyQuestion {
  id: number;
  category: LegacyCategory;
  questionText: string;
  audioAssetPath: string;        // pre-generated TTS audio file (served statically)
  voiceOnly: boolean;            // Category 7 prompts — audio required, no text alt
  followUpHints: string[];       // spoken after response: "Would you like to add..."
  emotionalWeight: 1 | 2 | 3;   // 1=easy, 2=moderate, 3=deep
  estimatedMinutes: number;
  tags: string[];
  servedAfterCount: number;      // don't serve until N questions answered
}
```

---

## Voice Interface Architecture

### Philosophy: Two Directions, One Voice

**TTS (app → senior):** The app speaks. Every significant piece of content the app wants the senior to read should also be speakable. This is not a screen reader — it is a deliberate, warm narration designed for the content.

**STT (senior → app):** The senior speaks. Every place the app currently requires typing should accept speech. This is not dictation — it is conversation.

### TTS Engine

**Provider:** OpenAI TTS API (`tts-1-hd`)
**Voice:** `nova` (warm, female, clear articulation — tests best with older listeners) or `shimmer` (softer). Offer both as a setting.
**Speed:** Default `0.9x` — slightly slower than normal speech. User-adjustable: `0.75x / 0.9x / 1.0x / 1.1x`.
**Format:** `mp3` for streaming playback via `expo-av`.

**Pre-generated audio (static assets):**
All 100 question texts are pre-generated at build/deploy time and served as static files. At ~50 words per question × $0.015/1K chars, the entire question bank costs under $1.00 to generate once. Questions never change, so this cost is incurred once.

```
server/public/audio/questions/001.mp3   ← "What did your house smell like..."
server/public/audio/questions/002.mp3   ← "What did your family do on Sunday..."
...
server/public/audio/questions/100.mp3
```

**Common UI phrases** (also pre-generated):
```
audio/ui/good-morning-{name}.mp3        ← personalized on first login
audio/ui/question-intro.mp3             ← "Here it is..."
audio/ui/follow-up-1.mp3               ← "Would you like to add anything?"
audio/ui/follow-up-2.mp3               ← "Wonderful. Would you like to say more?"
audio/ui/saved.mp3                     ← "Your story is saved."
audio/ui/check-intro.mp3               ← "What would you like me to check?"
audio/ui/check-thinking.mp3            ← "Let me look at that..."
```

**On-demand TTS** (generated per request, cached for session):
- Check result narrations (Three Questions spoken)
- Alert summaries
- AI-generated memory summaries ("Hear it back")
- "My Story" narrative playback
- Personality profile summary

**Caching strategy:** On-demand TTS results are cached server-side by content hash (Redis, TTL 24h). The same check result text won't be re-generated for the same content.

### STT Engine

**Provider:** OpenAI Whisper API (`whisper-1`)

Whisper is the right choice for this user base:
- Trained on diverse speech including older voices, accented speech, slower speech rates
- Handles background noise gracefully (TV on, noisy environments)
- Strong with partial sentences and hesitations ("Well, I — it was a Tuesday, I think")
- No streaming required — full response then transcribe

**Recording:** `expo-av` → `.m4a` at 22kHz → upload to server → Whisper → transcript text

**Silence detection:** Auto-stop after 3 seconds of silence (configurable in settings: 2s / 3s / 5s for those who need more thinking time between sentences).

**Confidence display:** While transcribing, show "Listening..." then "Writing it down..." — never show raw confidence scores to the senior.

**Failure handling:** If transcription fails or confidence is below 0.6: *"I didn't quite catch all of that. Would you like to try again, or write your answer instead?"* — never just silently fail or show an error code.

### The Conversational Loop (Legacy)

The daily question flow is a dialogue, not a form submission:

```
1. App speaks question (from pre-generated audio asset)
2. 1.5s pause (thinking time — do not rush)
3. Waveform listening indicator appears
4. Senior speaks (auto-stops 3s after silence)
5. App: "Writing it down..." (Whisper transcribing)
6. App speaks follow-up hint (if emotional_weight ≤ 2)
7. Senior responds or says "No, that's all"
8. App: "Your story is saved."
9. Optional: "Would you like to hear it back?"
```

Short-circuit: if the senior says "skip", "not today", or "next time" at any point in steps 1–4, the question is skipped with no friction.

### The Conversational Loop (Protection Check)

```
1. Senior taps mic icon on Home screen
2. App: "What would you like me to check?"
3. Senior describes suspicious content (email, text, call, link)
4. Whisper transcribes → intent classified → analysis engine runs
5. App speaks Three Questions verdict:
   "I looked at that. [Who is this from?] [What do they want?] [Should you trust this?]"
6. App: "I've saved this to your alerts. Would you like anything else?"
```

The Three Questions response is always narrated in this conversational format — never just "DANGER: threat score 87." The spoken result is generated on-demand via TTS.

### Companion Mode

A full-screen, voice-first interface for seniors who prefer minimal visual interaction. Activated in settings or via a long-press on the My Story tab icon.

In Companion Mode, the visual UI collapses to three elements:
```
┌─────────────────────────────────────┐
│                                     │
│   [Question text — 28pt, centered,  │
│    4:5 dark-on-light contrast]      │
│                                     │
│         🔊 Hear it again            │
│           (80px touch target)       │
│                                     │
│    ┌──────────────────────────┐     │
│    │   🎤  TAP TO ANSWER      │     │
│    │   (hold to keep talking) │     │
│    │   (140px touch target)   │     │
│    └──────────────────────────┘     │
│                                     │
│    [Skip for today — 60px target]   │
└─────────────────────────────────────┘
```

The app narrates every state transition:
- *"Here is today's question."* → speaks question
- *"I'm listening."* → waveform indicator
- *"Got it. Would you like to add more?"* → pause, wait
- *"Your memory is saved. Thank you, Dorothy."*

Companion Mode also works for the protection check: the home screen collapses to a single giant microphone button with *"TAP TO CHECK SOMETHING."*

### Voice Settings

Stored in `users` table as a `voice_settings` JSONB column:

```typescript
interface VoiceSettings {
  ttsEnabled: boolean;                      // master toggle (default: true for Legacy)
  ttsVoice: 'nova' | 'shimmer' | 'onyx';   // warm female / soft female / warm male
  ttsSpeed: 0.75 | 0.9 | 1.0 | 1.1;
  autoPlayQuestions: boolean;               // speak question on open (default: true)
  autoStartListening: boolean;              // mic opens after question plays (default: false — require tap)
  silenceTimeoutSeconds: 2 | 3 | 5;        // how long to wait before auto-stop
  companionModeEnabled: boolean;
  sttEnabled: boolean;                      // allow voice input (default: true)
  speakerOutput: boolean;                   // speaker vs. earpiece
}
```

The Voice Settings screen is its own dedicated settings panel — not buried in a general settings menu. For Legacy subscribers it appears as *"Voice & Listening"* with a prominent entry point.

### New Voice App Components

```
app/components/voice/VoicePlayer.tsx      — TTS playback: play/pause/speed/replay
app/components/voice/VoiceRecorder.tsx    — STT: waveform, auto-silence, transcribe
app/components/voice/VoiceInput.tsx       — short STT for navigation and check input
app/contexts/VoiceContext.tsx             — voice settings, current playback state, TTS queue
app/app/legacy/companion.tsx              — Companion Mode full-screen layout
app/app/(tabs)/settings/voice.tsx         — Voice Settings panel
```

`VoiceContext` manages the TTS queue — preventing two audio clips from playing simultaneously, and allowing the senior to say "stop" at any point.

### New Server Routes (Voice)

```
POST /api/v1/voice/speak          — generate TTS for dynamic content; returns audio URL
POST /api/v1/voice/transcribe     — STT: accepts multipart audio, returns transcript
GET  /api/v1/voice/settings       — get user voice settings
PUT  /api/v1/voice/settings       — update voice settings
```

Static question audio files are served from `server/public/audio/questions/` — no route needed.

### Cost Analysis

| Feature | Provider | Cost per use | Monthly per user |
|---------|----------|-------------|-----------------|
| Legacy question (pre-gen) | OpenAI TTS one-time | ~$0.75 total | $0 |
| Check result narration | OpenAI TTS on-demand | ~$0.009/check | ~$0.09 (10 checks/day) |
| Legacy voice response | Whisper STT | $0.018/response (3 min) | ~$0.54 (1/day) |
| Protection voice input | Whisper STT | $0.003/check (30s) | ~$0.03 |
| **Total per Premium user** | | | **~$0.66/month** |

At $7.99/mo premium, voice costs represent ~8% of revenue. Acceptable.

---

## Technical Architecture

### New Database Tables

**Migration: `005_legacy.sql`**

```sql
-- Add voice settings to users
ALTER TABLE users ADD COLUMN voice_settings JSONB;

-- The question bank (seeded, not user-editable)
CREATE TABLE legacy_questions (
  id                SERIAL PRIMARY KEY,
  category          VARCHAR(50) NOT NULL,
  question_text     TEXT NOT NULL,
  audio_asset_path  TEXT,                    -- path to pre-generated TTS file
  voice_only        BOOLEAN DEFAULT FALSE,
  follow_up_hints   TEXT[],
  emotional_weight  SMALLINT DEFAULT 1 CHECK (emotional_weight BETWEEN 1 AND 3),
  estimated_minutes SMALLINT DEFAULT 3,
  tags              TEXT[],
  served_after_count SMALLINT DEFAULT 0,
  is_active         BOOLEAN DEFAULT TRUE,
  display_order     INT NOT NULL
);

-- Per-user session state
CREATE TABLE legacy_sessions (
  id                   SERIAL PRIMARY KEY,
  user_id              VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_active_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  questions_answered   INT DEFAULT 0,
  personality_profile  JSONB,
  profile_generated_at TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Individual responses
CREATE TABLE legacy_responses (
  id                        SERIAL PRIMARY KEY,
  user_id                   VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id               INT NOT NULL REFERENCES legacy_questions(id),
  response_text             TEXT,              -- text or Whisper transcript
  audio_path                TEXT,              -- storage path for raw audio
  audio_duration_seconds    INT,
  transcription_confidence  FLOAT,
  ai_summary                TEXT,              -- 1-2 sentence synthesis
  key_quotes                TEXT[],
  emotional_tone            VARCHAR(50),
  personality_tags          JSONB,
  is_private                BOOLEAN DEFAULT FALSE,
  responded_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, question_id)
);

-- Family sharing tokens
CREATE TABLE legacy_share_tokens (
  id         SERIAL PRIMARY KEY,
  user_id    VARCHAR(255) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      VARCHAR(64) NOT NULL UNIQUE,
  label      VARCHAR(100),
  expires_at TIMESTAMPTZ,
  view_count INT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_legacy_responses_user ON legacy_responses(user_id, responded_at DESC);
CREATE INDEX idx_legacy_sessions_user ON legacy_sessions(user_id);
```

### New Server Routes

```
-- Legacy content
GET    /api/v1/legacy/question/today     — today's question with audio_asset_path
GET    /api/v1/legacy/questions          — browse all questions (paginated, by category)
GET    /api/v1/legacy/responses          — user's captured story (paginated)
POST   /api/v1/legacy/responses          — submit text or audio response
PUT    /api/v1/legacy/responses/:id      — edit/update a response
DELETE /api/v1/legacy/responses/:id      — remove a response
GET    /api/v1/legacy/profile            — synthesized personality profile
POST   /api/v1/legacy/profile/generate   — trigger AI profile synthesis
POST   /api/v1/legacy/share              — create family share token
GET    /api/v1/legacy/share/:token       — public family view (no auth required)
DELETE /api/v1/legacy/share/:id          — revoke share token

-- Voice
POST   /api/v1/voice/speak               — generate TTS for dynamic content
POST   /api/v1/voice/transcribe          — STT: multipart audio → transcript
GET    /api/v1/voice/settings            — get user voice settings
PUT    /api/v1/voice/settings            — update voice settings
```

Static question audio: `GET /audio/questions/:id.mp3` — served from Express static middleware.

### AI Integration

**Claude** via `@anthropic-ai/sdk`:

**Per-response analysis** (Claude Haiku — fast, cheap, runs after each submission):
```typescript
// server/src/services/legacy/responseAnalyzer.ts
// Input: question text + response text (or Whisper transcript)
// Output: { summary, keyQuotes[], emotionalTone, personalityTags }
// Minimum response length for analysis: 50 words
```

**Personality profile synthesis** (Claude Sonnet — triggered at 10, 25, 50, 100 responses):
```typescript
// server/src/services/legacy/profileSynthesizer.ts
// Input: all user responses aggregated
// Output: PersonalityProfile stored as JSONB
interface PersonalityProfile {
  coreValues: string[];
  communicationStyle: string;
  emotionalTone: string;
  wisdomThemes: string[];
  speechPatterns: string[];          // extracted from transcripts
  personalityTraits: {
    openness: number;                // 1-10
    conscientiousness: number;
    extraversion: number;
    agreeableness: number;
    resilience: number;
  };
  uniqueCharacteristics: string[];
  narrativeSummary: string;          // 2-3 paragraph "who this person is"
}
```

**"My Story" narrative** (Claude Sonnet — on-demand):
- 800–1500 word narrative, first or third person (user chooses)
- Sections: Roots → Coming of Age → Love & Family → Life's Work → Hard Times → What Brings Joy → Wisdom → Legacy
- Can be read back to the senior via TTS, or exported as PDF

**Check result narration** (Claude Haiku — existing check flow):
- Reformats existing Three Questions output into conversational speech
- Example: transforms `{ whoIsThisFrom: "Medicare", whatDoTheyWant: "Your Medicare ID", shouldITrust: false }` → natural spoken paragraph

### New App Screens

```
app/app/(tabs)/legacy.tsx              — My Story tab (daily question card + recent memories)
app/app/legacy/question.tsx            — question + voice/text response flow
app/app/legacy/companion.tsx           — Companion Mode full-screen
app/app/legacy/browse.tsx              — browse all questions by category
app/app/legacy/response.tsx            — single memory view + audio playback
app/app/legacy/profile.tsx             — personality profile
app/app/legacy/share.tsx               — manage family sharing tokens
app/app/legacy/family-view.tsx         — public family view (token-gated, no auth)
app/app/(tabs)/settings/voice.tsx      — Voice & Listening settings panel
```

### New Shared Types

Add to `shared/src/types.ts`:
```typescript
export enum LegacyCategory {
  Roots = 'roots',
  ComingOfAge = 'coming_of_age',
  LoveAndFamily = 'love_and_family',
  WorkAndPurpose = 'work_and_purpose',
  HardTimes = 'hard_times',
  JoyAndLaughter = 'joy_and_laughter',
  YourVoice = 'your_voice',
  YourLegacy = 'your_legacy'
}

export interface LegacyQuestion {
  id: number;
  category: LegacyCategory;
  questionText: string;
  audioAssetPath: string;
  voiceOnly: boolean;
  followUpHints: string[];
  emotionalWeight: 1 | 2 | 3;
  estimatedMinutes: number;
  tags: string[];
}

export interface LegacyResponse {
  id: number;
  questionId: number;
  question: LegacyQuestion;
  responseText?: string;
  audioPath?: string;
  audioDurationSeconds?: number;
  transcriptionConfidence?: number;
  aiSummary?: string;
  keyQuotes: string[];
  emotionalTone?: string;
  isPrivate: boolean;
  respondedAt: string;
}

export interface PersonalityProfile {
  coreValues: string[];
  communicationStyle: string;
  emotionalTone: string;
  wisdomThemes: string[];
  speechPatterns: string[];
  personalityTraits: {
    openness: number;
    conscientiousness: number;
    extraversion: number;
    agreeableness: number;
    resilience: number;
  };
  uniqueCharacteristics: string[];
  narrativeSummary: string;
  generatedAt: string;
  responseCount: number;
}

export interface VoiceSettings {
  ttsEnabled: boolean;
  ttsVoice: 'nova' | 'shimmer' | 'onyx';
  ttsSpeed: 0.75 | 0.9 | 1.0 | 1.1;
  autoPlayQuestions: boolean;
  autoStartListening: boolean;
  silenceTimeoutSeconds: 2 | 3 | 5;
  companionModeEnabled: boolean;
  sttEnabled: boolean;
  speakerOutput: boolean;
}
```

---

## The Protection Connection

### Behavioral Voice Profile

After 20+ responses (text or audio), we build a **behavioral voice profile** — not biometric, behavioral:

- Topics the senior returns to (grandchildren, church, the garden, the old neighborhood)
- Phrases they use and conspicuously don't use ("she would never say 'wire money'")
- Names of real people in their life (cross-referenceable against suspicious "family emergency" messages)
- Their emotional register (urgent vs. calm, formal vs. familiar)
- How they ask for things vs. how they express concern

**Use case — AI Voice Clone Scam:**
> *"Dorothy, someone called claiming to be your grandson Michael and asked for $2,000. Based on your stories, Michael lives in Chicago and you've mentioned he never calls for money. Here are three questions only the real Michael would know the answer to..."*

This is behavioral context as protection. Not biometric verification — "here's what you know about Michael, drawn from your own stories."

**Use case — Grandparent Impersonation:**
If a text arrives claiming to be from Dorothy, but it uses phrases or requests completely inconsistent with her established communication style, alert the family: *"This message claims to be from Dorothy, but it uses language she's never used in our records."*

This adds a new signal type `IMPERSONATION_RISK` to the check engine, connecting Legacy data to `check.ts` and `alerts.ts`.

### Cross-Feature Integration

| Legacy Feature | Protection Feature | Connection |
|---|---|---|
| Personality profile | Scam detection | Unusual requests vs. known values |
| Captured family names | Phishing | "Your son Michael" — do we know Michael? |
| Audio responses | Voice clone scams | Behavioral baseline |
| Speech patterns | Impersonation detection | Does this message sound like her? |
| Voice-only Q7 answers | Voice verification | Behavioral fingerprint for family members |

---

## UX Principles (Senior-First + Voice)

Extending the existing SeniorProtect accessibility standards:

**Visual:**
1. 18pt minimum text, 28pt for questions in Legacy
2. 60px minimum touch targets, 80px for primary actions, 140px for mic button in Companion Mode
3. 7:1 contrast ratio — never sacrifice for aesthetics
4. Never more than one primary action per screen

**Voice:**
5. **TTS is the default narration** — every significant UI text has a spoken equivalent
6. **STT is the default input for Legacy** — typing is the backup, never the expectation
7. **Silence is respected** — 3 seconds before auto-stop; 5 seconds in Companion Mode
8. **Failures are warm** — *"I didn't quite catch that"* not *"Speech recognition error"*
9. **Speed is adjustable** — 0.75x is real; some seniors need it
10. **Voice is optional** — some seniors have hearing aids with Bluetooth incompatibility; the full app works without voice

**Emotional:**
11. **One thing at a time** — one question per day; one check per session; never a list
12. **No judgment, no grade** — every response is right; "I don't know" is captured too
13. **Skip without penalty** — always available, never followed up
14. **Progress feels good** — "14 memories shared" not "14% complete"
15. **Warmth is not optional** — every confirmation uses the senior's name

---

## Subscription / Revenue Model

**The model is freemium with Legacy as the premium unlock.**

| Tier | What It Is | Price |
|------|-----------|-------|
| **Free — SeniorProtect** | All protection features: email/text/URL checking, trusted sites, alerts, threat history | Free forever |
| **Premium — Your Legacy** | Everything in Free + full Legacy suite including voice | $7.99/mo or $59.99/yr |

### Why This Works

- Free tier is genuinely valuable — sells itself by word of mouth
- Premium upsell is emotional: *"Your stories deserve to be preserved. Start your Legacy today."*
- Adult children are the likely purchasers — gifting Legacy is meaningful at any holiday
- Once 20+ memories are captured, churn is nearly impossible
- Voice makes the premium tier feel like an entirely different product — not just more features

### Premium Features (Legacy tier)

- Unlimited questions across all 8 categories
- Voice responses (audio recording + Whisper transcription)
- TTS question narration + spoken check results
- Companion Mode
- AI-generated memory summaries
- Personality profile synthesis
- "My Story" full narrative
- Unlimited family share links
- PDF / printable book export
- Impersonation detection (behavioral voice profile cross-referenced with alerts)

### Gift Subscriptions

*"100 questions. Their voice, preserved. A story your family will return to for generations."*

The gift flow is a first-class feature — adult children buying for parents at holidays, birthdays, Mother's/Father's Day. Gift purchaser sees a preview of what Legacy looks like before buying.

---

## Implementation Phases

### Phase 1 — Foundation (2–4 weeks)
- Migration `005_legacy.sql` with question bank seed (all 100 questions)
- `GET /question/today`, `POST /responses`, `GET /responses` routes
- `(tabs)/legacy.tsx` daily question display
- `legacy/question.tsx` text response flow (no audio yet)
- Pre-generate TTS for all 100 questions, serve as static assets
- Basic TTS playback: senior can tap to hear any question read aloud
- `VoicePlayer` component (playback only)
- Voice settings stored in user profile

### Phase 2 — Voice Input (2–3 weeks)
- `VoiceRecorder` component (`expo-av` → Whisper pipeline)
- Audio responses stored and playable in response view
- Silence detection (auto-stop)
- `VoiceContext` managing playback state
- Spoken confirmation dialogue after each response
- `POST /api/v1/voice/transcribe` route
- Voice-only Category 7 questions activated

### Phase 3 — AI Synthesis (2–3 weeks)
- Per-response `responseAnalyzer.ts` (Claude Haiku)
- Profile synthesis at 10/25/50 response milestones (Claude Sonnet)
- `legacy/profile.tsx` — personality profile display
- "My Story" narrative generation on-demand
- "Hear it back" — TTS of AI-generated summary for each memory

### Phase 4 — Companion Mode + Protection Voice (3–4 weeks)
- `legacy/companion.tsx` full-screen voice-first layout
- Spoken check input on Home screen (mic → Whisper → check engine → spoken Three Questions)
- Alert read-aloud integration
- `VoiceInput` component for short STT inputs (navigation, search)
- Voice settings panel in app settings

### Phase 5 — Family & Protection Integration (2–3 weeks)
- Share token generation and public family view
- PDF export ("My Story" book)
- `IMPERSONATION_RISK` signal type in check engine
- Behavioral voice profile cross-reference with alerts
- Family notification when new memories added

---

## Open Questions

1. **Audio storage** — Render.com has no native blob storage. Evaluate AWS S3 vs. Cloudflare R2 (cheaper egress, S3-compatible API) vs. client-side-only (private, no family sharing of audio). R2 is the likely answer for Phase 2.

2. **Data portability** — Define the export format in Phase 1 even if only text: JSON archive or PDF. Seniors may want to print their story; PDF is the right default.

3. **Question scheduling** — Start simple: `display_order`, one per day. Later: avoid `emotional_weight: 3` on consecutive days (prevent fatigue).

4. **AI response floor** — 50 words minimum for per-response Claude analysis. Below that, store without AI processing.

5. **Multi-generational profiles** — Family members could also answer questions about *themselves* (in reverse — grandchildren answering about their memories of grandma). Strong v2 idea; not in scope for v1.

6. **The "Voice Fingerprint" ethical boundary** — Privacy policy must explicitly state: behavioral analysis only, not biometric voice identification. Frame consistently as "what grandma would and wouldn't say, based on her own stories" — never "voice recognition."

7. **TTS voice selection UX** — Let seniors listen to each voice option before choosing. Sample sentence: *"Good morning, Dorothy. Here is today's question."* — three voices, they tap the one they prefer.
