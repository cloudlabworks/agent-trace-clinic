import * as vscode from 'vscode';
import { inspect, InputError } from './inspect.mjs';
import fixture from '../cases/openai-tool-loop.json';

const label='Agent Trace Clinic';

function rangeAt(doc, offset) {
  const p=doc.positionAt(offset);
  const line=doc.lineAt(p.line);
  const start=Math.max(p.character,line.firstNonWhitespaceCharacterIndex);
  return new vscode.Range(p.line,start,p.line,Math.min(start+64,line.text.length));
}

export function activate(context) {
  const issues=vscode.languages.createDiagnosticCollection('agent-trace-clinic');
  const register=(id,action)=>vscode.commands.registerCommand('agentTraceClinic.'+id,action);
  function analyze() {
    const editor=vscode.window.activeTextEditor;
    if (!editor) {
      void vscode.window.showInformationMessage('Open a trace file or run Agent Trace Clinic: Try Example Trace.');
      return;
    }
    const doc=editor.document;
    issues.delete(doc.uri);
    if (doc.lineCount>100000 || doc.offsetAt(doc.lineAt(doc.lineCount-1).range.end)>2*1024*1024) {
      void vscode.window.showWarningMessage('Choose a trace under 2 MiB and 100,000 lines.');
      return;
    }
    let report;
    try {
      report=inspect(doc.getText());
    } catch (err) {
      const known=err instanceof InputError;
      const d=new vscode.Diagnostic(rangeAt(doc,known?err.offset:0),
        known?err.message:'Could not read the trace. Check its format and nesting depth.',
        vscode.DiagnosticSeverity.Error);
      d.source=label;
      d.code='trace_format';
      issues.set(doc.uri,[d]);
      void vscode.window.showWarningMessage(d.message);
      return;
    }
    const diagnostics=report.findings.map(f=>{
      const prefix=report.runs>1?'Run '+f.run+'. ':'';
      const steps=f.steps.length?' Trace steps '+f.steps.join(', ')+'.':'';
      const severity=f.severity==='high'?vscode.DiagnosticSeverity.Warning:vscode.DiagnosticSeverity.Information;
      const d=new vscode.Diagnostic(rangeAt(doc,f.positions[0]),prefix+f.message+steps,severity);
      d.source=label;
      d.code=f.id;
      d.relatedInformation=f.positions.slice(1).map((p,i)=>new vscode.DiagnosticRelatedInformation(
        new vscode.Location(doc.uri,rangeAt(doc,p)),'Related evidence '+(i+1)));
      return d;
    });
    issues.set(doc.uri,diagnostics);
    const summary=report.steps+' steps across '+report.runs+(report.runs===1?' trace':' traces');
    if (!diagnostics.length) {
      void vscode.window.showInformationMessage(label+' checked '+summary+'. No patterns flagged.');
      return;
    }
    const count=report.total>diagnostics.length?'Showing the first '+diagnostics.length+' of '+report.total:report.total;
    const message=label+' • '+count+(report.total===1?' finding':' findings')+' in '+summary+'.';
    const version=doc.version;
    void vscode.window.showInformationMessage(message,'First finding','Problems').then(choice=>{
      if (doc.isClosed||doc.version!==version) return;
      if (choice==='Problems') return vscode.commands.executeCommand('workbench.actions.view.problems');
      if (choice==='First finding' && vscode.window.activeTextEditor===editor) {
        const range=diagnostics[0].range;
        editor.selection=new vscode.Selection(range.start,range.end);
        editor.revealRange(range,vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      }
    });
  }
  context.subscriptions.push(
    issues,
    register('analyze',analyze),
    register('clear',()=>issues.clear()),
    register('example',async()=>{
      const doc=await vscode.workspace.openTextDocument({language:'json',content:JSON.stringify(fixture,null,2)});
      await vscode.window.showTextDocument(doc);
      analyze();
    }),
    vscode.workspace.onDidChangeTextDocument(e=>{if(e.contentChanges.length) issues.delete(e.document.uri);}),
    vscode.workspace.onDidCloseTextDocument(doc=>issues.delete(doc.uri)),
  );
}
