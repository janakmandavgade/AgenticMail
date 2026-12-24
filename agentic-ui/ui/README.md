# Agentic Mail UI (deployment snapshot)

Access it here: https://agentic-mail.janakmandavgade.dedyn.io/

Demo credentials have been emailed to Adarsh S.

## About

Next.js frontend for the AI-assisted Gmail client: Google login (NextAuth, Gmail scopes), list and detail views, a compose window, and a CopilotKit chat panel. A shared `/mail` layout keeps the chat, the compose window and the agent bridge mounted across pages. Every agent action happens in the UI: searches fill the mail list, "open" navigates, reply and forward open the compose window with the right recipient, and "send" shows an **Approve & Send** banner in the compose window.

Full docs (architecture, setup, env vars, example prompts) are in the main repo's `README.md` and `ui/README.md`.
