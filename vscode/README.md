# Agent Trace Clinic for VS Code

An agent just made the same search three times and returned no results. Open the trace, run **Analyze Active Trace** and follow the links in **Problems** to compare the calls.

## Try the example

1. Open the Command Palette with **⇧⌘P** on macOS or **Ctrl+Shift+P** on Windows and Linux.
2. Run **Agent Trace Clinic: Try Example Trace**. A fictional support trace opens in an untitled editor.
3. Open **Problems** and select `tool_loop`. Expand the finding to jump to the two related calls. Notice that the second call reordered its arguments without changing the query.

## Check your own trace

Open a JSON, JSONL or NDJSON file. Click the pulse icon in the editor title bar or run **Agent Trace Clinic: Analyze Active Trace**. Editing or closing the document clears its findings. **Agent Trace Clinic: Clear Findings** clears results across all editors.

| Finding | What to check |
|---|---|
| `tool_loop` | Did repeated calls change anything? |
| `retry_storm` | Did the client stop retrying after repeated errors? |
| `context_growth` | Which turns consumed more input tokens? |
| `unhandled_tool_error` | Did the agent recover after the error? |
| `unproven_completion` | Did the agent verify its claim against the intended target? |
| `forgotten_instruction` | Did a later action conflict with an earlier instruction? |

These checks flag patterns for human review. A clean report cannot establish that a task succeeded.

## Inputs and limits

OpenAI chat messages, Anthropic Messages, plain role/content arrays, OpenTelemetry GenAI spans and [MCP Failure Lab](https://github.com/cloudlabworks/mcp-failure-lab) results are supported. Use one JSON document or one complete message or span per line. For separate runs, put one object with a `messages` field on each line. For encoded messages and spans, a finding can point to the enclosing record. The step numbers in the message start at 1.

Each document can contain up to 2 MiB of UTF-8 text, 100,000 lines, 12,000 steps and 128 runs. The extension displays up to 200 findings, with up to 12 evidence locations per finding. Split larger files at run boundaries.

## Privacy and installation

The extension reads the active document only when you invoke a command. Analysis runs in the VS Code extension host. It makes no network requests, runs no trace commands and collects no telemetry. Diagnostic messages use fixed descriptions and step numbers. Keep sensitive trace files out of source control and issue reports.

Requires VS Code 1.90 or later. For manual installation, download the VSIX from the [editor release](https://github.com/cloudlabworks/agent-trace-clinic/releases/tag/editor-0.1.0) and run **Extensions: Install from VSIX…**. The package includes the analysis engine.

[Trace formats and detector rules](https://github.com/cloudlabworks/agent-trace-clinic#readme) · [Report an issue](https://github.com/cloudlabworks/agent-trace-clinic/issues) · [MIT license](https://github.com/cloudlabworks/agent-trace-clinic/blob/main/LICENSE)
