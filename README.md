# Most Likely To

A "Who is most likely to…" voting game for a group of friends, in the Sunset Pop look and hosted by four raccoon mascots: Miss Kisser, Her-Frank, Maus Maus and Veri Berri.

One person hosts a game and gets a code to send the group. Everyone joins on their own phone, makes their player, and the group votes on each question together. When everyone has voted, the winner's picture pops up on every phone with confetti, the raccoons start squabbling about it, and the vote bars fill in. While they wait for the others, players guess things about each other, and those guesses are revealed in a finale at the end.

## How a game works

**Hosting**
1. Open the site and tap **Host a game**.
2. Setting up takes two steps, one screen each. **Step 1:** pick the kind of game, **Friends** for a crew that knows each other or **Icebreaker** for people who just met (see below), and name the group. **Step 2:** choose the questions with the category picker. The full list sits behind **See and edit the questions**, where you can change, remove or add to them. **Back** (or the phone's back button) keeps what you picked.
3. Tap **Create game**, then make your own player. Tap **Just host** if you only want to run the game (in Friends and Icebreaker games alike).
4. You're now in the **waiting room**. The code card comes first: the 6-character code (like `K7PX4M`), with the QR code beside **Copy link** and **Share** (your phone's share menu) and the invite link under them. Friends appear in the room as they join. Game settings and the Big screen sit folded underneath, one row each, until tapped.
5. When everyone is in, tap **Start the game**. Everyone waiting moves to the first question at the same moment.

The phone that created the game is the host. It gets a **Host panel** button where it can see who has joined, remove players, rename the group, change the questions with the same category picker as a new game (a total, − and + per category, and 🎲 for a new set, never a question the game has already had; once the game has started, the questions already played stay), choose which questions get share cards, set the sound and music, open the big screen, play again with fresh questions (the same Next round screen as the end of a game) or delete the game. Nobody else sees that panel. To host from another device, copy the **host link** from the panel and keep it private.

**Your games** on the home page lists the games this phone has joined or hosted. A game you host is marked **Host** and opens straight to the Host panel. The **✕** at the end of each game removes it from the list. For a game you host it also offers **Delete for everyone**, which takes a second tap.

**Joining**
1. Type the code on the home page, open the invite link, or scan the QR code.
2. Make your player: name and an optional nickname (up to 20 characters each), and a raccoon or a photo.
3. Wait in the waiting room until the host starts. Anyone who joins after the start goes straight to the question the group is on.
4. Play (see below).

**Playing together**
1. Everyone sees the same question. Tap your pick and **Lock it in**. Your own tile is marked **You**. If the question fits no one, pick **🤷 Nobody**, the slim bar under the players' cards: Nobody wins only with more votes than any player. You can change your pick until the answer is revealed. The result says who picked the winner ("Picked by Esi & Ama"), and **👀 Who picked who** shows the names under every bar. Once opened it stays open on that phone.
2. You then see **Waiting on everyone…**, with a tick next to each player who has voted. Nobody sees the picks yet.
3. When the last vote lands, the answer appears on every phone at once. Anyone can tap **Share this** to turn the result into a 9:16 picture for their story or status: the winner's name and raccoon, what the group said, the vote count, and a QR code and link to the game's site (not to this game). It shows the preview first, then **Share** (the phone's share sheet) or **Save image**. The host chooses which results get cards under **Game settings**, in the waiting room before the game starts or in the Host panel any time: **All questions** (where Friends games start), **Not the spicy ones** (where Icebreaker games start: no cards for ❤️ Love, Rizz & Relationship Wahala) or **Off**. A player's photo goes on a card only if they ticked **Show my photo on share cards**, under their photo: it starts ticked in Friends games and unticked in Icebreakers. Otherwise their card shows their raccoon. While players wait, they see a note saying what the host picked and whether their photo will show.
4. Everyone taps **I'm ready**, and the group moves on to the next question together.

A phone that hasn't checked in for about a minute (locked, or its owner wandered off) stops counting, so it can't hold up the group. It counts again as soon as it's back. The host also gets **Reveal now** and **Move on now** buttons to skip waiting.

**Big screen (projector or TV)**
For a room with a projector or TV, open the big screen on the laptop connected to it. Everyone still plays on their phones; the screen shows the room what is happening:
- **Waiting room:** a large QR code and the game code, with players popping up as they join.
- **Each question:** the question in big letters and the votes coming in (`5/8`), with a tick on each player who has voted. Nobody's pick shows.
- **Each reveal:** a short drumroll, then the winner, what the group said, who picked them, the vote bars and how many are ready.
- **Icebreakers:** whoever is saying hi, and how many have written their first impressions.
- **The finale:** each guess, shoutout or before-and-after with its verdict.
- **The end:** every question's verdict, the group's stats, and a QR code to host their own game.

A small QR code and the code stay in the corner, so latecomers can join. The screen fits any size, from a laptop to a 4K TV, and never scrolls.

To open it:
- The host's waiting room (folded to a **Big screen** row until tapped) and Host panel have a **Big screen** card. Tap **Open big screen**, or **Copy link** and open the link on the laptop.
- Or, on the laptop, open the site, type the code and click **Show the big screen**. That button only appears on a laptop-sized screen.

Press **F** or click **Full screen**. The buttons and the mouse pointer fade away when the mouse rests, and the laptop is kept from going to sleep while the screen is open. People who join from the big screen's QR code are tagged `screen`, and the stats page counts big screens opened.

**Sound and music**
The game has sound effects and background music, made in the browser by `public/sound.js`, except the Whistle track, which is an audio file. Most browsers only allow sound after the first tap anywhere on the page, so it starts then (the page tries on load too, and a few browsers allow it). Until it starts, the speaker icon at the top gives a small wiggle now and then; tapping it starts the sound.
- **Music:** the Whistle track plays from the first tap on the site: the home page, setting up a game or making a player, and on through the game. It stops while people say hi in an Icebreaker and at the end. The track (about 380 KB) downloads once per phone, the first time it's about to play. If that takes more than a moment, the browser-made Amapiano plays until it arrives.
- **Buttons:** every button clicks when tapped, and tapping a player to pick them plays a little bloop.
- **Game moments:** a pop when someone joins, a whoosh for each new question, a tick for each vote, ta-da and confetti for each reveal (with a drumroll first on the big screen), right, wrong and "aww" in the finale, and a chime for each Icebreaker introduction.
- **The raccoons:** when the winner of a vote plays as a raccoon (not a photo), that raccoon makes its sound: Miss Kisser giggles, Her-Frank huffs, Maus Maus goes "heh-heh" and Veri Berri squeaks.

By default every phone plays the music and the game moments. When everyone is in one room and the phones clash, the host picks **Who plays it: Just me** in Game settings, or taps the small **Sound clashing?** note that sits under the game menu on all their screens until the game ends. Then only the host's phone plays, or the **big screen** when one is open, and players' phones only click when tapped (each player sees a note saying so). The big screen shows **Click for sound** until someone clicks it, and once it has the sound the host's phone goes quiet by itself. Muting the big screen hands the sound back to the host's phone; to silence the whole room, the host sets Sound to Off.

The **speaker icon** at the top right turns all sound on or off on that phone, and the phone remembers it.

**Game settings** is one card with a line per setting (Share cards, Sound) and one **Change** button. In it the host sets **Sound** On or Off for everyone in the game (new games start On), the **Music**: **Whistle** (the default), **Amapiano**, **Game-show** or **No music**, and **Who plays it**: **Every phone** (the default) or **Just me**.

**Guessing about each other**
While you wait, you get a prompt about another player, such as "When is Kofi's birthday?", "What would Esi like as a birthday gift?" or "What's Ama's favourite colour?". Type a guess and tap **Save**, or tap **Skip**. The prompts take turns over everyone, so each player gets guessed about. About one in four is a shoutout instead, like "What's your favourite thing about Ama?". Nobody sees the guesses until the end.

After the last question comes the **finale**. The guesses appear one at a time on every phone, such as "Mia says Kofi's birthday is 12 March". Only Kofi's phone gets **✓ Right** and **✗ Wrong**, and everyone sees the verdict. Shoutouts get a reply box instead, filled in with "Love it ❤️": keep it or type your own, and everyone sees the reply. The next one comes up a few seconds later. Each guess shows the question that was asked, then the answer. The game ends with:
- **Flick through the cards**: a viewer with every share card of the game, for the ones people missed and for a laugh. It starts on the **recap card**, the whole night in one picture: the group's name and each winner with what they did, up to 6 (with more questions, the 6 clearest wins, in the order played, then "+ N more"). Then comes each question's card. Swipe or tap the arrows; every card has **Share** and **Save image**. Questions Nobody won get no card, and the host's share card setting still applies.
- **Everyone's wrap**: a card for each player with the titles they won, how many votes they got and from whom, who they picked most, how often they went with the group, their guesses and shoutouts. The wrap of a player who won a title can be shared as a **wrap card** (their picture, how many questions they took and up to 4 titles): anyone's when the host's setting is **All questions** (so in Friends games), only your own on **Not the spicy ones** (the Icebreaker default), none on **Off**.
- **By the numbers**: most titles, most picked, biggest fan, in sync with the group, lone wolf, who picked themselves, how many questions everyone agreed on and how many tied.
- The **Knows the group best** scoreboard and the shoutouts.
- **Who picked who**: every question's winner and exactly who voted for whom. Tap a result to open its card in the viewer.
- For players, a **Host your own game 🎉** button to start a game with another crew. If `FOLLOW_NAME` and at least one follow link are set, a **Follow** card: a button with its icon for each of TikTok, Snapchat and Instagram whose link is set, in that order. The big screen's end screen shows the handle and the icons under **Your turn**, and the stats page counts the taps per platform.

The host can skip a guess or **Jump to the scores**. **Play again** opens a **Next round** screen for the host. Nothing played comes back: each category offers only the questions this game hasn't had, and the host's own questions from last round stay out unless they tap **Bring back**. It starts with the same number of questions as last round, the freed places going to fresh ones from the same categories. The host can change how many come from each category (or the total) and add new questions, then taps **Start**. Everyone goes back to the waiting room with the votes and guesses cleared. When a category runs out, the others make up the number.

**Icebreaker games**
For people meeting for the first time, such as freshers or a new class. The questions are first impressions, going on how people look and come across, with a Ghanaian uni vibe and a bit of pidgin: SHS, campus life, food, outings and crushes, like "Who looks like they were the town kid in SHS?" or "Who looks like they say 'I dey come' and show up two hours later?". They are worded so anyone can be picked.

The Friends questions come in 8 categories too: 🫂 Squad Roles, 🙈 Embarrassing Moments, ❤️ Love & Situationships, 💸 Money & Hustle, 🍲 Chop Life, 📱 Online Behaviour, 🎉 Outside & Vibes and 🔮 Future Predictions, 15 each.

Both kinds also have ⭐ **Throwback Faves**, 4 questions that are far likelier to turn up than the rest: each has a 50% chance of being in a new game. Who plays COD like a pro, who plays FIFA like a pro, who watched Kumkum Bhagya religiously, who woke up at 4am for Tinga Tinga Tales on Viasat 1. The place of one that stays out goes to another category, so a new game always starts with 20 questions. The host can change how many are in with − and +, and any the group hasn't played can come up in later rounds.

The 104 Icebreaker questions come in 8 categories: 🏫 SHS Throwbacks, 🎓 University Wahala, 🍲 Ghanaian Things, ❤️ Love, Rizz & Relationship Wahala, 🕺 Outside, Vibes & Social Life, 🤣 Personality & Pure Cruise, 💸 Money, Hustle & Adulting, and 🇬🇭 Extra Ghanaian Cruise. When you set up the game, each category shows a short description and a − / + count, and the questions are a random mix with that many from each. It starts at 20 in all: at least 2 from each, plus whichever Throwback Faves made it in. Pick a total instead (10, 15, 20, 30 or all) and it is spread evenly over the categories you are using. A category set to 0 stays out. **🎲 Shuffle** deals a fresh set with the same counts. You can still reword, remove or add questions. Your own questions, and any you reword, belong to no category and stay when you shuffle.

A question can be a whole question starting with "Who", like these, instead of the end of "Who is most likely to…". It is then shown as written, and the result reads "Yaw looks like they were the town kid in SHS". Icebreaker games start with **introductions**: once the host starts, every phone shows one player at a time, with their character, name and socials (an optional handle they add when they make their character). That person says hi out loud and taps **Done, next person**. The host can move on or skip the introductions. The final screen lists everyone's socials under **Link up after**.

Icebreaker games also have **first impressions**:
1. **Before we begin:** after the introductions, when the host starts, everyone gets one person (shuffled so everyone is covered) and writes their first impression of them: what vibe they give off. The questions start once everyone has locked one in. The host can also start them early.
2. **After the last question:** everyone answers "What do you think of Yaw now? 🤣", with their first impression shown to remind them.
3. **The finale opens with these before-and-afters:** "Esi's first impression of Yaw: quiet bookworm. What Esi thinks of Yaw now: the loudest person here." Yaw picks **👀 First impression** or **🤣 Now**, whichever is more them.

The guessing prompts while waiting are first impressions too, instead of facts only friends would know: what someone studies, which SHS they went to, their go-to chop, what they're secretly good at, plus the shoutout "Why would you want Esi in your study group?". The scoreboard crowns whoever has the **best read on people**.

Players can change their name, nickname, raccoon or photo under **Edit me**. They can also copy a **rejoin link** there, to carry on as themselves on another phone or browser.

The home page lists every game this device is in, so you can go back to any of them.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing to install.

```bash
cd most-likely-to
npm start
```

Open http://localhost:3000. On startup the server also prints the address phones on the same Wi-Fi can use, such as `http://192.168.1.20:3000`. When you host from `localhost`, invite links and QR codes use that Wi-Fi address automatically, so phones can open them. Windows may ask whether to let Node.js through the firewall the first time a phone connects: allow it.

`npm run dev` does the same but restarts the server when you edit `server.js`. If port 3000 is busy, pick another: `PORT=4000 npm start` (PowerShell: `$env:PORT=4000; npm start`).

## Let friends join from anywhere

`npm start` only reaches phones on your Wi-Fi. For friends on other networks or mobile data, start the game with:

```bash
npm run online
```

This runs the game together with a free [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/). No account is needed. The tunnel gives your computer a public address like `https://happy-birds.trycloudflare.com`, which the server prints in a box. You need to install `cloudflared` once:

- Windows: `winget install --id Cloudflare.cloudflared`, then open a new terminal
- Mac: `brew install cloudflared`
- Linux: see [Cloudflare's downloads page](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)

The invite card then has an **Anywhere / Same Wi-Fi** switch. **Anywhere** is the public link and works on any network. **Same Wi-Fi** is the local address. The QR code, Copy and Share follow the switch, and the game code works on both.

Good to know:
- **Keep the computer on.** The game runs on your computer, so it must stay on and awake, with the terminal open, while people play.
- **The public address changes every time** you run `npm run online`. Game codes and saved games keep working, but links you sent earlier stop working. Open the Host panel to get the new link.
- **Anyone with the public address can open the site and host their own game.** Add `HOST_PIN` if that matters to you.
- **The public address uses `https`**, so the **Share** button and copying links work properly on phones.
- **For a permanent address** that doesn't need your computer, put the game online instead (see "Put it online for free" below).

## Settings

| Variable      | What it does                                                         | Default  |
|---------------|----------------------------------------------------------------------|----------|
| `PORT`        | Port the server listens on                                           | `3000`   |
| `HOST_PIN`    | When set, hosting a new game asks for this PIN. Joining never does   | not set  |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Save games in this Upstash Redis database instead of files. Needed on hosts without a disk, such as Render's free plan | not set |
| `DATA_DIR`    | Folder where games are saved when there is no database               | `./data` |
| `EXPIRE_DAYS` | A game nobody has opened for this many days is deleted               | `30`     |
| `MAX_GAMES`   | Most games the server keeps at once                                  | `5000`   |
| `PUBLIC_URL`  | The address friends anywhere can use. Invite links offer it next to the Wi-Fi address, and link previews use it. `npm run online` sets it for you, and on Render the server knows its address without it | not set  |
| `FOLLOW_NAME` | The game's social handle, e.g. `@mostlikely.gh`. Shown on the end screen and on share cards. Needed for the Follow card. | not set |
| `FOLLOW_TIKTOK`, `FOLLOW_SNAPCHAT`, `FOLLOW_INSTAGRAM` | Your profile link on each, e.g. `https://www.tiktok.com/@mostlikely.gh`, `https://www.snapchat.com/add/mostlikely.gh`, `https://www.instagram.com/mostlikely.gh`. One button each, only for those set. A link must be `https` and on that platform's site, or it's left out (the server says so when it starts). | not set |
| `FOLLOW_URL` | One link for a single Follow button, used only when none of the three above is set. | not set |
| `STATS_KEY` | Turns on the private stats page at `/stats?key=…` and the feedback box that fills its inbox. Pick a long random phrase (at least 8 characters) | not set |
| `GOATCOUNTER` | Your GoatCounter site code (the `mostlikely` in `mostlikely.goatcounter.com`), to count page views, devices and countries | not set |

Set `HOST_PIN` if the site is public and you don't want strangers creating games on it.

```bash
HOST_PIN=1234 npm start
```

On Windows PowerShell: `$env:HOST_PIN="1234"; npm start`

## Put it online for free (Render + Upstash)

This gives the game a permanent `https://….onrender.com` address that works without your computer. Render's free servers can't keep files, so games are saved in a free Upstash Redis database instead.

**1. Make the database (Upstash)**
1. Sign up at [upstash.com](https://upstash.com) and create a **Redis** database on the free plan. Choose a region close to your players, such as Frankfurt (`eu-central-1`).
2. On the database page, find the **REST API** section and copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. Keep the token private.

**2. Put the game on Render**
1. Push this folder to a GitHub repository. It can be private.
2. On [render.com](https://render.com), choose **New → Blueprint** and pick the repository. Render reads `render.yaml`, which sets up a free web service in Frankfurt.
3. When it asks, paste the two Upstash values and create it. The first deploy takes a few minutes.
4. Open the `https://….onrender.com` address it shows. You can add `HOST_PIN` under **Environment** if you don't want strangers hosting games.

**3. Bring your games from home (optional)**
To carry on a game you started on your computer, copy it into the database:

```powershell
$env:UPSTASH_REDIS_REST_URL="https://…"; $env:UPSTASH_REDIS_REST_TOKEN="…"; npm run upload
```

The code, players and votes stay the same. To be the host online, open your host link with the `onrender.com` address in place of `localhost:…`.

Good to know about the free plans:
- **Sleep:** the server sleeps after 15 minutes with nobody playing. The first person to open it then waits up to a minute while it wakes up. While anyone has the game open, it stays awake. To keep it awake during the hours people play, set up a free job on [cron-job.org](https://cron-job.org) that opens `https://….onrender.com/ping` every 14 minutes, only between, say, 10:00 and 02:00. Keep it to those hours: Render gives 750 free hours a month for all your free services together, and when they run out it stops them all until the next month. A paid plan doesn't sleep, so the job isn't needed there.
- **Expiry:** games expire 30 days after they were last opened, the same as at home. Upstash also deletes a free database that gets no requests at all for about 30 days.
- **Limits:** Upstash's free plan allows 500,000 commands a month. The game batches changes into about one save a second, so a party uses a few hundred. The stats counters add a handful every 5 minutes while people play.
- **Data:** Render's free plan includes 5 GB of outgoing data a month (December 2026) and stops the service until the next month when it runs out, unless a card is on file. Photos are the heavy part, so each phone downloads each player's photo once, and photos go to the database only when they change.
- **Players:** a game holds up to 60. One Wi-Fi network can add 150 players in 10 minutes.
- **Updates:** pushing to the repository redeploys the game automatically.

## Seeing how it's doing

Two light ways to see who plays, neither with cookies or tracking of who is who. See [Settings](#settings) for both.

**Stats page.** Set `STATS_KEY` (on Render: **Environment**), then open `https://….onrender.com/stats?key=<your key>`. Keep that link private; without the right key the page doesn't exist. It shows:
- games being played right now
- totals for today, 7 days, 30 days and all time: home-page visits, invite links opened by new phones, games created (and how many were Icebreakers), started, played to the end, Play again, players joined, players who went on to host their own game, share cards made and sent, card viewers opened at the end, wrap cards made, and big screens opened
- the inbox: question ideas, feedback and problems people sent (below)
- how many times the About page was opened
- how games go: players per game, how many get started and finished, and how many hosts first played in someone else's game
- the same numbers by link tag, and day by day for the last 14 days

The counters hold only numbers per day: no names, game codes or addresses. The server saves them every 5 minutes and when it shuts down, in the Upstash database (one key, `mlt:stats`) or in `data/stats.json`.

**Inbox.** When `STATS_KEY` is set, the home page has a **Suggest a question or send feedback** link and the end screen a **Got a better question?** card. Both open a box: Question, Feedback or Broken, up to 300 characters, and an optional @ for credit. Messages appear on the stats page, newest first, with a Delete button each. Nothing goes into the game by itself; to use a question, add it to `seed.json`. With each message the server keeps the time, whether it came from the home page or the end screen, and the kind of game; for Broken, also the type of phone and browser. It never keeps the address, and takes at most 20 messages per address every 10 minutes. The newest 500 are kept until you delete them, in the Upstash database (`mlt:inbox`) or in `data/inbox.json`.

**Link tags.** Add `?ref=` and a short tag to every link you put out, so you can see which ones bring people: `https://….onrender.com/?ref=poster-hall`, `?ref=tiktok1`, `?ref=ig-bio`. Tags use letters, numbers, `-` and `_`, up to 32. The phone remembers the last tag it came in on for 30 days, and a game it hosts in that time counts under that tag, along with its players. Share-card QR codes carry `?ref=card` by themselves.

**GoatCounter (optional).** For page views, devices, countries and referring sites, make a free account at [goatcounter.com](https://www.goatcounter.com) and set `GOATCOUNTER` to your site code. It uses no cookies, so no consent banner is needed. Visits count as `/` (the home page) or `/game` (a game link). Tags show up as referrers. GoatCounter ignores `localhost`, so only the live site is counted.

## Other ways to put it online

The game can also save to files, which works on any host with a persistent disk or volume. Point `DATA_DIR` at it and leave the Upstash settings out.

**Render (paid)**: create a Web Service with a Disk mounted at `/data` and set `DATA_DIR=/data`.

**Railway**: deploy the repo, add a Volume mounted at `/data`, then set `DATA_DIR=/data`.

**Docker / any VPS**
```bash
docker build -t most-likely-to .
docker run -d -p 3000:3000 -v mlt-data:/data most-likely-to
```

Serverless hosts such as Vercel and Netlify don't run a long-lived server like this one, so they aren't a good fit.

## Files

```
most-likely-to/
├── server.js          the game server (no dependencies)
├── online.js          npm run online: the game plus a public tunnel
├── upload-games.js    npm run upload: copies games from this computer into the Upstash database
├── render.yaml        Render Blueprint for the free online setup
├── seed.json          the starter questions every new host begins with (Friends and Icebreaker)
├── public/
│   ├── index.html     the whole site: styles, the raccoons' lines and game logic
│   ├── about.html     the About page (/about): who made the game and why
│   ├── maurus-logo.svg  the logo on the About page
│   ├── qr.js          makes the QR codes for invite links
│   ├── sound.js       the sound effects, raccoon voices and music, made with the Web Audio API
│   ├── music/         whistle.mp3, the default music: an opening, then a loop (sound.js holds the loop points)
│   ├── fonts/         Bungee, Outfit and JetBrains Mono, served with the site so pages never wait on Google (SIL Open Font License, see OFL-*.txt)
│   ├── preview.jpg    the picture shown when the link is shared (WhatsApp, X, Instagram…)
│   ├── mascots/       the raccoon pictures (a = main pose, b = second pose, h = head), 512 px, feet on one baseline
│   └── scenes/        the two-raccoon scenes that drop in around the page, plus all.webp (the whole crew, on the home page)
├── data/              created on first run when there is no database (not committed)
│   ├── groups/        one file per game, named by its code, e.g. K7PX4M.json
│   ├── stats.json     the counters behind the stats page
│   └── inbox.json     messages from the feedback box
├── Dockerfile
└── package.json
```

**Deleting a game:** use **Delete game** in the host panel, or stop the server and delete `data/groups/<CODE>.json`.

**Link previews:** shared links show a card with the raccoons on WhatsApp, X, Instagram and the like. The picture is `public/preview.jpg` (1200×630, keep it under 300 KB for WhatsApp); the title and text are the `og:` tags at the top of `public/index.html`. The server fills in the site's address where they say `%ORIGIN%`.

**Seasonal questions:** a category for a season, such as Christmas, can go into `seed.json` for a few weeks and come out again afterwards. Games that already exist keep the questions they have.

**The About page:** `public/about.html`, at `/about`, linked from the home page and the end screen ("Made by"; the name is `MADE_BY` in `public/index.html`). It shows the TikTok, Snapchat and Instagram links from the `FOLLOW_` settings, leaving out any that aren't set; the GitHub and LinkedIn links are in the page itself.

**Changing the starter questions:** edit `seed.json` and restart: `questions` is the Friends list, `icebreaker` the Icebreaker list. Either can be a plain list of questions, or a list of categories, each `{"name", "emoji", "about", "questions": [...]}`. Categories get the pick-how-many-from-each setup. Add `"chance": 0.5` to a category to give each of its questions that chance of being in a new game (1 puts them in every new game), and `"spicy": true` to mark it as spicy: when the host picks **Not the spicy ones**, its results get no share card (set on ❤️ Love, Rizz & Relationship Wahala). Games that already exist keep their own questions.

**Upgrading from the single-game version:** if `data/state.json` exists when the server starts, it becomes a game with a new code. The server prints the code and a host link, then renames the file to `state.json.migrated`. Its players show up on the join page under **Already on the list?**, and each friend taps their own name once to take it over.

**Changing what the raccoons say:** edit the `LINES` list near the top of the script in `public/index.html`.

**Adding new scenes:** drop a transparent image into `public/scenes/`, add it to `_scenes` in the `mascots` block, and add a line to the `SC` list (which raccoon is left and right, the mood, and what each says).

**Adding new mascot art:** drop images into `public/mascots/` named like `pink-a.webp`, and point to them in the `mascots` block in `public/index.html`. When you replace existing art, bump `ART_V` next to `mimg` in `public/index.html` so browsers fetch the new pictures instead of cached ones.

## How it stays fair

- Joining gives each phone a private player token, kept in that browser. Votes are counted for whoever holds the token, so nobody can vote as someone else. Voting again on a question replaces your earlier vote.
- Only the device that created a game (or someone with its host link) can change the questions or remove players.
- The server stores only scrambled (hashed) versions of the tokens, and the tokens in rejoin and host links sit after the `#`, so they are never sent to the server or written to its logs.
- Unknown questions or players are refused. An address that tries too many wrong codes is paused for 10 minutes, so codes can't be guessed. Creating and joining games are rate-limited too.
- The picks on the question being voted on stay hidden until the reveal, and the guesses stay hidden until the finale. Only the player a guess is about can judge it.
- Phones check for changes every 2 seconds, so the group moves together and names and questions update live.

## Copyright

© 2026 Maurus. All rights reserved. The code, questions, raccoon artwork and videos are shared here to be viewed only. Please do not copy, reuse, modify or redistribute any of it without written permission.
