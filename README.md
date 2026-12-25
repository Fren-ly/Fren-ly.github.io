# Fren-ly

A private AI companion that checks a decision with you before you act.

**Wealth, Health, Peace, Joy.** If it brings money but destroys peace, it's bad. If it brings fame but destroys health, it's bad. Learn wide, act wise.

Fren-ly is for personal use. The app is `index.html`, with file tools in `lib/`. Sync is optional and uses a small script in `cloudflare/`.

## Set up

1. In this repository, open **Settings > Pages** and publish from the main branch.
2. Open the site and set a passcode in **Memory**.
3. Tap **Keys**, get a free key from Groq, Gemini or OpenRouter, and connect it in the app.

Never put a key, passcode or backup file in this repository.

## Requirements

Status: **Built** is in `index.html` now. **Partly** has a gap, noted beside it. **Later** is not started.

### 1. Conversation

| ID | Requirement | Status |
|---|---|---|
| C1 | Talk like a close friend: short, warm, honest, never the same template | Built |
| C2 | Reply in the user's language: English, Tamil, Malayalam, Manglish, Tanglish, Hinglish, Hindi | Built |
| C3 | One text box, no modes; replies match the length and depth the moment needs | Built |
| C4 | Look up live facts by itself for prices, news and similar, and give up after 4.5 seconds | Built |
| C5 | Peace mode: soft, short replies with no checks or follow-ups | Built |
| C6 | Use the user's name, if given | Built |
| C7 | Mic: speak and it sends by itself, in browsers that support it | Built |
| C8 | Speak: read replies aloud, off by default | Built |
| C11 | Send a new message while a reply is still arriving | Built |
| C9 | Keep a conversation going: answer first, no repeated warnings, no new card for the same topic and verdict | Built |
| C10 | Disagree when needed, and never invent facts | Partly: instructed, but an AI can still be wrong |

### 2. Investigation

| ID | Requirement | Status |
|---|---|---|
| I1 | Guess the real motive (FOMO, fear, pressure, tip, greed, curiosity, overload, care, planned) and let the user correct it | Built |
| I2 | Say who gains if the user acts, and what is not being said | Built |
| I3 | Rate the action on Wealth, Health, Peace and Joy | Built |
| I4 | Give one verdict: Act, Wait or Learn only | Built |
| I5 | Weigh 17 quotients and show the one or two that lead | Built |
| I6 | Explain scams, manipulation and rumours openly, using lawful sources only | Built |

The 17 quotients: IQ logic, EQ emotion, FQ money and favour, PQ peace, MQ morals, CQ creativity, AQ adaptability, SoQ social, SpQ spirit, LQ love and family, RQ resilience, XQ execution, DQ digital safety, HQ body and sleep, TQ timing, RkQ worst-case risk, TrQ trust in the source.

### 3. Own rules

The app applies these itself. The AI cannot overrule them. "Act" becomes "Wait" when:

| ID | Rule | Status |
|---|---|---|
| R1 | Peace or Health is rated bad | Built |
| R2 | The topic did not help at least twice, and more often than it helped | Built |
| R3 | The motive is FOMO, and it was FOMO at least twice before on this topic | Built |
| R4 | The message sounds rushed and the motive is FOMO, fear, pressure, greed or a tip | Built |

### 4. Memory

| ID | Requirement | Status |
|---|---|---|
| M1 | Remember each topic, its motives and whether the advice helped | Built |
| M2 | Show the past pattern the next time the topic comes up | Built |
| M3 | Ask what happened, 3 or more days later, when the app is opened | Built |
| M4 | Answer "What do you know about me?" and obey "Forget crude" | Built |
| M5 | Show a 7-day Wealth, Health, Peace and Joy score and the top FOMO topics | Built |
| M6 | Save and restore an encrypted backup | Built |

### 5. Best answer from several AIs

| ID | Requirement | Status |
|---|---|---|
| A1 | Use free AI services, not paid Claude access | Built |
| A2 | Pick the quickest AI automatically for every reply and show words as they arrive; the user never chooses or pastes answers | Built |
| A3 | For a real decision, check with up to two more AIs in the background; the majority verdict wins, and a split goes to the careful side | Built |
| A4 | Bring in another AI within about 2 seconds if the first is slow or at its limit; paid keys are only a backup | Built |
| A7 | A Keys page with a box for every AI: paste, update, test or remove; an old key stays until its replacement works | Built |
| A5 | Show what each AI said | Built |

### 5b. Files and making things

| ID | Requirement | Status |
|---|---|---|
| F1 | Attach by button, camera, paste or drop, up to 6 at once | Built |
| F2 | Read pictures, PDF (scans too), Word, Excel, PowerPoint, text and code | Built |
| F3 | Listen to voice notes and audio; short videos | Partly: video needs a Gemini key and must be under 14 MB |
| F4 | Open links and read the page | Partly: needs a Groq or Gemini key |
| F5 | Make and change pictures through the user's own Cloudflare | Built |
| F6 | Make animations, drawings, charts and small games, run in a sealed box with no internet | Built |
| F7 | Compose instrumental music and save it as audio | Built |
| F8 | Make Word, Excel, CSV, HTML and text files; PDF through the print screen | Built |
| F9 | Copy, share or save any long reply, and export the chat | Built |
| F10 | Keep attachments encrypted on the device; they are not synced | Built |

### 6. Privacy

| ID | Requirement | Status |
|---|---|---|
| P1 | Keep memory and keys in the user's browser, encrypted with a passcode | Built |
| P7 | Optional automatic sync through the user's own Cloudflare, encrypted before it leaves the device ([setup](cloudflare/SETUP.md)) | Built |
| P8 | Merge changes from two devices, and keep forgotten topics forgotten | Built |
| P2 | Mask emails, PAN, UPI IDs, long numbers and API keys before sending | Built |
| P3 | Mask names | Later |
| P4 | Send past patterns to an AI only if the user turns it on | Built |
| P5 | Lock after 5 minutes in the background | Built |
| P6 | Allow connections only to the listed AI services | Built |

Messages do leave the phone: they go to the AI services the user connects. Free services may keep them or train on them.

### 7. Later ideas

| ID | Idea |
|---|---|
| L1 | 8 AM report on crude, gold, markets and news |
| L2 | Choose the Mic language (Tamil, Malayalam, Hindi) |
| L3 | Weekly history of the four scores |
| L4 | WhatsApp or Telegram access (WhatsApp bars general AI chatbots from its business service) |
| L5 | Login for more than one user |

## Done means

- One question gives one answer, with no pasting.
- A decision shows a motive, who gains, four ratings and a verdict.
- A rushed FOMO question never ends in "Act".
- Closing and reopening the app keeps the memory, and only the passcode opens it.
- "Forget" removes a topic from the app.

## Limits

Fren-ly is not a financial, legal or medical adviser and gives no buy or sell calls. Several AIs can agree and still be wrong, so check big decisions yourself.
