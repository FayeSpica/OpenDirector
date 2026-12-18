# Direct Fish tool calls

Set `OPENDIRECTOR_VOICE=1` for both API and Vite development processes and open `/?setup=voice` on loopback. Use a disposable project.

Fish selects tools from OpenDirector’s Agent registry. A transcription endpoint would yield text, and a handoff would start another reasoning turn. Neither is needed for function calls.

| Priority and reference | Meaning | Implementation request |
| --- | --- | --- |
| 1. [Model-controlled tools, MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | Fish chooses the function and arguments. | Invoke ToolGateway.call without AgentRuntimes.stream. |
| 2. [Tool discovery, MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | Every runtime reads the same catalog. | Derive tools from tools() without a browser enum. |
| 3. [Input schema, MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | JSON Schema describes the function parameters. | Preserve nested fields and required properties. |
| 4. [Function call output, Fish](https://docs.fish.audio/api-reference/endpoint/websocket/realtime) | Fish continues on receipt of a result. | Send the receipt while refreshing the canvas. |
| 5. [Request correlation, JSON-RPC](https://www.jsonrpc.org/specification) | Identifiers match replies to requests. | Preserve call_id regardless of arrival order. |
| 6. [Idempotency, AWS](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_prevent_interaction_failure_idempotent.html) | Replaying a request has the same effect. | Verify a replay creates only one item in the gateway session. |
| 7. [Human in the loop, MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | Users can reject consequential calls. | Voice tools run automatically. Stopping later calls cannot undo accepted operations. |
| 8. [Structured content, MCP](https://modelcontextprotocol.io/specification/2025-06-18/server/tools) | Machine-readable results support selective disclosure. | Exclude private text, paths, assets and raw errors. |
| 9. [Interruption, Fish](https://docs.fish.audio/api-reference/endpoint/websocket/realtime) | Earlier output may arrive after new speech. | Suppress stale output while respecting accepted writes. |

RPC contributes correlation and idempotency. Neither establishes editing rights, so check leases, locks and versions. Realtime dialogue contributes interruption and function results. Stopping a reply cannot undo a committed command or cancel an accepted job.

## Requirement and limits

Let Fish invoke the project-bound gateway directly. Send audio only after explicit activation and return text only. Run tools directly with existing business permissions, preview preconditions and version checks. Test replay, interruption and canvas readback with synthetic calls. Measure end of speech to first function event, execution and rendering separately. Verify live catalog capacity and nested schemas independently.

Offline examples are local fixtures. Project reads expose structural fields for up to 100 items. Tools without a safe output projection report status only. Restart the session after five minutes without tool calls. Deduplication across sessions is not guaranteed.

## Voice assistant settings

In the local development build open Settings → Model connections → Voice assistant. Show or hide the canvas control, choose Fish or Mock, and set the language or mock command. Preferences stay in this browser. Changing them ends the current session. The frontend server obtains Fish credentials from its launch environment. Settings display presence only. Mock commands make real project changes without contacting Fish.

## Self-hosted A100

Select Fish Realtime1-Mini · A100 under Settings → Model connections → Voice assistant. The demo at http://127.0.0.1:18001 defaults to it unless a service choice was saved. Check connection only reads the model list. Once started by the user, the client splits speech at pauses and sends 16 kHz mono WAV through port 18080 to fishaudio/realtime1-mini-thinker via Chat Completions. Only text and tool calls are returned. No automatic cloud fallback. Interruptions discard late replies but accepted inference may continue.

Set `OPENDIRECTOR_THINKER_SSH_HOST` to an SSH alias and `OPENDIRECTOR_THINKER_CONTAINER` to the container name before running `scripts/fish_thinker_relay.py`. The model listens on port 18080 inside the container. Other local processes can reach the relay. The model receives compact parameter hints. The gateway validates the full schema.
