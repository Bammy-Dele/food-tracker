# 4-week food tracker

A web app that saves to your own Supabase database and syncs between devices.

## Set up (about 15 minutes, once)

### 1. Database
1. Create a free project at https://supabase.com. Save the database password somewhere safe.
2. Open **SQL Editor**, paste all of `schema.sql`, and press **Run**.
3. Open **Authentication > Sign In / Providers > Email** and turn off **Confirm email**. Supabase's built-in email only reaches members of your Supabase organization, so a friend would never get the confirmation.

### 2. Connect the app
Open `config.js` and fill in the project URL and the **publishable** key (`sb_publishable_...`). Both are under **Connect** or **Project Settings > API Keys**. That key is meant to be public; the rules in `schema.sql` protect the data. Never use the secret key.

### 3. Put it online
1. Create a public GitHub repository called `food-tracker` and upload every file in this folder to its top level.
2. Go to **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. In Supabase, open **Authentication > URL Configuration** and set **Site URL** to your Pages address, for example `https://your-name.github.io/food-tracker/`. Password reset links need this.

### 4. Accounts
1. Open the link and choose **Create an account**. Use the same email as your Supabase account so password reset emails reach you.
2. Sign in with that account on your other devices.
3. To share, open **Progress**, copy the invite code and send it. Your friend creates an account and enters it under **Join someone else's plan**.
4. When everyone has an account, turn off **Allow new users to sign up** in Supabase.

To test it locally first, run `python -m http.server` in this folder and open http://localhost:8000.

## How your data is protected
- Each change is saved on the device first, then sent. Offline changes wait and sync later.
- Each tick is saved separately, so two devices can edit the same day. If both change the same item, the latest change wins.
- The database keeps every earlier version. To go back to a past time, run this in the SQL Editor:

      select private.restore_plan('you@example.com', '2027-01-15 20:00+03');

- **Free Supabase projects have no automatic backups**, so use **Download backup** in Progress weekly.
- Free projects can be paused after a week of little use. The data is kept, and you can resume the project from the Supabase dashboard.

## If something goes wrong
- **"Waiting to sync" does not clear while online:** check that the project is not paused, that `schema.sql` ran, and that `config.js` is right.
- **A friend forgot their password:** they can create a new account and join with the invite code again. The shared plan is not affected.
- **Do not clear browser data while changes are waiting to sync.** Those changes exist only on that device.
