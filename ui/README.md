# Agentic Mail UI

Next.js 16 frontend: Google sign-in (NextAuth, Gmail scopes), the Gmail list and detail views, a compose window, and a CopilotKit chat panel connected to the Python agent in `../agent`. See the [root README](../README.md) for architecture, setup and example prompts.

## Run

```bash
npm install
cp .env.example .env.local   # NEXTAUTH_URL, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, AGENT_BACKEND_URL
npm run dev
```

## Structure

- `app/mail/layout.tsx` mounts `components/mail-workspace.tsx` around `/mail` and `/mail/[id]`. The workspace owns the chat panel, the compose window (with the agent approval banner) and the agent state sync, so they stay mounted while you navigate.
- `components/mail-layout-shell.tsx` is the mail list. Its view comes from `?view=`. It shows agent search results when the agent sets them.
- `components/email-detail-shell.tsx` is the email detail page. It reports the open email to the agent as `ui_context`.
- `lib/copilotkit-agent.ts` holds `PythonAgentProxy`, the AG-UI agent behind `/api/copilotkit`. It forwards each turn to `AGENT_BACKEND_URL/agent/chat` and emits `STATE_SNAPSHOT` plus the reply text.
- `server/mail/service.ts` makes the Gmail REST calls: list, detail, attachments, and send with reply threading, forwarded attachments and UTF-8.

## Deploy

Set the same env vars in your host, add `https://<domain>/api/auth/callback/google` as an OAuth redirect URI, and point `AGENT_BACKEND_URL` at a public backend.
