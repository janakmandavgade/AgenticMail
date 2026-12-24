import {
  CopilotRuntime,
  EmptyAdapter,
  copilotRuntimeNextJSAppRouterEndpoint,
} from "@copilotkit/runtime";

import { PythonAgentProxy } from "@/lib/copilotkit-agent";

const runtime = new CopilotRuntime({
  agents: {
    default: new PythonAgentProxy(),
  },
});

const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
  runtime,
  // Required to satisfy the runtime's telemetry read at module-evaluation
  // time (it dereferences `serviceAdapter.constructor.name` regardless of
  // whether you actually use it). EmptyAdapter is harmless once `agents`
  // is set: handleServiceAdapter short-circuits because
  // `isAgentsListEmpty` is false. The real LLM call comes from
  // PythonAgentProxy.run().
  serviceAdapter: new EmptyAdapter(),
  endpoint: "/api/copilotkit",
});

export const POST = async (request: Request) => handleRequest(request);
