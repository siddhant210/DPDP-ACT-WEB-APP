# Put it online, step by step

You will rent one computer (a "server") in Mumbai, and one script will install everything on it: website, backend, database, worker and HTTPS.

**Use invented data only** until you finish `docs/LAUNCH.md` (company, lawyer, security test).

You need: a bank card for AWS, a domain name, and your company details. Server cost is about US$24 a month plus tax and backup storage. Check the price on the AWS page before you click.

## Step 1. Make an AWS account

1. Go to https://aws.amazon.com and choose **Create account**.
2. After login, open your name (top right) > **Security credentials** > **Assign MFA device**. This protects your whole business, so do not skip it.

## Step 2. Buy a domain

Buy one from any seller (GoDaddy, Hostinger, Namecheap...). In this guide it is `yourcompany.in`, and the app will live at `app.yourcompany.in`.

## Step 3. Set up email (start early, AWS has to approve it)

The app sends login links and codes by email. **Without email nobody can sign up.**

1. In the AWS search box type **SES** and open **Amazon Simple Email Service**. At the top right choose the region **Asia Pacific (Mumbai)**.
2. Open **Identities** > **Create identity** > **Domain**. Type `yourcompany.in` and create it.
3. AWS shows some DNS records. Add each one in your domain seller's **DNS** page, exactly as shown. Wait until SES says **Verified**. It is often quick but can take up to 72 hours.
4. Open **Account dashboard** > **Get set up** > **Request production access**. Choose **Transactional**, and explain: "Login codes, consent receipts and privacy notices for registered users." Until AWS approves, email goes only to addresses you verified in SES.
5. Open **SMTP settings** > **Create SMTP credentials** and download the CSV file. AWS shows the password only once. Open the file in Notepad, not Excel. If AWS offers two types, both work: **Mail Manager** (username starts with `inp-`, use the server name from the file and the plain values, not the base64 ones) or **IAM user** (username starts with `AKIA`).

While you wait for approval, you can test by adding your own email under **Identities** > **Create identity** > **Email address**.

## Step 4. Make the server

1. In the AWS search box type **Lightsail** and open it. Choose **Create instance**.
2. Location: **Mumbai**. Platform: **Linux operating system** (not "Linux apps"), then **Ubuntu 24.04**.
3. Turn on **Automatic snapshots**. This is your backup outside the server.
4. Choose the plan with **4 GB memory** (2 GB is enough for a test). Name it `consentdesk` and create it.
5. Open the server > **Networking** > **Attach static IP**. Write down the number, for example `13.200.1.2`.
6. On the same page, under **IPv4 Firewall** > **Add rule** > **HTTPS** > **Create**. The list must have only SSH (22), HTTP (80) and HTTPS (443).

## Step 5. Point the domain to the server

On your domain seller's **DNS** page add one record:

| Type | Name | Value |
|---|---|---|
| A | `app` | your static IP |

## Step 6. Open the server and get the code

In Lightsail open the server and click **Connect using SSH**. A black window opens. Paste one command at a time and press Enter.

Make a key so that the server can read your GitHub code, even when it is private:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub
```

It prints one long line starting with `ssh-ed25519`. Copy it. On GitHub open your repository > **Settings** > **Deploy keys** > **Add deploy key**, paste it, leave "Allow write access" **off**, and save.

Now download the code. If it asks "Are you sure you want to continue connecting", type `yes`.

```bash
git clone git@github.com:siddhant210/DPDP-ACT-WEB-APP.git app && cd app
```

## Step 7. Run the magic script

```bash
sudo bash deploy/setup.sh
```

It asks simple questions: your website address (`app.yourcompany.in`), company details, your email, and the SMTP username and password from Step 3. Then wait several minutes.

At the end it says **Email login works**. If it says email does not work, run `sudo bash deploy/email.sh` and paste the SMTP details again.

It also prints two lines, `ENCRYPTION_KEY` and `HASH_KEY`. **Copy both into a password manager.** If you lose them and the server, names and contacts can never be read again. Never send them on WhatsApp or email. Then type `clear`.

## Step 8. Check it

1. Open `https://app.yourcompany.in`. You must see the lock sign.
2. Click sign up, and use **the same email you gave as platform owner**.
3. Open the link in your email, log in, and scan the QR code with Google Authenticator.
4. Open `https://app.yourcompany.in/platform`. This is your own customer list.
5. Publish a notice, open your consent page on your phone, give consent, then withdraw it.

You are online.

## Later

**Install a new version of the code** (it makes a backup first):

```bash
cd ~/app && git pull && sudo bash deploy/update.sh
```

**Add Razorpay or SMS, or change a setting:** open the settings with the first command, save with Ctrl+O, Enter, Ctrl+X, then run the second.

```bash
sudo nano ~/app/deploy/app.env
```

```bash
sudo bash ~/app/deploy/update.sh
```

**Backups:** one is saved every night in `deploy/backups` and kept for 14 days. AWS snapshots keep a copy outside the server. Practise a restore once before real customers:

```bash
sudo ls ~/app/deploy/backups
```

```bash
sudo bash ~/app/deploy/restore.sh backups/FILE-NAME.dump
```

## If something goes wrong

| Problem | What to do |
|---|---|
| Website does not open | Check the A record (Step 5) and that HTTPS 443 is in the firewall (Step 4) |
| No lock sign, or a certificate error | The domain was not ready yet. Wait 10 minutes, then run the restart command below |
| Email or a customer's code does not arrive | Run `sudo bash deploy/test-email.sh their@email.com`. Check spam. If SES says **sandbox**, only addresses you verified in SES get email, until AWS approves production access. For a login error run `sudo bash deploy/email.sh` |
| Staff wait for a login code by email | It is never sent. It is in the authenticator app where they scanned the QR code |
| `Permission denied (publickey)` | The deploy key was not added to GitHub (Step 6) |
| Someone lost their phone | They log in with a recovery code: **Lost your phone?** on the login page. No codes either? First make sure it is really them, then run `sudo bash deploy/reset-login.sh their@email.com` |
| The answers were wrong, or the keys were seen by someone, and nobody has signed up yet | Run `sudo bash deploy/start-over.sh`, then `sudo bash deploy/setup.sh`. It refuses if there are accounts |
| Setup stopped halfway | Read the last lines. Fix the problem, then run `sudo bash deploy/update.sh`. It continues with the answers you gave |

Restart the web door:

```bash
cd ~/app/deploy && sudo docker compose restart caddy
```

See what the app is saying:

```bash
cd ~/app/deploy && sudo docker compose logs --tail 50 web worker caddy
```

## Growing up

One server is fine for a demo and first customers. If it stops, the website stops until it is back. Before large customers, move the database to Amazon RDS in Mumbai (point-in-time recovery), and run two web servers behind a load balancer.
