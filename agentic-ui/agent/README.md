# Mail Co-Agent Backend (deployment snapshot)

Access the live app here: https://agentic-mail.janakmandavgade.dedyn.io/

Demo credentials have been emailed to Adarsh S.

## About

FastAPI + LangGraph backend for the Gmail co-agent. It searches and reads Gmail and builds new, reply and forward drafts. Each turn it returns `ui_actions` that the UI replays: switch view, show search results, open an email, open the compose window. Reply recipients come from the original message (`Reply-To`, then `From`), and replies carry Gmail threading headers. `SendEmail` only requests approval. The email is sent from the UI after the user clicks **Approve & Send**.

LLM chain: OpenRouter (`openrouter/free`), then Gemini (`gemini-2.5-flash`), then Groq. Only providers with a configured key are used.

Full docs (architecture, tools, setup, env vars, endpoints) are in the main repo's `README.md` and `agent/README.md`.
