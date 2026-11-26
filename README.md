# War Room

A plain, ad-free game of world conquest for you and your friends. Someone creates a game, sends the link, everyone types a nickname, and the host presses **Begin**.

- Classic rules: 42 territories, continent bonuses, 3-vs-2 dice, card sets (4, 6, 8, 10, 12, 15, then +5 each time)
- 2–6 players on any device with a web browser
- A short briefing for every player: what happened last turn, and what to do right now
- No accounts, no ads, no tracking, no dependencies to install

---

## Part 1 — How it works (the learning part)

### The big picture

```
 Friend's browser ─┐
 Friend's browser ─┼──►  server.js  ──►  game.js (the rules)
 Your browser    ──┘        ▲
                            └── public/ (the web page: map + buttons)
```

There are only two kinds of program here:

1. **The server** (`server.js` + `game.js`) runs on one computer on the internet. It holds every game in memory, rolls all the dice, and checks every move against the rules. Because the server is the only one deciding outcomes, nobody can cheat by editing the page in their browser.
2. **The client** (everything in `public/`) is the web page each player opens. It draws the map, collects your clicks, and sends them to the server as *actions*. It never decides anything by itself.

### What happens when you click "Roll"

1. `client.js` sends a small message to the server: `POST /api/action` with `{ type: "attack", from: "alaska", to: "kamchatka", dice: 3 }`, plus your secret player token.
2. `server.js` looks up the game, finds you by your token, and hands the action to `applyAction()` in `game.js`.
3. `game.js` checks the rules (is it your turn? do those territories border each other? do you have enough armies?) and then rolls the dice. If anything's wrong it throws an error, and you see it as a little message at the bottom of the screen.
4. If the move was legal, the server **broadcasts** the new state to everyone in the game.

### Live updates: Server-Sent Events

How does your friend's screen update the moment you attack? When the game page loads, the browser opens a connection (`GET /api/events`) and **keeps it open**. The server writes a new message down that connection every time the game changes. This is called **Server-Sent Events (SSE)**, and it's built into every browser (`new EventSource(...)` in `client.js`). Every 25 seconds the server also sends a tiny `ping` so hosting providers don't close the connection for being quiet.

Each player gets their *own* copy of the state from `viewFor()` in `game.js`. That's how your cards stay hidden: the server only ever sends your cards to you.

### How you're remembered without an account

When you join, the server gives your browser a random secret **token**, and the page saves it in `localStorage`. If you refresh, the page sends the token again and you're back in your seat. If you switch devices mid-game, type the same nickname on the game's link and you'll rejoin. That only works while your old device is disconnected.

### How the map is drawn

`public/map.js` lists each territory's name, continent, and marker position (as longitude/latitude), plus rough coastline outlines and the 83 borders. The browser then:

1. Draws the coastlines.
2. Splits each landmass between its territories by giving every spot of land to the *nearest* army marker. This is a **Voronoi diagram**; see `clipHalfPlane()` in `client.js`.
3. Clips those shapes to the coastline, so territories never spill into the sea.

That's why you can move a territory's border just by nudging its marker coordinates in `map.js`.

### The files

| File | What it does |
|---|---|
| `server.js` | Web server: hands out pages, creates rooms, accepts actions, streams updates |
| `game.js` | The rules: setup, reinforcements, battles, cards, fortifying, winning |
| `public/map.js` | Territories, continents, borders, coastlines (shared by server and browser) |
| `public/client.js` | Everything you see and click |
| `public/style.css` | The look: parchment, ink, serif type |
| `public/index.html` | The empty page that `client.js` fills in |
| `package.json` | Tells hosting services how to start the app (`npm start`) |

---

## Part 2 — Try it on your own computer

1. Install **Node.js** (version 18 or newer) from https://nodejs.org. Choose the "LTS" download.
2. Unzip this folder, open a terminal in it, and run:
   ```
   npm start
   ```
3. Open http://localhost:3000. Click **Create a new game**, then open the same link in a second browser window (or a private window) to play against yourself.

Friends can't reach `localhost` from their homes, so to play together you need Part 3.

---

## Part 3 — Put it online (free) with Render

You'll do this once. Afterwards your game lives at an address like `https://war-room-xyz.onrender.com`.

1. **Make a GitHub account** at https://github.com (free) and create a new repository called `war-room`.
2. **Upload the files.** On the new repository's page, click *uploading an existing file* and drag in everything from this folder (`server.js`, `game.js`, `package.json`, `README.md`, and the `public` folder). Commit.
3. **Make a Render account** at https://render.com and sign in with GitHub.
4. Click **New → Web Service** and pick your `war-room` repository.
5. Fill in:
   - **Language / Runtime:** Node
   - **Build command:** *(leave blank, or `npm install`; there's nothing to install)*
   - **Start command:** `npm start`
   - **Instance type:** Free
6. Click **Deploy**. When it says *Live*, open the address Render shows you. That's your game.

**Good to know about the free plan:**
- If nobody has used the site for 15 minutes, Render puts it to sleep. The next visit takes about a minute to wake it up, so open the site a minute before game night.
- Open game pages check in with the server every few minutes so it won't fall asleep in the middle of a game.
- Games live in memory, so if Render restarts the server, games in progress are lost. (Saving games to a database is a good "next step" project.)
- To update the game later, edit the files on GitHub and Render redeploys automatically.

---

## Part 4 — Easy things to change

| Want to… | Change this |
|---|---|
| Different player colors | `COLORS` in `game.js` **and** in `public/client.js` |
| Starting armies | `START_ARMIES` in `game.js` |
| Card trade values | `tradeValue()` in `game.js` |
| Continent bonuses | `CONTINENTS` in `public/map.js` |
| Add/remove a border | `EDGE_LIST` in `public/map.js` |
| Fonts and colors of the page | `:root` variables at the top of `public/style.css` |

## Ideas for next time

- Save games to a database so they survive restarts
- A turn timer that auto-skips slow players
- In-game chat
- Fog of war or other house rules the host can toggle in the lobby
- A "game night" sound when it becomes your turn
