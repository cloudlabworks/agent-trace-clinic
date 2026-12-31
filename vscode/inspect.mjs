import { parseTree, findNodeAtLocation } from 'jsonc-parser';
import { normalise } from '../normalise.js';
import { runDetectors } from '../detectors.js';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_TRACES = 128;
const MAX_ROWS = 12000;
const MAX_FINDINGS = 200;
const explain = {
  tool_loop: 'The same tool and arguments repeat. Check what changed between calls.',
  retry_storm: 'The tool keeps returning errors. Check retry limits and the recovery path.',
  context_growth: 'Input tokens grow across model calls. Inspect the accumulated context.',
  unhandled_tool_error: 'A tool returned an error without a clear recovery. Check the final state.',
  unproven_completion: 'The agent reports completion without a matching check. Verify the target.',
  forgotten_instruction: 'A later response may conflict with an earlier instruction. Review both steps.',
};

export class InputError extends Error {
  constructor(message, offset = 0) {
    super(message);
    this.offset = offset;
  }
}

function read(text) {
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) throw new InputError('Choose a trace under 2 MiB.');
  if (!text.trim()) throw new InputError('Open the JSON or JSONL for one trace, or try the example.');
  try {
    const data = JSON.parse(text);
    return [{data, tree:parseTree(text), start:0}];
  } catch {
    const rows = [];
    let start = 0;
    for (const line of text.split('\n')) {
      if (rows.length >= MAX_ROWS) throw new InputError('Select a smaller trace with fewer rows.');
      if (line.trim()) {
        try {
          rows.push({data:JSON.parse(line),tree:parseTree(line),start});
        } catch {
          const errors = [];
          parseTree(text, errors, {disallowComments:true, allowTrailingComma:false});
          const at = rows.length ? start : (errors[0]?.offset ?? start);
          throw new InputError('Invalid JSON. Check the document or use one complete JSON value per line.', at);
        }
      }
      start += line.length + 1;
    }
    return rows;
  }
}

function pick(src, key) {
  return {data:src.data[key],tree:src.tree && findNodeAtLocation(src.tree,[key]),start:src.start};
}
const position = src => src.start + (src.tree?.offset ?? 0);
function unpack(rows) {
  const batch = [];
  const add = (data,items,base) => {
    if (batch.length >= MAX_TRACES) throw new InputError('Choose up to 128 traces at a time.');
    batch.push({data,items,base});
  };
  function single(src) {
    const d = src.data;
    if (Array.isArray(d?.results)) {
      if (!d.results.length) throw new InputError('No MCP runs were found.', position(src));
      d.results.forEach((result,i) => {
        const row=pick(pick(src,'results'),i);
        if (!result?.trace) throw new InputError('An MCP result has no trace.',position(row));
        single(pick(row,'trace'));
      });
    } else if (typeof d?.messages === 'string') {
      const field=pick(src,'messages');
      let data;
      try { data=JSON.parse(d.messages); } catch { throw new InputError('The messages field contains invalid JSON.',position(field)); }
      if (!Array.isArray(data)) throw new InputError('The messages field must contain an array.',position(field));
      add({messages:data,system:d.system},[],position(field));
    } else {
      const list=Array.isArray(d?.messages)?pick(src,'messages'):src;
      const items=Array.isArray(list.data) ? list.data.map((_,i)=>pick(list,i)) : [list];
      add(d,items,position(src));
    }
  }
  const isRun = v => Array.isArray(v?.messages) || typeof v?.messages==='string' || Array.isArray(v?.results);
  if (rows.length>1 && !rows.every(x=>isRun(x.data))) add(rows.map(r=>r.data),rows,0);
  else for (const row of rows) single(row);
  return batch;
}

// The core may expand one source message into several normalized steps.
// Resolve their source offsets without matching on repeated message text.
function locations(items, result, base) {
  if (result.format==='otel-genai'||!items.length) return [];
  const offsets=[];
  for (const item of items) {
    const m=item.data;
    const at=position(item);
    if (result.format==='anthropic' && Array.isArray(m.content)) {
      const blocks=pick(item,'content');
      let pending;
      for (const [i,b] of m.content.entries()) {
        const current=position(pick(blocks,i));
        if (b.type==='text' && b.text?.trim()) pending ??= current;
        if (b.type==='tool_use'||b.type==='tool_result') {
          if (pending!==undefined) offsets.push(pending);
          pending=undefined;
          offsets.push(current);
        }
      }
      if (pending!==undefined) offsets.push(pending);
    } else if (m.role==='assistant' && m.tool_calls?.length && Array.isArray(m.tool_calls)) {
      if ((typeof m.content==='string' && m.content.trim()) ||
          (Array.isArray(m.content) && m.content.some(b=>b?.text?.trim()))) offsets.push(at);
      const calls=pick(item,'tool_calls');
      m.tool_calls.forEach((_,i)=>offsets.push(position(pick(calls,i))));
    } else offsets.push(at);
  }
  return offsets.length===result.steps.length ? offsets : result.steps.map(()=>base);
}

export function inspect(text) {
  const runs=unpack(read(text));
  const findings=[];
  let total=0;
  let steps=0;
  for (const [index,run] of runs.entries()) {
    try {
      const result=normalise(run.data);
      steps+=result.steps.length;
      if (steps>MAX_ROWS) throw new InputError('Choose a trace with fewer than 12,000 steps.',run.base);
      const offsets=locations(run.items,result,run.base);
      for (const f of runDetectors(result.steps,{instructions:result.instructions})) {
        if (f.id==='token_totals') continue;
        total++;
        if (findings.length>=MAX_FINDINGS) continue;
        const source=[...new Set(f.steps.map(i=>offsets[i] ?? run.base))];
        findings.push({
          id:f.id, severity:f.severity, run:index+1,
          message:explain[f.id] ?? 'Review this trace finding.',
          positions:source.length ? source.slice(0,12) : [run.base],
          steps:f.steps.slice(0,12).map(i=>i+1),
        });
      }
    } catch (err) {
      if (err instanceof InputError) throw err;
      throw new InputError('Unrecognized trace. Use a supported message array, GenAI spans or a Failure Lab export.',run.base);
    }
  }
  return {findings,total,steps,runs:runs.length};
}
