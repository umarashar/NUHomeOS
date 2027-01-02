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

The security rules were checked where the app was built with a stand-in for Google's test server. GitHub runs them against the real one:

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
- **Children:** add them under **Kids’ Routines** (or **Add task → Add child**); they can then be given tasks. Any grown-up can tick a child's task.
- **Evening:** from 6 pm the colours warm and dim, and by 8 pm it is night colours. Daylight returns between 6:30 and 7:30 am.
- **Usuals:** tap a picture to put it on the list, tap again to take it off. The app picks the aisle from the name.
- **Start shopping:** big rows and the screen stays on. Bought things drop to the bottom.
- **Record spending:** snap the receipt first, then type the amount.
- **Every month** tasks for bills (TNB, water, internet, air-con). The next date shows under "Coming up".
- **Add Several** (parents, at the bottom of Add Task): paste one task per line as `what | who | when`, for example `Water Plants | Me | Every Mon`. When: `Every Day`, `Every Mon`, `Every Month 5`, a date such as `2027-01-05`, or nothing for today. A line such as `Bedtime: Shower, Pyjamas, Milk` replaces that part of the routines (also `Morning:` and `Afternoon:`). You see the list before anything is added.
- **Low cash alert:** shows below RM 50 to begin with. Change it on the Money tab (0 switches it off).
- **The house** lights a window for each task finished today. Tap ♡ on a finished task to thank whoever did it.
- **Meals:** plan breakfast, lunch, dinner and snacks, for today or the whole week (see below).
- **Routines and stars:** parents add the children's names, steps, chores and rewards. Children play on a grown-up's phone or the family screen; press and hold to close. A parent hands over each reward.

## Family screen (LG Swing)

The screen gets its own account. It shows tasks, shopping, meals, notes and routines, and never money.

1. Firebase → Authentication → Users → **Add user**, for example `yourname+screen@gmail.com`, with its own password.
2. In the app: your initial → **Add person** → the same email, a name such as Kitchen screen, role **Family screen**.
3. On the LG Swing, open the web browser, go to your app's link and sign in with that account.

Anyone in the house can tick things on it, including stars, and can add tasks, shopping, notes and calendar events. Parents approve at the reward step, and can untick a star. Tasks can only be deleted from a parent's phone.

The family screen brings its own font and colour icons (`nunito.woff2`, `emoji.woff2`; licences in `font-licenses.txt`), and has a layout for both landscape and portrait. If the screen's browser does not turn when you rotate the screen, tap **Turn screen** at the top: each tap goes normal, turned one way, turned the other way, and the screen remembers it. The screen's own keyboard does not turn with it.

## The new look

- **Colours:** each person has one, on every phone and the big screen. **Sand** means something is for more than one person. Change them under your initial → **Colours**.
- **End times:** choose **How Long?** when adding an event, so the calendar can draw it at its real length. Older events are drawn an hour long.
- **Big screen:** a menu on the left (or along the bottom when the screen stands upright). It returns to Home after two minutes untouched.
- **Shopping:** adding something tells nobody. **Ask Someone to Buy It** tells only that person, **Need Today** tells every grown-up, and **I'm Going Shopping** tells the others once per trip.
- **Ping:** from the big screen, a child picks a grown-up and a picture message. The answer fills the big screen with a chime. The first touch after opening the page switches its sound on.
- **Hold for Help:** alerts every grown-up again every 20 seconds, for 3 minutes, until someone taps **I'm on My Way**. It relies on phones being on, online and not silenced, and it cannot call 999. Keep a phone the children can reach.

## Prayer times and the azan

- The five times show on Today and on the big screen, with the next one marked. Tap them for the full list.
- They are the **official JAKIM times** for your zone, fetched by the sender on Cloudflare. Until it is updated, or if the feed is down, the app works them out for your coordinates (within a minute or two of JAKIM's).
- Every phone with notifications on gets an alert at each prayer. To stop them on one phone: your initial → **Notifications** → untick **Prayer time alerts**.
- **Azan:** plays on the big screen only. Upload your recording to GitHub as `azan.mp3`. If you also upload `azan-subuh.mp3`, it is used at Subuh. Without a file, a soft chime plays. Choose which prayers under **Tonight → Bedtime and Azan**.
- A browser stays silent until someone touches the page. After a restart, touch the big screen once; "Touch once for sound" disappears. Test it: tap the prayer times on the big screen → **Test the Azan**.

## Meals

- Tap a meal to choose a dish, and say who is cooking. **Surprise Us** picks one you have not planned that week.
- **Our Recipes** holds your own dishes, with an optional photo. Nine starter recipes can be added with one tap, then changed or deleted.
- Each planned dish lists its ingredients. Untick what you have, then **Add Things to Shopping List**. The same thing for two meals becomes one line with the amounts added up. Taking a meal off the plan takes its things off the list too.

## Evenings

- **Bedtime Routine:** 9:00 to 9:30 pm by default. Phones get an alert 5 minutes before, then the big screen shows each child's four steps and a bar until lights out, with a chime at the start, 5 minutes before the end, and at lights out.
- **Tonight** (phone: Today, or the big screen's menu): start 30 minutes or 1 hour later, skip, Guest Mode, or no azan tonight. Choices for tonight undo themselves at 6 am. On the big screen each one needs a press and hold.
- **Guest Mode:** the big screen shows only photos, the clock and prayer times. Touch it, then hold, to end it.
- Usual times: **Tonight → Bedtime and Azan** (admins).

## Photo Frame

- Phone: Today → **Photo Frame → Add Photos**. They are made smaller and kept in your private database, **never on GitHub, which is public**. Room for 400.
- The big screen starts the photos after 5 minutes untouched, a new one every 30 seconds, each shown once before any repeats. From 9:30 pm to 6 am it shows a dim clock instead. All of this can be changed there.
- Admins can take out any photo, Adults their own. A helper can add photos only if you tick **Can add family photos** on her page under People.

## Event locations

Events have a location with **Waze** and **Google Maps** buttons. Type the place name or address.

After updating, **publish `firestore.rules` again**, or saving a location or note is refused.

## Window page

Opening the app after 5 minutes or more away shows sunlight through a window, at the real time of day. Tap **Open NUHomeOS** to go in. The rabbit's ears can be lifted and the toys pressed.

- Your initial → **Window Page**: On or Off, for that phone only. **See It Now** shows it straight away, and there you can drag to move the sun.
- It never shows on the big screen, after tapping a notification, or during a call for help. If a phone cannot draw it, the app opens without it.

## Repeats, countdowns, timers and weather

- Events can repeat every day, week, two weeks, month or year, with an optional last date. Open one date of a series to change or remove just that one.
- **Count Down to This** shows the days left on Home. Yearly events named as birthdays show by themselves a month ahead.
- Timers are on the Family screen only, and ring there while the app is open.
- The weather comes from Open-Meteo, which is sent the home coordinates rounded to about 1 km.

After updating, **publish `firestore.rules` again**, or the new repeat choices, countdowns and single-date changes are refused.

## iPhone Calendar (one way, out of the app)

1. Cloudflare → **Workers & Pages → Create** → Hello World → name it `nuhomeos-calendar` → Deploy → **Edit code**, replace everything with `calendar-worker.js`, Deploy.
2. **Storage & Databases → KV** → create a namespace `nuhomeos-calendar`. On the Worker: **Bindings → Add → KV namespace**, variable name `CAL`.
3. Worker **Settings → Variables and Secrets**: add the Secret `MEMBERS` (the sign-in emails, comma separated).
4. Put the Worker's address in `config.js` as `calendarUrl`.
5. On each iPhone: home app → Settings → **Add to iPhone Calendar**.

Anyone with the subscription link can see the events. To make a new link, delete the `key` entry in the KV namespace and subscribe again.

## Magic Import

Today → **Magic Import**: a photo, screenshot, PDF or pasted message becomes calendar events. Check them before adding. **Our Recipes → New Recipe → Read from a Photo** does the same for a recipe. It needs the Workers AI binding below. Reading is done by an AI model on your own Cloudflare account, and it can misread, so check dates and times. Do not send anything with IC numbers or bank details.

## Notifications (free Cloudflare account)

An iPhone app on GitHub cannot send notifications by itself. A small "sender" on Cloudflare does it. It needs the activity log switched on first (see below), because only the owner may set the sender address.

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Workers & Pages → Create application** → the **Hello World** template → name it `nuhomeos` → **Deploy**.
3. **Edit code**, delete everything, paste everything from `notifications-worker.js`, **Deploy**.
4. **Storage & Databases → KV** (page title "Workers KV") → **Create instance**, name it `nuhomeos` → **Create**.
5. Back in your Worker: **Bindings → Add binding → KV namespace**. Variable name `KV` (capitals), choose `nuhomeos`, save.
6. Prayer and bedtime alerts: Worker → **Settings → Triggers → Cron Triggers** → add `* * * * *` (every minute). For the optional 8 am good morning, also add `0 0 * * *`. For Magic Import: **Bindings → Add binding → Workers AI**, variable name `AI`.
7. Copy the Worker's address (ends in `.workers.dev`). In the app: your initial → **Notifications** → paste it → **Save**.
8. On each iPhone, open NUHomeOS from its Home Screen icon: your initial → **Turn on notifications** → Allow. Then **Send me a test**.

Needs iOS 16.4 or newer. Messages go to the other people, not to whoever did the action. If you change the sender's code or project name, edit the three lines at the top of `notifications-worker.js`.

## Reminders

Every event reminds the people it is for, **1 day before** unless you choose otherwise (None, 5 or 30 minutes, 1 hour, 1 or 2 days). All-day events and public holidays use 9 am; holidays go to everyone. Something only for a child goes to the adults. A reminder whose time has already passed when the event is added is not sent.

It needs the latest `notifications-worker.js` with the every-minute Cron Trigger, and the latest `firestore.rules`.

## Usage page (Super Admin only)

Your initial → **Usage** shows today's Cloudflare use against the free limits, with a button to Firebase's own usage page. (Google only hands Firebase figures to the app when billing is on.) It needs the latest `notifications-worker.js`, and:

- **Cloudflare:** My Profile → **API Tokens → Create Token → Custom token**, permission **Account → Account Analytics → Read**. In your Worker → **Settings → Variables and Secrets**, add two **Secrets**: `CF_API_TOKEN` (the token) and `CF_ACCOUNT_ID` (the Account ID shown on the Workers & Pages page).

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

## Salary record

**Money → Salary**, for admins and the helper only. Each month an admin taps **{Month} Salary Paid**, changes the loan repayment if needed, and confirms. **Add Past Months** under **Other Options** fills in earlier payments. Nothing needs confirming in the app. The helper makes a PDF statement in Bahasa Indonesia and English for any period.

- Publish the new `firestore.rules` first, or the screen stays locked.
- Fill in **Salary → Statement Details** once. These details are kept in your database, never in these files.
- Records cannot be edited or deleted. Cancel a wrong one and add it again.

## Updating from an earlier version

1. Firebase → Firestore Database → **Rules**: replace with the new `firestore.rules` and **Publish**. Do this first.
2. Upload the new files to GitHub (your `config.js` stays as it is) and wait for the green tick under **Actions**.
3. If `notifications-worker.js` changed: Cloudflare → your Worker → **Edit code**, replace everything, **Deploy**. It does not go to GitHub.
4. On each phone, pull down on a page to reload (that waits for the new version), or close the app fully and open it twice. The app opens from the copy on the phone, so every release needs a new number in both `version.js` and `sw.js`. On the big screen, reload twice.

## Weekly backup (free, about 5 minutes)

The notifications Worker copies the database into its own `KV` storage once a week, at 3 am in Malaysia, and keeps each copy for 60 days. Photos, ticked-off marks, thanks, notifications and the activity log are left out. No web address gives the copies out.

1. The Worker needs the `SERVICE_ACCOUNT` secret (Firebase → Project settings → Service accounts → Generate new private key). Delete the downloaded file afterwards.
2. Google Cloud → **IAM**: give that service account the **Cloud Datastore Viewer** role.
3. Paste the latest Worker code in Cloudflare and Deploy. The every-minute Cron Trigger it already has runs the backup.
4. The next morning, open the KV namespace: there should be an entry `backup:<date>/complete`. No entry means it did not finish; it tries again the next night.

The copies hold money and salary records, so keep your Cloudflare account protected with two-step sign in. There is no restore button: the copies are for getting records back by hand if something goes badly wrong.

## Who can do what

| | Admin | Adult | Helper | Family screen |
|---|---|---|---|---|
| Add tasks | yes | yes | no | yes |
| Delete tasks | yes | yes | no | no |
| Add calendar events | yes | yes | yes | yes |
| Change or remove events | any | any | own | own |
| Tick tasks | any | any | own and "Anyone" | any |
| Shopping list and notes | yes | yes | yes | yes |
| Set up routines, give rewards | yes | yes | no | no |
| Home Info (Wi-Fi, address, parking) | yes | yes | no | no |
| Plan meals | yes | yes | yes | yes |
| Add or change recipes | yes | yes | yes | no |
| Add family photos | yes | yes | if allowed | no |
| Bedtime, azan and photo frame settings | yes | no | no | no |
| Tonight (later, skip, Guest Mode) | yes | no | no | press and hold |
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
- **Correcting things:** tap a task's or a note's words to edit it (tasks: parents; notes: whoever wrote it, or a parent).
