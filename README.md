## 📱 ဖုန်းဖြင့် အခမဲ့ အသုံးပြုရန် (Google Colab — GitHub အကောင့်မလို)

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/htetpaingmandalay-bit/Mobile_TalkingHead_Template/blob/main/Run_On_Mobile.ipynb)

1. **Free API Key ယူရန်:** [aistudio.google.com/apikey](https://aistudio.google.com/apikey) မှာ ကိုယ့် Gmail နဲ့ ဝင်ပြီး **Create API key** နှိပ်ကာ Copy ကူးထားပါ *(ပထမဆုံးတစ်ခါသာ လုပ်ရန်)*။
2. **Setup & Drive ချိတ်ရန်:** အပေါ်က **Open in Colab** ခလုတ်ကို ဖုန်း Chrome ဖြင့် ဖွင့်ပြီး **အဆင့် ၁** မှာ API Key ထည့်ကာ Play (▶) နှိပ်၍ Google Drive ချိတ်ပါ *(၂–၃ မိနစ်ခန့် စောင့်ရပါမည်)*။
3. **ဗီဒီယိုထည့်ရန်:** ဖုန်း Google Drive App → `Antigravity_Pipeline/input/` ထဲ Edit လုပ်မည့် Talking-Head ဗီဒီယို (`.mp4`) ထည့်ပါ *(ကိုယ်ပိုင် Reference ဗီဒီယို၊ Font၊ SFX၊ Music များကိုလည်း သက်ဆိုင်ရာ ဖိုဒါများထဲ ထည့်နိုင်သည်)*။
4. **စာတန်းစစ် & Style ရွေးရန်:** Colab တွင် **အဆင့် ၂ → ၃ → ၄** ကို အစဉ်လိုက် နှိပ်ပြီး မြန်မာစာတန်းနှင့် Preview ပုံ စစ်ဆေးပါ။
5. **Render ထုတ်ရန်:** စိတ်ကြိုက်ဖြစ်ပါက **အဆင့် ၅** ကို နှိပ်ပါ — 9:16 ဗီဒီယိုအချောသည် Google Drive `Antigravity_Pipeline/output/` ထဲ အလိုအလျောက် ရောက်ရှိသွားပါမည်။

---

# 🎬 Mobile Talking-Head AI Video Editor Template (Burmese 9:16 TikTok / Reels)

> **ဖုန်းတစ်လုံးတည်းနဲ့ Laptop အရည်အသွေးအတိုင်း မြန်မာ Talking-Head TikTok / Reels ဗီဒီယိုတွေကို AI နဲ့ အလိုအလျောက် တည်းဖြတ်နိုင်တဲ့ Public Template ပါ။**
>
> A **100% turnkey, mobile-first** Burmese 9:16 talking-head video editing pipeline powered by **Google Antigravity Mobile (`Remote Agents`)**, **Remotion (6 truly distinct standalone visual engines)**, **FFmpeg (`-14 LUFS` + audible SFX)**, and **Google Drive Custom-First Sync**. Works seamlessly on both **phones (Linux Cloud Sandbox)** and **Windows/macOS laptops**.

---

## ✨ What's Included Out-of-the-Box (အဆင်သင့်ပါဝင်ပြီးသားများ)

- **6 Standalone 9:16 Remotion Visual Styles** *(ZERO recycled templates, ZERO forehead pills, ZERO repeated arch crops)*:
  - **Batch 1**: `Style_CinematicDark` • `Style_ViralKinetic` • `Style_SplitStage`
  - **Batch 2 (`reroll`)**: `Style_KineticPoster` • `Style_PaperEditorial` • `Style_MinimalDoc`
- **70 Text Animations + 80 Camera/Transition Presets** with anti-repeat motion planning.
- **Pre-Bundled Lightweight Burmese Assets** *(ready immediately — zero extra downloads needed)*:
  - `assets/fonts/` — 10 wide, clean Burmese Unicode fonts (`Noto Sans Myanmar`, `Padauk`, `Z06-Walone`, `M01_PuPu`, `A10_YoeShin`, `Z10-Cartoon`, etc.).
  - `assets/sfx/` — 36 crisp UI sound effects sorted into `whoosh/`, `pop/`, `click/`, `chime/`, `riser/`.
  - `assets/music/` — 5 clean royalty-free background music tracks.
  - `style_brain/reference_recipes.json` — Lightweight pacing, typography, and color DNA from 20 curated reference reels.
- **BYOK (`GEMINI_API_KEY`)**: Every user uses their own **free** Google AI Studio API key — zero shared keys, zero exposed secrets.
- **Custom-First Google Drive Sync**: Upload your own fonts, SFX, music, or reference reels via the Google Drive app and the pipeline automatically prioritizes them!

---

## 📱 4-Step Mobile Setup (ဖုန်းဖြင့် စတင်ချိတ်ဆက်နည်း ၄ ဆင့်)

### Step 1 — Create Your Own Copy (`Use this template`)
- **[မြန်မာ]** ဒီ GitHub page ရဲ့ ညာဘက်အပေါ်မှာရှိတဲ့ **`Use this template`** -> **`Create a new repository`** ကိုနှိပ်ပြီး ကိုယ်ပိုင် Repo တစ်ခု ဖန်တီးပါ *(Private ထားလို့ရပါတယ်)*။
- **[English]** Click **`Use this template`** -> **`Create a new repository`** at the top right of this GitHub page to create your own copy *(can be Private)*.

### Step 2 — Get Your Free Google AI Studio API Key
- **[မြန်မာ]** [`https://aistudio.google.com/apikey`](https://aistudio.google.com/apikey) ကိုဖွင့်ပြီး Google အကောင့်နဲ့ ဝင်ပါ -> **`Create API key`** ကိုနှိပ်ပြီး Key ကို Copy ကူးထားပါ *(အခမဲ့ Free Tier သုံးနိုင်ပါတယ်)*။
- **[English]** Open [`https://aistudio.google.com/apikey`](https://aistudio.google.com/apikey), sign in with your Google account, click **`Create API key`**, and copy it *(free tier works great)*.

### Step 3 — Connect Repo & Google Drive Plugin in Antigravity Mobile
- **[မြန်မာ]** **Google Antigravity Mobile** App ကိုဖွင့်ပါ:
  1. **Remote** Project အသစ်တစ်ခု ဖန်တီးပြီး Step 1 မှာလုပ်ထားတဲ့ ကိုယ်ပိုင် GitHub Repo ကို ချိတ်ပါ *(Cloud Sandbox က `ffmpeg`, Python, Node.js, Remotion ကို အလိုအလျောက် သွင်းပေးပါမယ်)*။
  2. **`Settings -> Manage plugins` (သို့) `Plugins`** ထဲဝင်ပြီး **Google Drive** Plugin ကို Add / Sign in လုပ်ပါ။
- **[English]** Open **Google Antigravity Mobile**:
  1. Create a **Remote** project and attach your new GitHub repository from Step 1 *(Linux Cloud Sandbox auto-installs `ffmpeg`, Python, Node.js, and Remotion via `.agents/environment.json`)*.
  2. Open **`Settings -> Manage plugins`** *(iOS: `Settings -> Plugins`)* and connect the **Google Drive** plugin.

### Step 4 — Add `GEMINI_API_KEY` in Environment Settings
- **[မြန်မာ]** Antigravity ထဲမှာ **`Settings -> Environments`** *(သို့ `Project Settings -> Environment`)* -> **`+ Add variable`** ကိုနှိပ်ပါ:
  - **Name**: `GEMINI_API_KEY`
  - **Value**: Step 2 မှာ Copy ကူးထားတဲ့ API Key ကိုထည့်ပြီး **Save** နှိပ်ပါ။
  - *(⚠️ API Key ကို Chat ထဲ သို့မဟုတ် GitHub ထဲ ဘယ်တော့မှ မထည့်ပါနဲ့။)*
- **[English]** Open **`Settings -> Environments`** *(or `Project Settings -> Environment`)* -> **`+ Add variable`**:
  - **Name**: `GEMINI_API_KEY`
  - **Value**: paste your Google AI Studio key and click **Save**.
  - *(Never paste your key into chat or commit a `.env` file to GitHub.)*

---

## 🚀 Daily Usage (နေ့စဉ် ဗီဒီယိုတည်းဖြတ်နည်း)

1. **[မြန်မာ]** ဖုန်းထဲက **Google Drive App** ကိုဖွင့်ပြီး ကိုယ့်ရဲ့ Talking-Head ဗီဒီယို (`.mp4`/`.mov`) ကို **`Antigravity_Pipeline/input/`** ထဲ Upload တင်ပါ *(ပထမဆုံးအကြိမ်ဆိုရင် Chat မှာ `sync assets` လို့ အရင်ရိုက်လိုက်ရင် Folder ၆ ခုလုံး အလိုအလျောက် ဖန်တီးပေးပါတယ်)*။
   **[English]** Upload your raw talking-head clip to **`Antigravity_Pipeline/input/`** using the Google Drive app *(tip: say `sync assets` once to auto-create all 6 folders for you)*.
2. **[မြန်မာ]** Antigravity Mobile Chat ထဲမှာ ဒီစာလေးပဲ ရိုက်လိုက်ပါ:
   **[English]** Open your Remote chat in Antigravity Mobile and type:
   ```text
   edit my video
   ```
3. **Follow the 3 Quick Mobile Approvals (Gate 1 -> 2 -> 3 -> Done!)**:
   - **Gate 1 (စာတန်းစစ်ဆေးခြင်း / Transcript Check)**: AI trims dead air, levels voice to `-14 LUFS`, and shows numbered Burmese Unicode captions. Reply **`ok`** or list any spelling fixes.
   - **Gate 2 (စတိုင်ရွေးချယ်ခြင်း / Pick Style)**: AI shows `style_options.png` with **3 completely distinct styles**. Reply **`1`**, **`2`**, **`3`**, or **`reroll`** *(to see the other 3 completely different styles!)*.
   - **Gate 3 (နမူနာပုံ ၆ ပုံ စစ်ခြင်း / Preview Proof)**: AI shows `contact_sheet.png` (6 frames across your video). Reply **`go`** *(or ask for quick tweaks)*.
   - **Stage 4 (အပြီးသတ် Render & Drive Upload)**: AI renders the crisp 9:16 MP4 with audible UI SFX and uploads it straight to **`Antigravity_Pipeline/output/`** on your Google Drive!

---

## 📂 Custom Uploads via Google Drive App (ကိုယ်ပိုင် Font / SFX / Music / Reference တင်သုံးနည်း)

The pipeline automatically creates and watches **6 folders** inside your Google Drive under **`Antigravity_Pipeline/`** using **Custom-First Priority** *(if you upload your own files, they are prioritized automatically; if a folder is empty, the bundled defaults work seamlessly!)*:

| Google Drive Folder | What to Upload (ဘာတွေတင်နိုင်လဲ) | Priority Behavior |
| --- | --- | --- |
| `Antigravity_Pipeline/input/` | Your raw talking-head `.mp4` / `.mov` clip | Pulls the newest video on `edit my video` |
| `Antigravity_Pipeline/output/` | *(Auto-filled by AI)* Finished 9:16 `.mp4` reels | Download directly to phone & post to TikTok/Reels |
| `Antigravity_Pipeline/reference_videos/` | Favorite TikTok/Reels `.mp4`/`.mov` styles you love | Analyzed automatically with your `GEMINI_API_KEY` and shown as **Option 1** in Gate 2! |
| `Antigravity_Pipeline/fonts/` | Custom Burmese Unicode `.ttf` / `.otf` fonts | Registered with **highest priority** over bundled `assets/fonts/` |
| `Antigravity_Pipeline/sfx/` | Custom UI `.wav` / `.mp3` sound effects | Prioritized first in SFX mix (`amix normalize=0`); falls back to bundled `assets/sfx/` |
| `Antigravity_Pipeline/music/` | Custom BGM `.mp3` / `.wav` tracks | Auto-ducked `-24 dB` under your voice; falls back to Voice + SFX (or bundled `assets/music/` on request) |

> **Tip**: Whenever you upload new custom fonts, SFX, music, or reference videos in the Google Drive app, you can either run **`sync assets`** right away OR simply run **`edit my video`** (which auto-syncs first!).

---

## 💻 Local PC / Laptop Support (Windows & macOS)

You can also clone your repo on a laptop for GPU-accelerated rendering (`concurrency=8` on Windows GPU vs. `concurrency=2` on Linux Cloud Sandbox):

```bash
git clone <your-repo-url>
cd Mobile_TalkingHead_Template
cp .env.example .env            # Add your GEMINI_API_KEY inside .env (never committed)
python -m venv .venv
# Windows: .venv\Scripts\activate   |   macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd remotion && npm install && cd ..
python scripts/check_setup.py
```

Drop a raw talking-head clip into `input/` and run `edit my video`!

---

## 🔒 Security & Privacy
- `.env`, `*.key`, `secrets/`, `work/`, `output/`, `input/`, and all `*.mp4`/`*.mov` files are strictly blocked by `.gitignore`.
- Your `GEMINI_API_KEY` stays strictly in your own Antigravity Environment settings (or local git-ignored `.env`) and is never printed or committed.
