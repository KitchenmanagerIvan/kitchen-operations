# Kitchen Operations – Bella&Bona Munich

Starts with **Prep**. More sections (cleaning, temperatures, …) can be added later.

A phone app for the kitchen prep list: operators tap **Start / Pause / Finish** on their tasks, the time and amount are saved, and the manager sees the live board, the week check and how long each task takes.

- **Operators:** today's tasks, **🆘 Help** button when they can't finish alone (urgent first, then in progress, to do, done), ready-by reminders, undo, note + up to 3 photos per task, "done with" another person (they confirm), handover note, team messages, arrows to look at other days (view only), offline warning.
- **Admin:** help requests (alert + notification → send a helper, or give part of the quantity to someone as their own task, or close), Today board (done / late / by whom), paste the prep from Excel, new task, edit, duplicate, reorder (drag or ↑ ↓), delete (kept in history), week check + CSV, team messages, people (activate / admin), minutes per unit per person (admins only), printable QR code, dressings sent to the Notion Dressing Stock Log.

The app runs in **demo mode** (fake data, saved only in that browser) until you fill in the Supabase keys in `js/config.js`.

---

## What is in this folder

| File | What it is |
|---|---|
| `index.html`, `css/`, `js/`, `icons/`, `manifest.webmanifest`, `sw.js` | The app (upload all of it to GitHub) |
| `js/config.js` | **Settings.** The only file you edit: Supabase URL + key, work-day start hour, prep days |
| `sql/01_tables.sql` … `sql/04_make_me_admin.sql` | The database. Paste into Supabase, **in this order** |
| `supabase/functions/notion-dressings/index.ts` | Sends dressing cups to Notion |

---

## Step 1 – Supabase (database + logins + photos) · ~15 min

1. Go to **supabase.com** → **Start your project** → sign up (GitHub login or email).
2. **New project** → Name: `prep-tracker` → set a **database password** and save it somewhere safe (you will not need it in the app) → Region: **Central EU (Frankfurt)** → **Create new project**. Wait 1–2 minutes.
3. Left menu **SQL Editor** → **New query** → open `sql/01_tables.sql`, copy everything, paste → **Run**. You should see "Success. No rows returned".
4. **New query** again → `sql/02_security.sql` → **Run**.
5. **New query** → `sql/03_photos_storage.sql` → **Run**.
6. Left menu **Authentication** → **Sign In / Providers** → **Email** → turn **off** "Allow new users to sign up" → **Save**. (Only you can add people.)
7. **Authentication** → **Users** → **Add user** → **Create new user** → your email + a password → tick **Auto Confirm User** → **Create user**.
8. **SQL Editor** → **New query** → paste `sql/04_make_me_admin.sql`, replace `YOUR-EMAIL@example.com` with the email from step 7 → **Run**. The result shows your row with `is_admin = true`.
9. Add the team the same way as step 7 (any email works, personal Gmail etc.). They start **inactive**: you activate them later in the app → Admin → **People**.
10. **Project Settings** (cog, bottom left) → **API Keys** → copy the **Project URL** and the **anon / publishable** key.
    ⚠️ Never copy the `service_role` / `secret` key into the app or into a chat.

## Step 2 – Put the keys in the app

Open `js/config.js` and fill in:

```js
SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJ... or sb_publishable_...',
```

## Step 3 – GitHub Pages (puts the app online) · ~10 min

1. **github.com** → sign up → **+** (top right) → **New repository** → name `prep-tracker` → *Public* (free plan) or *Private* (paid plan needed for Pages) → **Create repository**.
2. **uploading an existing file** link (or **Add file → Upload files**) → drag **everything in this folder** (keep the folders) → **Commit changes**.
3. **Settings** → **Pages** → Source: **Deploy from a branch** → Branch: `main` / `(root)` → **Save**.
4. After 1–2 minutes the app is live at `https://YOUR-USERNAME.github.io/prep-tracker/`.

The code being public is fine: only the anon key is in it and the database rules protect the data. Nobody can see tasks without an active login.

## Step 4 – Dressings to Notion (optional, keeps your stock log working) · ~10 min

1. **notion.so/profile/integrations** → **New integration** → name `Prep Tracker` → your workspace → **Save** → copy the **Internal Integration Secret**.
2. In Notion open the **Dressing Stock Log** database → `•••` → **Connections** → add **Prep Tracker**.
3. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor** → name it exactly `notion-dressings` → replace the example code with `supabase/functions/notion-dressings/index.ts` → **Deploy**.
4. Supabase → **Edge Functions** → **Secrets** → add:
   - `NOTION_TOKEN` = the secret from step 1
   - `NOTION_DATA_SOURCE` = `42ba770a-e71a-8129-9203-000b1aecf3c9`
5. Test: finish a dressing in the app, then Admin → Today → **Send dressings to Notion now**. The Notion row for the next working day gets "Produced (actual)".

If you skip this step, set `NOTION_SYNC: false` in `js/config.js`.

## Step 5 – Phone notifications (work with the app closed) · ~10 min

You get a notification when someone asks for help. Operators get one when you send the prep, change one of their tasks, give them a task, send them to help or post a team message.

1. Open `tools/make-push-keys.html` on your computer (double-click it) → **Make keys**.
2. Copy the **public key** into `js/config.js` → `PUSH_PUBLIC_KEY: '…'`.
3. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor** → name it exactly `notify` → paste `supabase/functions/notify/index.ts` → **Deploy**.
4. Supabase → **Edge Functions** → **Secrets** → add:
   - `VAPID_PUBLIC_KEY` = the public key
   - `VAPID_PRIVATE_KEY` = the private key (only here – never in the app or on GitHub)
   - `VAPID_SUBJECT` = `mailto:` + your email, e.g. `mailto:ivan@example.com`
5. Upload the app again (with the key in `config.js`).
6. On each phone, once: open the app → tap **Turn on notifications** → **Allow**.
   - **iPhone:** works only from the Home Screen icon (iOS 16.4 or newer): Safari → Share → *Add to Home Screen*, open the app from the icon, then turn notifications on.
   - **Android:** works in Chrome, best after *Install app*.
7. Signing out on a phone stops the notifications for that person on that phone (useful on the kitchen tablets).

## Step 6 – First test

1. Open the link → sign in → **Admin** → **People** → activate the operators and set names / initials.
2. **Admin → Today** → paste the prep (see below) → check.
3. Phones: **iPhone** Safari → Share → *Add to Home Screen*. **Android** Chrome → ⋮ → *Install app* / *Add to Home screen*.
4. **Admin → QR** → print and stick it in the kitchen.
5. Run one real shift, write down what is confusing, then ask Claude to improve it.

---

## Pasting the prep

One task per line: **quantity · ingredient · person**

```
8 kg | Red pepper brunoise | Ana              ← with | (or straight from Excel columns)
5 kg Red onion julienne Ben                ← typed
10 kg Red bell pepper cook Chen @10:30 !      ← "cook" = cooking task, @10:30 = ready by, ! = urgent
140 Peanut dressing Dara                      ← dressing = cups (minimum to fill)
120 Eggs Large                                ← no unit = pieces, no person = open to anyone
Clean the slicer                              ← no number = simple task (Done button)
```
Person: full name, first name, last name or initials as set on the People page.

## Rules that save trouble

1. **Preview first, then go live.** Try changes in demo mode (empty keys) before uploading.
2. **Database changes = SQL first, then app.** If an update comes with a new SQL file, run it in Supabase before uploading the new app files.
3. **Updates:** when you upload new app files, change `?v=1` to `?v=2` in `index.html` (all places) and `prep-v1` to `prep-v2` in `sw.js`, so phones pick up the new version after a refresh.
4. Never share the `service_role` / secret key or the database password.
5. Back up now and then: Admin → Week → **Download CSV**.
6. Free Supabase projects pause after about a week without use – daily use keeps it running.

## Notes

- **Work day** starts at 04:00 (`DAY_START_HOUR` in `config.js`): a task ticked at 02:00 still counts for the day before, so the night shift stays on one list.
- **Who sees what:** admins (you, and anyone you tick as Admin on the People page) see the whole team's progress, the week check and the times, and manage tasks, people and messages. Operators only see their own tasks, tasks open to anyone, team messages and the handover note – the database enforces this, not just the screens.
- **Notifications** go to every phone where the person tapped *Turn on notifications*. If someone didn't, they still see everything when they open the app.
- **Reminders** show as a banner, and as a phone notification if the operator taps *Turn on reminders* – only while the app is open (no notification server).
- **Times per person** (Admin → Times) are only visible to admins. In Germany, recording who takes how long can need the Betriebsrat's agreement – check with HR before using it.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Invalid login credentials" | Wrong email/password → Supabase → Authentication → Users → user → *Reset password* / set a new one |
| "Not activated yet" | Admin → People → tick Active |
| Logged in but sees nothing | Account inactive, or a SQL file wasn't run – run 01–03 again (safe) |
| "Only admins can change task details" | Normal: operators can only start/finish, add notes and photos |
| "Other days are view only" | Operators can only tick yesterday, today and tomorrow |
| No notifications on a phone | Person didn't tap *Turn on notifications* on that phone; on iPhone the app must be opened from the Home Screen icon; check the `notify` function and the 3 VAPID secrets |
| Photos don't upload | `03_photos_storage.sql` not run, or camera permission denied on the phone |
| Dressing shows "Not in Notion for …" | No row in the Dressing Stock Log for that dressing on that date, or the name is spelled differently |
| App looks old after an update | Close the app fully and reopen, or pull to refresh |
