# NUHomeOS (phone app and family screen)

Tasks and family notes, a shared shopping list, and petty cash for your household. It installs on iPhone from Safari.

Use a computer for the setup. It takes about 20 to 30 minutes. It does not touch your Osaka app or its Firebase project.

## Part A: put it online and try it (sample data)

1. Unzip `home-os.zip`.
2. On GitHub, create a **new public** repository called `home-os`.
3. Choose **uploading an existing file**, then **choose your files**. Open the unzipped folder, select every file, and press **Commit changes**. There are no folders to upload.
4. In the repository: **Settings → Pages → Deploy from a branch → main / (root) → Save**.
5. After a few minutes, open `https://YOUR-USERNAME.github.io/home-os/` on your iPhone.

It now runs with sample data that stays on that phone. Try it before doing Part B. Nothing typed here is shared or kept when you switch to the real thing.

## Part B: connect your own database (free)

In the [Firebase console](https://console.firebase.google.com):

1. **Create a project** (for example `our-home-os`). Skip Google Analytics. Stay on the free **Spark** plan; do not add a payment card.
2. **Firestore Database → Create database**. Location: **asia-southeast1 (Singapore)** (this cannot be changed later). Start in **production mode**.
3. In Firestore, open the **Rules** tab, delete what is there, paste everything from `firestore.rules`, and press **Publish**. This step is what keeps strangers out.
4. **Authentication → Get started → Email/Password → Enable** (the first switch only).
5. **Authentication → Users → Add user**, three times: you, your wife, your helper. Type emails in **small letters**. Give each a password and pass it on privately. A real email address is needed if they ever want to reset the password.
6. **Authentication → Settings → User actions**: untick **Enable create (sign-up)** and save, so nobody else can make an account.
7. Back in **Firestore → Data → Start collection**: collection ID `members`, document ID = **your email** in small letters, with these fields:

   | Field | Type | Value |
   |---|---|---|
   | `name` | string | your name |
   | `role` | string | `admin` |
   | `lang` | string | `en` |
   | `money` | boolean | true |
   | `active` | boolean | true |

8. **Project settings (gear) → Your apps → Web (`</>`)**. Register the app (no Hosting) and copy the `firebaseConfig` block it shows.
9. On GitHub, open `config.js` → pencil icon. Replace the line `export const firebaseConfig = null;` with your block, starting `export const firebaseConfig = {`. Commit.

GitHub may warn you that a Google API key is in the code. This web key only names your project and is meant to be public; your data is protected by sign-in and the rules from step 3.

## Part C: on the three iPhones

1. Open your link in **Safari**.
2. Tap **Share → Add to Home Screen**.
3. Open Home OS **from the new icon** and sign in. Always use the icon; it keeps its own sign-in, separate from Safari.

You sign in first. Then tap your initial (top right) → **Add person** for your wife (role **Admin**) and your helper (role **Helper**), using the same emails as in Part B step 5. Each person can choose English, Bahasa Melayu or Bahasa Indonesia.

## Check before real money goes in

The security rules have **not yet been run against Google's test server** (it could not be downloaded where the app was built). GitHub can run that test for you:

1. Open the **Actions** tab of your repository. If "Check app and security rules" is listed, open it and press **Run workflow**.
2. If it is not listed, choose **Add file → Create new file**, name it `.github/workflows/test.yml`, paste in the text below, and commit.

   ```yaml
   name: Check app and security rules
   on: [push, workflow_dispatch]
   permissions:
     contents: read
   jobs:
     test:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: actions/setup-node@v4
           with: { node-version: 22 }
         - uses: actions/setup-java@v4
           with: { distribution: temurin, java-version: 25 }
         - run: npm install --no-audit --no-fund
         - run: npm test
         - run: npm run test:rules
   ```
3. A green tick means the rules behave as intended. If it is red, send me the error text and do not record real money yet.

Then, on your own phones: record a test top-up, have your helper tap **Received**, record a test spend with a photo, and check all three phones show the same balance.

## Everyday shortcuts

- **＋ button:** buy something, spent money, a task, a note, or a calendar event.
- **Who should buy it:** after adding to the list, tap a name in the bar at the bottom. Add several first and choose once.
- **Calendar:** events for the whole family or chosen people, for one day or several (set an end date), once, weekly or yearly, with public holidays and tasks. Daily tasks show in the day's list only, not in the squares.
- **Notifications:** shopping, tasks and calendar changes wait about 30 seconds (or until you put the app away), then go as **one** message per person. The **Notifications** tab keeps them all, even if a phone did not ring.
- **Children:** add them under **Star missions** (or **Add task → Add child**); they can then be given tasks. Any grown-up can tick a child's task.
- **Evening:** from 6 pm the colours dim, and by 8 pm it is night colours. Daylight returns between 6:30 and 7:30 am.
- **Usuals:** tap a picture to put it on the list, tap again to take it off. The app picks the aisle from the name.
- **Start shopping:** big rows and the screen stays on. Bought things drop to the bottom.
- **Record spending:** snap the receipt first, then type the amount.
- **Every month** tasks for bills (TNB, water, internet, air-con). The next date shows under "Coming up".
- **Low cash alert:** shows below RM 50 to begin with. Change it on the Money tab (0 switches it off).
- **The house** lights a window for each task finished today. Tap ♡ on a finished task to thank whoever did it.
- **Dinner wheel:** add family favourites and spin.
- **Star missions:** parents add the children's names, missions and rewards. Children play on a grown-up's phone or the family screen; press and hold to close. A parent hands over each reward.

## Family screen (LG Swing)

The screen gets its own account. It shows tasks, shopping, notes and missions, and never money.

1. Firebase → Authentication → Users → **Add user**, for example `yourname+screen@gmail.com`, with its own password.
2. In the app: your initial → **Add person** → the same email, a name such as Kitchen screen, role **Family screen**.
3. On the LG Swing, open the web browser, go to your app's link and sign in with that account.

Anyone in the house can tick things on it, including stars, and can add tasks, shopping, notes and calendar events. Parents approve at the reward step, and can untick a star. Tasks can only be deleted from a parent's phone.

The family screen brings its own font and colour icons (`nunito.woff2`, `emoji.woff2`; licences in `font-licenses.txt`), and has a layout for both landscape and portrait. If the screen's browser does not turn when you rotate the screen, tap **Turn screen** at the top: each tap goes normal, turned one way, turned the other way, and the screen remembers it. The screen's own keyboard does not turn with it.

## Notifications (free Cloudflare account)

An iPhone app on GitHub cannot send notifications by itself. A small "sender" on Cloudflare does it. It needs the activity log switched on first (see below), because only the owner may set the sender address.

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Workers & Pages → Create application** → the **Hello World** template → name it `nuhomeos` → **Deploy**.
3. **Edit code**, delete everything, paste everything from `notifications-worker.js`, **Deploy**.
4. **Storage & Databases → KV** (page title "Workers KV") → **Create instance**, name it `nuhomeos` → **Create**.
5. Back in your Worker: **Bindings → Add binding → KV namespace**. Variable name `KV` (capitals), choose `nuhomeos`, save.
6. Optional 8 am reminder: Worker → **Settings → Triggers → Cron Triggers** → add `0 0 * * *`.
7. Copy the Worker's address (ends in `.workers.dev`). In the app: your initial → **Notifications** → paste it → **Save**.
8. On each iPhone, open NUHomeOS from its Home Screen icon: your initial → **Turn on notifications** → Allow. Then **Send me a test**.

Needs iOS 16.4 or newer. Messages go to the other people, not to whoever did the action. If you change the sender's code or project name, edit the three lines at the top of `notifications-worker.js`.

## Public holidays

Kuala Lumpur and Selangor holidays to December 2027 are in `holidays.js`, one line each. Some depend on moon sighting or the gazette: to move one, change its date on GitHub.

## Super Admin: passwords and activity log

The Super Admin is whoever is listed in `owners` (see Activity log below). Everyone else with the role **Admin** can do everything except these two.

In the app: your initial → tap a person → **New password**. Changing another person's password needs one more step, once:

1. Open [console.cloud.google.com/iam-admin/serviceaccounts](https://console.cloud.google.com/iam-admin/serviceaccounts) and pick the project `nuhome-os` at the top.
2. **Create service account**, name it `password-setter` → **Create and continue** → role **Firebase Authentication Admin** (only this one) → **Done**.
3. Click the new account → **Keys → Add key → Create new key → JSON**. A file downloads.
4. Cloudflare → your Worker → **Settings → Variables and Secrets → Add**: type **Secret**, name `SERVICE_ACCOUNT`, value = everything inside that file → **Deploy**.
5. **Delete the downloaded file** and empty the Recycle Bin. Never upload it to GitHub or send it to anyone.

The Worker must be running the latest `notifications-worker.js`. **Or email them a reset link** works without any of this, if they can read that email.

## Updating from an earlier version

1. Firebase → Firestore Database → **Rules**: replace with the new `firestore.rules` and **Publish**. Do this first.
2. Upload the new files to GitHub (your `config.js` stays as it is) and wait for the green tick under **Actions**.
3. If `notifications-worker.js` changed: Cloudflare → your Worker → **Edit code**, replace everything, **Deploy**. It does not go to GitHub.
4. Close the app fully on each phone and open it again, twice.

## Who can do what

| | Admin | Adult | Helper | Family screen |
|---|---|---|---|---|
| Add tasks | yes | yes | no | yes |
| Delete tasks | yes | yes | no | no |
| Add calendar events | yes | yes | yes | yes |
| Change or remove events | any | any | own | own |
| Tick tasks | any | any | own and "Anyone" | any |
| Shopping list and notes | yes | yes | yes | yes |
| Set up missions, give rewards | yes | yes | no | no |
| See and record petty cash | yes | if allowed | if allowed | never |
| Count cash | yes | no | yes | no |
| Top up, cancel a record, pay back, adjust | yes | no | no | no |
| Edit or delete a money record | no | no | no | no |

Set passwords and read the activity log: Super Admin only.

A wrong money record is cancelled (both stay in the history) and entered again. A record already paid back cannot be cancelled; fix any difference with a cash count.

## Activity log (Super Admin only)

Shows who did what and when, from the day it is switched on. To switch it on, publish the latest `firestore.rules`, then in Firestore start a collection `owners` with a document whose ID is your email (any field, for example `log` = true). Open the app again, tap your initial, then **Activity log**. It records actions taken in the app.

## Good to know

- **No signal:** the app opens and saves on the phone, then sends when it is back online and open.
- **Free limits:** 1 GB of data, 50,000 reads and 20,000 writes a day, per project. Three people should use a small part of this. Receipt photos are shrunk and kept in the database (room for a few thousand).
- **Backups:** the free plan does not back up for you. Now and then, use **Money → Export records**.
- **Lost phone:** open your initial → the person → untick **Can use the app**.
- **Not in this version:** editing a task (delete it and add it again).
