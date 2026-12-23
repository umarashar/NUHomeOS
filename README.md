# Home OS (phone app)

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
           with: { distribution: temurin, java-version: 21 }
         - run: npm install --no-audit --no-fund
         - run: npm test
         - run: npm run test:rules
   ```
3. A green tick means the rules behave as intended. If it is red, send me the error text and do not record real money yet.

Then, on your own phones: record a test top-up, have your helper tap **Received**, record a test spend with a photo, and check all three phones show the same balance.

## Who can do what

| | Admin | Adult | Helper |
|---|---|---|---|
| Add and delete tasks | yes | yes | no |
| Tick tasks | any | any | own and "Anyone" |
| Shopping list and notes | yes | yes | yes |
| See and record petty cash | yes | if allowed | if allowed |
| Count cash | yes | no | yes |
| Top up, cancel a record, pay back, adjust | yes | no | no |
| Edit or delete a money record | no | no | no |

A wrong money record is cancelled (both stay in the history) and entered again. A record already paid back cannot be cancelled; fix any difference with a cash count.

## Good to know

- **No signal:** the app opens and saves on the phone, then sends when it is back online and open.
- **Free limits:** 1 GB of data, 50,000 reads and 20,000 writes a day, per project. Three people should use a small part of this. Receipt photos are shrunk and kept in the database (room for a few thousand).
- **Backups:** the free plan does not back up for you. Now and then, use **Money → Export records**.
- **Lost phone:** open your initial → the person → untick **Can use the app**.
- **Not in this version:** the LG Swing screen, children's missions, phone notifications, and editing a task (delete it and add it again).
