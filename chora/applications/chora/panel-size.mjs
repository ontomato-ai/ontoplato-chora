import {transformSync} from 'esbuild';
import {minify_sync} from 'terser';
import {parse} from 'acorn';

// OntoPlato packages/contracts/src/product-panels.ts, panelContentByteLimit.
const panelByteLimit=256*1024;
export function fitPanel(source){
  // The host resolves panel imports separately from domain component imports.
  const ast=parse(source,{ecmaVersion:'latest',sourceType:'module'});
  for(const node of ast.body){
    if(node.source&&!['vue','@ontomato/sdk/panel'].includes(node.source.value))
      throw Error('面板不能加载此模块：'+node.source.value);
  }
  if(Buffer.byteLength(source)<=panelByteLimit)return source;
  // Remove indentation between tokens only. Keep line breaks and never edit strings or templates.
  const gaps=[];
  let end=0;
  parse(source,{ecmaVersion:'latest',sourceType:'module',onToken(token){
    const gap=source.slice(end,token.start);
    gaps.push(gap.replace(/\n[ \t]*\/\/[^\r\n]*(?=\r?\n)/g,'').replace(/\n +$/,'\n'),source.slice(token.start,token.end));
    end=token.end;
  }});
  const compact=gaps.join('');
  if(Buffer.byteLength(compact)<=panelByteLimit)return compact;
  // Only collapse token gaps after explicit delimiters. Keep comments and literal tokens intact.
  for(let i=2;i<gaps.length;i+=2){
    if(!/^['"]/.test(gaps[i-3])&&[';',',','{','('].includes(gaps[i-1])&&/^\s+$/.test(gaps[i]))gaps[i]='';
  }
  let tight=gaps.join('');
  // The panel embeds conversation-card.mjs wholesale. Drop only unreferenced
  // module helpers, never component methods or declarations used by the panel.
  if(Buffer.byteLength(tight)>panelByteLimit){
    const {body}=parse(tight,{ecmaVersion:'latest',sourceType:'module'});
    for(const node of body.reverse()){
      if(node.type!=='FunctionDeclaration'||!['pointMentions','pointReference'].includes(node.id?.name))continue;
      if(tight.indexOf(node.id.name)===tight.lastIndexOf(node.id.name))
        tight=tight.slice(0,node.start)+tight.slice(node.end);
    }
  }
  // Keep the public function names used by the panel. Shorten only local bindings.
  if(Buffer.byteLength(tight)>panelByteLimit){
    const {body}=parse(tight,{ecmaVersion:'latest',sourceType:'module'});
    for(const node of body.reverse()){
      if(node.type!=='FunctionDeclaration'||!['interruptionText','targetReply','removeRounds','blockDigest','roundFolder','hasSessionFile','dropLayout','businessText','zoneQuestion','bindEditLink','layoutMarker','readFirst','validSummary','validScheme','selectFirstScheme','rememberFirstScheme','packBlock','commandHistory','readCommands','appendCommand','commandPath','selectedLayers','absentFromDirectory','unlinkOwnFile','replayRound','sessionPage','metricTitle','gridFormula','mapLink','editLink','designHistoryRuns','writeFirst','attachFirstDraft','proofMean','overlapFacts','layoutHistorySafe','pairReceipt','workspaceHref','questionTab','businessContinuation','placementIntent','saveDraftAnalysis','historyRun','workspaceReturn','draftAnalysisRuns','checkedFirst','acceptedDesign','sessionGroups','listSessionFiles','draftIndex','messageMapCandidate','roundIndex','roundPages','readRoundPage','sessionFileEntry','roundParallel','unpackBlock','roundEntries','roundPack','appendRound','saveRound','editingReply','continuationLink','roundReader','cardReference','storedMapLinks','mentionedPoints','snapshotMapLink','reserveQuestion','conversationThumbnails','describeQuestion','bindStoredMapLinks','targetQuestion','zoneAnswer','suppressSnapshotLink','gridAnswerCheck','operationIndex','layerStatistics','pointMarkdown','conversationCards','sessionDirectory','historyPrompt','displayPlacement','pointNarrative','restoreRounds','roundWriter','questionFrames','mapContext','pointReport','proofFacts','columnFacts','pointFacts','pairFacts','pointRange','historicalPairs','storedPair','pairRows','pendingLayouts','readEditLink','pointUnits','storedPairRow','pointMeanDifference','reconcileSessions','localLayout','layoutLabels','quickGridAnswer','changeFacts','displayStatistic','analysisHistoryView','mapResults','clarificationRows','choiceDetail','gridScope','observationMean','numericComparison','canvasDesignRequest','designQuestion','editorQuestion','requestsNewMap','editRequest','frameMessage','hiddenVerificationTurn','canvasDesignLabel','acceptedDesign','chatSize','cleanEditor','initialView','isolatedOrigin','standaloneMap','zoneRows','editLinkPath','analysisPath','questionIssue','pointVerdict','validChoices','guardMapDirectory','roundAction','showDialog','closeDialog','editDialog'].includes(node.id?.name))continue;
      const {code}=transformSync(tight.slice(node.start,node.end),{
        minifyIdentifiers:true,minifyWhitespace:true,minifySyntax:true,charset:'utf8',target:'esnext'
      });
      tight=tight.slice(0,node.start)+code+tight.slice(node.end);
    }
  }
  // Preserve setup's public bindings and only compact large nested functions.
  if(Buffer.byteLength(tight)>panelByteLimit){
    const {body}=parse(tight,{ecmaVersion:'latest',sourceType:'module'});
    const mount=body.find(n=>n.expression?.argument?.callee?.name==='mountPanel');
    const setup=mount?.expression.argument.arguments[0].properties.find(p=>p.key?.name==='setup');
    for(const node of setup?.value.body.body.reverse()??[]){
      // Callback parameters are private. Keep the setup bindings returned to the template.
      const watcher=node.type==='ExpressionStatement'&&['watch','onMounted','onBeforeUnmount'].includes(node.expression.callee?.name);
      const computed=node.type==='VariableDeclaration'&&node.declarations.length===1&&(node.declarations[0].init?.callee?.name==='computed'||node.declarations[0].init?.type==='ArrowFunctionExpression');
      if((node.type!=='FunctionDeclaration'&&!watcher&&!computed)||node.end-node.start<40)continue;
      const {code}=transformSync(tight.slice(node.start,node.end),{
        minifyIdentifiers:true,minifyWhitespace:true,minifySyntax:true,charset:'utf8',target:'esnext'
      });
      tight=tight.slice(0,node.start)+code+tight.slice(node.end);
    }
  }
  if(Buffer.byteLength(tight)>panelByteLimit){
    const mount=parse(tight,{ecmaVersion:'latest',sourceType:'module'}).body
      .find(n=>n.expression?.argument?.callee?.name==='mountPanel');
    if(mount){
      // Preserve named setup functions and the state bindings used for isolated history replay.
      const reserved=['session','confirmedExplore','exploreRuns','temporaryFrames','recentRunBindings',
        'runMapsAccess','checkedRuns','unscopedMaps','temporaryRuns','checkedTurns','designRuns','historyGate',
        'analysisHistory','historyIssue','previewMember'];
      const result=minify_sync(tight.slice(mount.start),{module:true,compress:false,keep_fnames:true,mangle:{reserved}});
      tight=tight.slice(0,mount.start)+result.code;
    }
  }
  if(Buffer.byteLength(tight)>panelByteLimit)throw Error('Chora 面板模块超过平台 256 KiB 限制。'+Buffer.byteLength(tight));
  return tight;
}
