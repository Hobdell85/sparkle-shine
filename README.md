# Sparkle & Shine – setup guide

This is the version of the Sparkle & Shine app that runs from **GitHub Pages**, with everything stored in **Debra's Google account**:

- **Google Sheet** – jobs, clients, price list and settings (one tab each)
- **Google Drive** – photos and PDFs, in a folder called *Sparkle & Shine Files*
- **Gmail** – quotes, invoices, reports and reminders are sent from Debra's Gmail, with the PDFs attached

Setup takes about 20 minutes. Do it on a computer.

---

## Part 1 – Google (signed in as debrahobdell86@gmail.com)

1. Go to **sheets.google.com** and create a blank spreadsheet. Name it **Sparkle & Shine Data**.
2. In the sheet, open **Extensions → Apps Script**.
3. Delete the code in the editor, paste in everything from `apps-script/Code.gs`, then click **Save** (the disk icon).
4. Click the **cog (Project Settings)** on the left. Scroll to **Script Properties → Add script property**:
   - Property: `PIN`
   - Value: a PIN of your choice, e.g. 4–6 digits. You will type this into the app once on each phone or computer.
   - Click **Save script properties**.
5. Go back to the **Editor** (the `< >` icon). In the function list at the top choose **setup**, then click **Run**.
   - Google will ask for permission. Click **Review permissions**, choose Debra's account, then **Advanced → Go to Sparkle & Shine (unsafe) → Allow**. ("Unsafe" only means Google hasn't reviewed your own script.)
   - This creates the tabs in the sheet and the *Sparkle & Shine Files* folder in Drive.
6. Click **Deploy → New deployment**. Click the cog next to *Select type* and choose **Web app**.
   - Description: `Sparkle & Shine`
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Click **Deploy**, then copy the **Web app URL** (it ends in `/exec`). Keep it handy.

"Anyone" is needed so the app can reach the script. Nothing can be read or changed without the PIN.

## Part 2 – GitHub

1. Sign in at **github.com** (create a free account if needed).
2. Click **+ → New repository**. Name it `sparkle-shine`, leave it **Public**, tick **Add a README file**, then **Create repository**.
3. Click **Add file → Upload files** and drag in everything from this folder:
   `index.html`, `platform.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, `README.md` and the `apps-script` folder. Click **Commit changes**.
4. Open **Settings → Pages**. Under *Build and deployment* choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
5. After a minute or two the app is live at **https://YOUR-USERNAME.github.io/sparkle-shine/**

The repository holds no business data: no bank details, clients, jobs or photos. Those all live in Debra's Google account.

## Part 3 – Connect and move the existing jobs across

1. Open the app link on the computer. Paste the **Web app URL** from Part 1 and enter the **PIN**, then **Connect**.
2. Go to **Settings → Import from the Claude App → Choose Files**. Open the *Sparkle and Shine Migration* folder, select **every file** in it (Ctrl+A / Cmd+A), and confirm.
   It uploads the photos and PDFs to Drive, then saves the jobs, clients, price list and settings. Leave the page open until it says *Done*.
3. On Debra's iPhone, open the app link in **Safari**, connect with the same link and PIN, then tap **Share → Add to Home Screen**.

## Using it

Everything works as before. The differences:

- **Email to Client** – on a finished job, *Email Invoice & Report to Client* opens a ready-written email (address, subject and message filled in, both PDFs attached). Check it and tap **Send Email**. It goes from Debra's Gmail and appears in her Sent folder.
- **Email Payment Reminder** – the same for overdue invoices.
- **Share** – still there, for sending through WhatsApp or another app. On an iPhone the message is put into the email for you.
- **Your data** – open the *Sparkle & Shine Data* sheet any time to see every job, client and price. Leave the hidden *data* column alone: the app reads from it.
- **No signal** – photos and changes wait on the phone and send when signal returns.

## Changing the back-end code later

If `Code.gs` changes: paste the new code into Apps Script, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**. The web app link stays the same, so the app keeps working.

## Good to know

- Photos are stored in Drive with "anyone with the link can view", so the app can show previews. The links are long and random, and only appear inside the app.
- Gmail sending is limited to about 100 emails a day on a personal Google account.
- To connect a different phone or computer, open the app and enter the link and PIN. To change them on a device, go to **Settings → This Device → Disconnect**.
