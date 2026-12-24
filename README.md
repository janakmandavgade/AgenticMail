# Agentic Mail

A Gmail client with an AI co-pilot. You chat with the agent ("find unread mail from Alice", "reply saying I'll join", "forward this to bob@x.com", "send it") and the app does the work in the UI: it switches views, fills the mail list with search results, opens emails, and opens the compose window already filled in. Nothing is sent until you click **Approve & Send**.

```
agentic_mail/
├── agent/        Python backend: FastAPI + LangGraph agent (LLM + Gmail tools)
├── ui/           Next.js frontend: Gmail UI, Google login, CopilotKit chat
└── agentic-ui/   Deployment snapshot (READMEs for the hosted demo only)
```

## How it works

```
 Browser (Next.js /mail layout)                   Next.js server                 Python agent (FastAPI)
┌───────────────────────────────┐   CopilotKit   ┌──────────────────────┐  HTTP  ┌──────────────────────────┐
│ CopilotChat  ── user message ─┼──────────────► │ /api/copilotkit      │──────► │ POST /agent/chat         │
│ MailWorkspace (agent state:   │                │  PythonAgentProxy    │        │  LangGraph:              │
│   ui_context, compose_draft)  │ ◄──────────────┼  (AG-UI events)      │ ◄──────┤  planner ⇄ action nodes  │
│  ├─ replays ui_actions        │ STATE_SNAPSHOT │  + Gmail access token│  state │  LLM chain:              │
│  ├─ compose window + approval │ + reply text   └──────────────────────┘        │  OpenRouter→Gemini→Groq  │
│  └─ list / detail pages       │                ┌──────────────────────┐        │  Gmail REST (read/search)│
│ Send / Approve ───────────────┼──────────────► │ /api/mails/send      │──► Gmail send                     │
│                ───────────────┼──────────────► │ /api/agent/approve   │──────► POST /agent/approve       │
└───────────────────────────────┘                └──────────────────────┘        └──────────────────────────┘
```

### One chat turn

1. You type in the chat. CopilotKit sends the message plus the agent state the UI keeps up to date:
   - `ui_context`: which page you are on (mail list and view, or the email you have open: id, subject, sender).
   - `compose_draft`: what is in the compose window right now (or `null` if it is closed), including your own edits.
2. `PythonAgentProxy` (`ui/lib/copilotkit-agent.ts`) adds your Google access token and your email address and calls `POST /agent/chat`.
3. The LangGraph agent (`agent/main.py`) runs `planner_node` (LLM) ⇄ `action_node` (tools) until the LLM answers in text. The system prompt includes today's date, your page, the last search results (with ids) and the open draft, so "this email", "the second one" and "make it shorter" work.
4. Every tool that should show something adds a one-shot command to `ui_actions`. The backend returns them in the state, along with the LLM's reply.
5. The proxy emits `STATE_SNAPSHOT` and the reply text. `MailWorkspace` (`ui/components/mail-workspace.tsx`) replays the turn's `ui_actions` once, in order:

| `ui_actions` type | What the UI does |
| --- | --- |
| `set_view` | navigates to `/mail?view=inbox|sent|read|unread` |
| `show_search` | shows the results in the mail list with an "Agent search" banner (navigates to `/mail` if needed) |
| `open_email` | navigates to `/mail/{id}` |
| `open_compose` | opens the compose window with the draft (new, reply or forward) |

`ui_actions`, `requires_review` and `pending_send` are reset at the start of every turn, so old commands never fire again and a send you did not approve is dropped.

### Agent tools

| Tool | What it does | What you see |
| --- | --- | --- |
| `SearchEmails(query)` | Gmail search with Gmail syntax (`from:`, `is:unread`, `newer_than:7d`, ...) | results in the mail list |
| `SetView(view)` | inbox / sent / read / unread ("go back" = inbox) | view switches |
| `OpenEmail(message_id)` | opens the email and returns its decoded content to the LLM | detail page opens |
| `GetEmailDetails(message_id)` | reads an email without changing the page | nothing |
| `ComposeEmail(to, subject, body)` | new email | compose window opens |
| `ReplyToEmail(message_id, body)` | recipient = the sender (`Reply-To` first; if you sent the original, its recipients), `Re:` subject, quoted original, Gmail thread headers | compose window opens with the sender in **To** |
| `ForwardEmail(message_id, to, note)` | `Fwd:` subject, forwarded body and the original attachments | compose window opens |
| `UpdateDraft(to?, subject?, body?)` | edits the open draft | compose window updates |
| `SendEmail()` | asks to send the current draft | compose window shows **Approve & Send** |

The LLM never invents recipients for replies; the backend reads them from the original message. Message ids are checked before Gmail is called.

### Sending and approval

- `SendEmail` never sends. It sets `requires_review` and `pending_send`, and the compose window shows an approval banner with **Approve & Send** / **Cancel**. You can still edit the draft.
- **Approve & Send** sends from the UI through `POST /api/mails/send` (the same path as the normal Send button, so attachments and reply threading work), then calls `POST /api/agent/approve` with `decision: "sent"`, which adds "Email sent to ..." to the agent's history.
- **Cancel** (or closing the window) reports `decision: "rejected"`.
- Replies include `threadId`, `In-Reply-To` and `References`, so Gmail files them in the original conversation.

### LLM providers

`MailAgent` builds a fallback chain from whichever keys are set, in this order:

1. **OpenRouter**: `OPENROUTER_MODEL` (default `openrouter/free`, OpenRouter's router over free models)
2. **Gemini**: `GEMINI_MODEL` (default `gemini-2.5-flash`)
3. **Groq**: each model in `GROQ_MODELS` (default `openai/gpt-oss-120b,llama-3.3-70b-versatile`)

If a provider errors, the next one is tried. If every provider fails and at least one failure was a rate limit, the agent backs off and retries, up to 3 rounds, then returns a clear error to the chat. Free models can be slow or unable to call tools; when that happens the chain moves on to Gemini.

### Manual use

Everything also works without the agent: sidebar views, filter by sender and date, pagination, Reply / Forward buttons (same recipient and threading rules as the agent), Compose, attachment download. The inbox refreshes every 15 s.

## Setup

### Prerequisites

- Node.js 20+ and Python 3.10+
- A Google Cloud OAuth client (Web application) with the Gmail API enabled. Redirect URI: `http://localhost:3000/api/auth/callback/google`
- At least one LLM key: OpenRouter, Gemini or Groq

### 1. Agent backend

```bash
cd agent
python -m venv .venv
source .venv/bin/activate          # Windows: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env               # then fill in keys
uvicorn main:app --reload --port 8000
```

`agent/.env`:

| Variable | Purpose |
| --- | --- |
| `OPENROUTER_API_KEY` | primary LLM (optional if another key is set) |
| `OPENROUTER_MODEL` | default `openrouter/free` |
| `GOOGLE_API_KEY` | Gemini backup |
| `GEMINI_MODEL` | default `gemini-2.5-flash` |
| `GROQ_API_KEY` | Groq last resort |
| `GROQ_MODELS` | comma-separated Groq models |
| `FRONTEND_URL` | CORS origin, e.g. `http://localhost:3000` |

Check it: `curl http://localhost:8000/health` returns the active provider chain.

### 2. Frontend

```bash
cd ui
npm install
cp .env.example .env.local         # then fill in values
npm run dev
```

`ui/.env.local`:

| Variable | Purpose |
| --- | --- |
| `NEXTAUTH_URL` | `http://localhost:3000` |
| `NEXTAUTH_SECRET` | long random string |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | OAuth client |
| `AGENT_BACKEND_URL` | `http://localhost:8000` |

Open http://localhost:3000 and sign in with Google. The chat panel is on the right on wide screens (≥1280px).

## Run with Docker

Compose uses the same env files as local development (`agent/.env`, `ui/.env.local`). It also reads an optional root `.env` (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `PUBLIC_URL` | address users open, e.g. `https://agentic-mail.janakmandavgade.dedyn.io`. Sets `NEXTAUTH_URL` and the agent's CORS origin |
| `UI_BIND` / `UI_PORT` | where the UI is published locally (default `127.0.0.1:3000`) |

The agent is never published; the UI reaches it at `http://agent:8000` on the internal network.

**Local:**

```bash
PUBLIC_URL=http://localhost:3000 docker compose up -d --build    # PowerShell: $env:PUBLIC_URL="http://localhost:3000"; docker compose up -d --build
docker compose ps                                                # both services "healthy"
docker compose logs -f agent ui
```

Open http://localhost:3000. Google sends you back to `PUBLIC_URL`, so locally it must be `http://localhost:3000`.

## Deploy on the file-vault VM (behind its Caddy)

The Oracle VM already runs the [file-vault](../abnormal-file-vault/abnormal-file-hub-main) stack, and its Caddy (`--profile tls`) owns ports 80 and 443. Agentic Mail joins that Caddy as an extra site, so it needs no new firewall ports. Caddy gets the Let's Encrypt certificate itself.

1. **DNS (deSEC).** `agentic-mail.janakmandavgade.dedyn.io` currently points to Vercel. Replace those records with an `A` record, subname `agentic-mail`, set to the VM's reserved public IP. Check that `dig +short agentic-mail.janakmandavgade.dedyn.io` prints the VM IP.
2. **Google OAuth.** In the OAuth client, add the redirect URI `https://agentic-mail.janakmandavgade.dedyn.io/api/auth/callback/google` and the JavaScript origin `https://agentic-mail.janakmandavgade.dedyn.io`.
3. **Code and env on the VM:**
   ```bash
   git clone <repo> ~/agentic-mail && cd ~/agentic-mail
   cp .env.example .env                 # PUBLIC_URL=https://agentic-mail.janakmandavgade.dedyn.io
   cp agent/.env.example agent/.env     # LLM keys
   cp ui/.env.example ui/.env.local     # NEXTAUTH_SECRET, GOOGLE_CLIENT_ID/SECRET (NEXTAUTH_URL and AGENT_BACKEND_URL are set by compose)
   chmod 600 .env agent/.env ui/.env.local
   ```
4. **Start the stack on Caddy's network.** The file-vault stack must already be up, since it creates `filevault_edge`:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.vm.yml up -d --build
   ```
   `docker-compose.vm.yml` attaches the UI to `filevault_edge` under the alias `agentic-mail-ui`. Set `UI_PORT=3200` in `.env` on the VM: 8000 (filevault) and 3100 (memegen) are taken. The port stays bound to 127.0.0.1.
5. **Add the Caddy site and reload:**
   ```bash
   cp deploy/caddy/agentic-mail.caddy ~/filevault/deploy/caddy/sites/agentic-mail.caddy
   cd ~/filevault && docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
   docker compose logs -f caddy          # wait for "certificate obtained successfully"
   ```
6. Open https://agentic-mail.janakmandavgade.dedyn.io.

**Upgrade:** `git pull && docker compose -f docker-compose.yml -f docker-compose.vm.yml up -d --build`. Images build natively on arm64.

**Troubleshooting:**
- **502 from Caddy:** the UI is not on `filevault_edge`, or it is unhealthy. Run `docker network inspect filevault_edge` and `docker compose ps`.
- **`redirect_uri_mismatch` from Google:** step 2 is missing, or `PUBLIC_URL` is wrong.
- **Chat says "Agent run failed":** check `docker compose logs agent`. If an LLM provider failed, the chain falls back to the next one.

## Try it

| Say | Result |
| --- | --- |
| `show unread emails from last week` | mail list shows the search results |
| `open the latest email from GitHub` | the email opens |
| on an email: `reply saying thanks, I'll review it tomorrow` | compose opens: To = sender, `Re:` subject, quoted original |
| `make it more formal` | the open draft is rewritten |
| `send it` | **Approve & Send** appears; click it to send |
| on an email: `forward this to bob@example.com with a short note` | compose opens with `Fwd:` and attachments |
| `draft an email to alice@example.com about Friday's demo` | compose opens with a new message |
| `go back` / `show sent` | view switches |
| `summarize this email` | the agent reads it and answers in chat |

## API

Agent (`agent/main.py`):

- `GET /health`: liveness check and provider chain
- `POST /agent/chat` `{thread_id, message, access_token, ui_context, draft}`: runs one turn and returns `{thread_id, state}`
- `POST /agent/approve` `{thread_id, decision: "sent"|"rejected", draft}`: records the outcome of a send request
- `GET /agent/state/{thread_id}`: current state

UI routes (`ui/app/api`): `/api/copilotkit` (chat runtime), `/api/mails` (list), `/api/mails/[id]/context`, `/api/mails/[id]/attachments/[attachmentId]`, `/api/mails/send`, `/api/agent/approve`.

## Key files

| File | Role |
| --- | --- |
| `agent/main.py` | tools, Gmail helpers, LangGraph graph, provider chain, endpoints |
| `ui/lib/copilotkit-agent.ts` | AG-UI agent that proxies chat turns to the backend |
| `ui/lib/copilotkit-agent-handler.ts` | server-side call to `/agent/chat` with the session token |
| `ui/app/mail/layout.tsx` | mounts `MailWorkspace` around the list and detail pages |
| `ui/components/mail-workspace.tsx` | agent state sync, `ui_actions` replay, compose window, approval, chat panel |
| `ui/components/mail-layout-shell.tsx` | mail list, sidebar, pagination, agent search results |
| `ui/components/email-detail-shell.tsx` | email detail; tells the agent which email is open |
| `ui/lib/compose.ts` | reply and forward draft builders for the manual buttons |
| `ui/server/mail/service.ts` | Gmail REST: list, detail, attachments, send (threading, attachments, UTF-8) |

## Limitations

- Agent threads live in memory (`MemorySaver`). Restarting the backend clears the conversation.
- Google access tokens are not refreshed. When the token expires (about 1 hour), sign in again.
- Read and Unread filter only the current inbox page.
- The chat panel is hidden on screens narrower than 1280px.
