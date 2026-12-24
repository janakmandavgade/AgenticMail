export type AgentChatMessage = {
  role: "user" | "assistant" | "tool" | "system";
  content: string;
};

export type AgentDraft = {
  to: string;
  subject: string;
  body: string;
};

export type AgentState = {
  messages: AgentChatMessage[];
  active_draft: AgentDraft;
  search_results: Array<{
    id: string;
    threadId: string;
    snippet: string;
  }>;
  requires_review: boolean;
};

export type AgentResponse = {
  thread_id: string;
  state: AgentState;
  interrupted: boolean;
  next: string[];
};
