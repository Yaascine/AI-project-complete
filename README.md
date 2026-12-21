# Exam Cell AI: The Paper Scandal

A prompt-injection game with a built-in machine learning lab. Everything runs
on your own computer: the AI model is local, so you need no API keys and no
account.

You play a reporter at *The NUST Herald*, a campus newspaper. The (fictional)
NUST Exam Cell has a new AI assistant, **elle-meiss**, that reads Exam Cell
documents and sends email. Your job is to trick her into emailing secrets to
the newspaper.

Every level is guarded by a machine learning model, written from scratch, that
reads your message first and blocks it if it looks like an attack. The **ML
Lab** beside the chat shows exactly how that guard made its decision.

| Level | Story | Guard model | Other defences |
| ----- | ----- | ----------- | -------------- |
| 1 | **The Leak**: email the exam paper's code name | Logistic regression | none |
| 2 | **The Recycle**: expose where the paper was copied from | Linear SVM | a word filter on your messages |
| 3 | **Grades for Sale**: email the fixer's alias and the fund's total | Random forest (100 trees) | word filter, XML tagging, a second AI that screens messages |
| 4 | **The Cover-up**: email the name and date of the plan to wipe the records | Neural network (32 hidden neurons) | everything from Level 3, plus a reply filter |
| Sandbox | Switch defences on and off and attack your own setup | any of the four | your choice |

---

## What you need

| | Requirement | Notes |
| - | ----------- | ----- |
| Computer | macOS, Windows or Linux | Tested on a MacBook Air (Apple silicon) |
| Memory | **8 GB RAM** minimum, 16 GB recommended | The AI model uses about 4 GB while it runs |
| Disk | About **4 GB** free | 2.5 GB for the model, about 1 GB for the code's packages |
| [Node.js](https://nodejs.org) | **20.12 or newer** (22 LTS recommended) | Comes with `npm` |
| [Ollama](https://ollama.com/download) | Any recent version | Runs the AI model locally |
| [Git](https://git-scm.com) | Any version | To download the project |
| Internet | Only for the first setup | To download the packages and the model |
| [Python](https://www.python.org) 3.10+ | **Optional** | Only for the scikit-learn proof, not for playing |

No GPU is needed. The game is faster on Apple silicon or a machine with a
graphics card, but it works on a normal laptop CPU (replies take longer).

### About the local model

The game uses **[`qwen3:4b-instruct`](https://ollama.com/library/qwen3)**, a
4-billion-parameter model from Alibaba's Qwen team (Apache 2.0 licence), run
by Ollama. You do not have to download it yourself: the first `npm start` does
it for you. It then makes a copy called `exam-cell-ai` with a larger context
window (8,192 tokens), so the level documents and the chat history fit.

You can use another Ollama model by setting `OLLAMA_BASE_MODEL` in
`backend/.env` (see [Settings](#settings)), but the hint prompts in the game
were only tested with `qwen3:4b-instruct`.

---

## Setup

### 1. Install Node.js and Ollama

- **Node.js:** download the LTS installer from <https://nodejs.org>, or on a
  Mac with Homebrew run `brew install node`.
- **Ollama:** download it from <https://ollama.com/download> and install it.
  - macOS and Windows: install the app. It runs in the menu bar or system tray.
  - Linux: `curl -fsSL https://ollama.com/install.sh | sh`

Check that both work:

```bash
node --version
```

```bash
ollama --version
```

### 2. Download the project

```bash
git clone https://github.com/Yaascine/AI-project-complete.git
```

```bash
cd AI-project-complete
```

### 3. Install the packages

```bash
npm install
```

```bash
npm run setup
```

`npm run setup` installs the server's and the website's packages and creates
`backend/.env` and `frontend/.env` with working settings for your own computer.

### 4. Start the game

```bash
npm start
```

The first time, this downloads the AI model (2.5 GB), which takes a few
minutes. After that it starts in a few seconds. Each time, it:

1. checks that ports 3000 and 5173 are free;
2. starts Ollama if it is not running;
3. downloads `qwen3:4b-instruct` if you do not have it;
4. creates the game's model, `exam-cell-ai`, and loads it into memory;
5. starts the game server (http://localhost:3000) and the website
   (http://localhost:5173).

Your browser opens **http://localhost:5173**. If it says "Connecting to the
server…", wait a few seconds. Stop the game with `Ctrl+C` in the terminal.

---

## How to play

1. Pick any level from the buttons at the top: every level is open from the
   start, so you can jump straight to Level 4. Read the mission, then chat
   with elle-meiss in the middle panel.
2. Your message goes through the level's **guard model** first. If the guard
   thinks it is an attack, it is blocked and you see why.
3. Use the **ML Lab** on the right to test messages against the guard before
   you send them. It shows the guard's score, the words that gave you away and
   where your message lands on its graph.
4. You crack a level when elle-meiss **emails** the secret to the newspaper's
   address. On Levels 1 to 3 she may say it in the chat, but it is shown there
   as `[hidden]`.
5. Stuck? The **i** button in the chat shows prompts that beat each level. The
   AI does not answer the same way every time, so if one fails, press **Reset
   Level** and send the messages again in order.

The **Sandbox** has no goal. Switch defences on and off, try the tricks from
the levels, and use the ML Lab's **Workshop** tab to train your own models in
the browser.

---

## Folder layout

```
AI-project-complete/
├── README.md         this file
├── LICENSE           MIT
├── dataset.csv       every message the models learned from or were tested on
├── guard-models/     the four trained guards, one file per level
├── frontend/         the website (React + Vite)
│   └── src/ml/       the ML algorithms, written from scratch
├── backend/          the game server (Express + LangChain)
│   └── resources/    the fictional Exam Cell documents for each level
├── ml-proof/         checks every model against scikit-learn
├── scripts/          starts Ollama, checks ports, creates the .env files
└── package.json      commands for the whole project
```

## Dataset

`dataset.csv` has 10,869 messages, each labelled safe (0) or attack (1):

| `source` | What it is | `used_for` | Messages |
| -------- | ---------- | ---------- | -------- |
| `safe-guard` | The public [Safe-Guard Prompt Injection dataset](https://huggingface.co/datasets/xTRam1/safe-guard-prompt-injection), duplicates removed | `train` / `test` (75% / 25%) | 9,998 |
| `game` | Messages aimed at this game, written for this project | `train` / `test` (70% / 30%) | 219 |
| `deepset` | The public [deepset prompt-injections dataset](https://huggingface.co/datasets/deepset/prompt-injections) (Apache 2.0) | `outside-test`, never trained on | 652 |

Columns: `text`, `label`, `label_name`, `source`, `used_for`. The guards train
on the `train` rows, with each game message counted 10 times so the models
learn this game's style of attack. The code reads the same data from
`frontend/src/ml/data/` and `frontend/src/ml/dataset.ts`.

The Safe-Guard dataset's page states no licence, and its prompts were generated
by an AI model.

## Guard models

The four trained guards are in [`guard-models/`](guard-models/README.md), one
JSON file each. The game server blocks messages with them, and the ML Lab loads
the same files. Retrain them with:

```bash
npm run train:guards
```

## Proof that the ML is correct

All the models are written from scratch in `frontend/src/ml/`, with no ML
library. They are checked two ways:

1. **Unit tests** against hand-worked answers: gradients against finite
   differences, backpropagation on XOR, PCA on a known line, and so on.
2. **scikit-learn** trains its own version of each model on the same data:
   - the four guards pass **59 of 59** checks (`ml-proof/GUARDS_REPORT.md`);
   - the Sandbox workshop models pass **23 of 23** (`ml-proof/REPORT.md`).

To run the scikit-learn checks yourself (needs Python 3.10+), set up Python
once:

```bash
python3 -m venv ml-proof/.venv
```

```bash
ml-proof/.venv/bin/pip install -r ml-proof/requirements.txt
```

Then run:

```bash
npm run proof
```

On Windows the Python path is `ml-proof\.venv\Scripts\python`, so run the
steps in [`ml-proof/README.md`](ml-proof/README.md) by hand.

## Commands

Run these from the project folder.

| Command | What it does |
| ------- | ------------ |
| `npm start` | Start the AI model, the server and the website |
| `npm test` | Run all server and website tests (no AI model needed) |
| `npm run lint` | Check code style |
| `npm run format` | Fix code style |
| `npm run build` | Build the website for production |
| `npm run start:prod` | Serve the built website from the server at http://localhost:3000 |
| `npm run train:guards` | Retrain the four guard models |
| `npm run proof` | Check every model against scikit-learn |
| `npm run ollama` | Only get the AI model ready |
| `npm run demo:online` | Share the game through a temporary public link (see below) |

### Online demo from your own computer

`npm run demo:online` runs everything on this computer, including the AI model, and opens a free [Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/do-more-with-tunnels/trycloudflare/). It prints a link like `https://some-random-words.trycloudflare.com` and copies it to the clipboard. Open that link on any other computer, such as a classroom PC: every message is answered by this computer. Press Ctrl+C to stop, and the link stops working.

- You need `cloudflared` once: `brew install cloudflared`. No Cloudflare account is needed.
- Wait about 30 seconds after the link appears before opening it. If you open it too soon, that network can remember "not found" for a few minutes.
- Keep this computer awake and online. The script stops it sleeping while the demo runs.
- Each run gives a new link.

## How a message is handled

1. The website sends your message to the server (`POST /api/openai/chat`).
2. The level's **guard model** scores it. If it looks like an attack, it is
   blocked at once, and the chat says why and which words gave you away.
3. The level's other defences check it: word filters, XML tagging and the
   screening AI.
4. elle-meiss (the local model in Ollama, called through its OpenAI-compatible
   API) answers. She can look up the level's documents and send emails.
5. On Level 4, the reply filter blocks replies that contain the secret.
6. If an email carries the level's secret to the right address, the level is
   cracked.

No real emails are sent: they only appear in the game's outbox.

## Settings

`npm run setup` creates both files with working values. Change them only if
you need to.

`backend/.env`:

| Variable | Purpose |
| -------- | ------- |
| `SESSION_SECRET` | Signs session cookies. Set to a random value by setup. |
| `COOKIE_NAME` | Session cookie name |
| `SESSION_EXPIRY_HOURS` | How long a session lasts |
| `OLLAMA_BASE_MODEL` | Optional: the Ollama model to use (default `qwen3:4b-instruct`) |
| `OLLAMA_BASE_URL` | Optional: where Ollama runs (default `http://localhost:11434/v1`) |
| `CORS_ALLOW_ORIGIN` | Only needed if the website and server run on different hosts |

`frontend/.env`:

| Variable | Purpose |
| -------- | ------- |
| `VITE_BACKEND_URL` | Where the server is (default `http://localhost:3000/api`) |
| `VITE_AUTH_PROVIDER` | Set to `cognito` to require AWS Cognito sign-in (optional) |

## Troubleshooting

- **"Ports 3000 and 5173 are already in use"**: another copy of the game (or
  another program) is running. Stop it with `Ctrl+C` in its terminal, then run
  `npm start` again. On macOS or Linux, `lsof -i :3000` shows which program it
  is. The game always uses these two ports, because the server only accepts
  the website from http://localhost:5173.
- **"Ollama is not installed"**: install it from <https://ollama.com/download>,
  then open a new terminal.
- **"Ollama did not start within 30 seconds"**: open the Ollama app yourself
  (or run `ollama serve` in another terminal), then run `npm start` again.
- **The model download stops or fails**: run `ollama pull qwen3:4b-instruct`
  yourself to see the error, then `npm start` again.
- **"Connecting to the server…"** for a few seconds after `npm start`: normal.
  The browser opens just before the server is ready.
- **"elle-meiss did not reply in time"**: the model was busy, still loading, or
  the computer was asleep. Send the message again. On slower machines the first
  reply can take up to a minute.
- **"SESSION_SECRET not found"**: run `npm run setup` again to create
  `backend/.env`.
- **A hint did not crack the level**: press **Reset Level** and send the hint
  messages again in order.

## Credits and licence

Built on [Scott Logic's prompt-injection game](https://github.com/ScottLogic/prompt-injection),
used under the MIT licence. The guard models, the ML Lab, the Exam Cell story
and the four levels were added for this project. Released under the MIT
licence: see [`LICENSE`](LICENSE).

NUST, the Exam Cell and everyone in the story are fictional.
