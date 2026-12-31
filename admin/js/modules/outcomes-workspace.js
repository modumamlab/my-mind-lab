console.info('[MML] OUTCOMES-MODULE-V26 loaded');

function getTerminationRecord(reservationId){
  return load(terminationKey(reservationId),{
    reason:'',
    caseOverview:'',
    counselingProcess:'',
    majorInterventions:'',
    goalAchievement:'',
    symptomFunctionChange:'',
    changeEvidence:'',
    initialCurrentComparison:'',
    remaining:'',
    relapseRisk:'',
    protectiveFactors:'',
    terminationSuitability:'',
    recommendation:'',
    followUp:'',
    restartCriteria:'',
    clientFeedback:'',
    finalOpinion:'',
    recoveryCompass:{
      todayUnderstanding:'',
      strength:'',
      recoveryResource:'',
      smallAction:'',
      returnSignal:''
    },
    reviewed:false,
    reviewedAt:'',
    completedAt:'',
    aiGeneratedAt:'',
    aiModel:'',
    promptVersion:''
  });
}

function saveTerminationRecord(reservationId){
  const r=state.reservations.find(x=>String(x.id)===String(reservationId));
  if(!r)return;

  const current=getTerminationRecord(reservationId);
  const value=id=>String(document.getElementById(id)?.value||'').trim();

  const record={
    ...current,
    reason:value(`term-reason-${reservationId}`),
    caseOverview:value(`term-overview-${reservationId}`),
    counselingProcess:value(`term-process-${reservationId}`),
    majorInterventions:value(`term-interventions-${reservationId}`),
    goalAchievement:value(`term-goal-${reservationId}`),
    symptomFunctionChange:value(`term-function-${reservationId}`),
    changeEvidence:value(`term-evidence-${reservationId}`),
    initialCurrentComparison:value(`term-comparison-${reservationId}`),
    remaining:value(`term-remaining-${reservationId}`),
    relapseRisk:value(`term-relapse-${reservationId}`),
    protectiveFactors:value(`term-protective-${reservationId}`),
    terminationSuitability:value(`term-suitability-${reservationId}`),
    recommendation:value(`term-recommendation-${reservationId}`),
    followUp:value(`term-followup-${reservationId}`),
    restartCriteria:value(`term-restart-${reservationId}`),
    clientFeedback:value(`term-feedback-${reservationId}`),
    finalOpinion:value(`term-opinion-${reservationId}`),
    recoveryCompass:{
      todayUnderstanding:value(`term-compass-understanding-${reservationId}`),
      strength:value(`term-compass-strength-${reservationId}`),
      recoveryResource:value(`term-compass-resource-${reservationId}`),
      smallAction:value(`term-compass-action-${reservationId}`),
      returnSignal:value(`term-compass-signal-${reservationId}`)
    },
    reviewed:true,
    reviewedAt:new Date().toISOString(),
    completedAt:new Date().toLocaleString('ko-KR')
  };

  save(terminationKey(reservationId),record);

  if(normalizeStatus(r.status)!=='종결'){
    updateReservation(reservationId,{
      status:'종결',
      closedAt:new Date().toLocaleString('ko-KR')
    });
  }

  alert('사례종결평가 검토본이 저장되었습니다.');
  render();
}

async function generateTerminationSummary(reservationId){
  const r=state.reservations.find(x=>String(x.id)===String(reservationId));
  if(!r)return;

  const caseId=caseIdFromReservation(r);
  const allSessions=load('modumam_case_sessions_'+caseId,[]);
  const reviewedSessions=allSessions.filter(x=>x.reviewStatus==='상담자 검토 완료');
  const formulation=load('modumam_case_formulation_'+caseId,{});
  const counselingPlan=typeof counselingPlanForCase==='function'?counselingPlanForCase(caseId):{};
  const clinicalCaseReport=typeof clinicalCaseReportForCase==='function'?clinicalCaseReportForCase(caseId):{};
  const reports=state.reports.filter(x=>
    String(x.reservationId||'')===String(r.id)||
    String(x.clientName||'').trim()===String(r.name||'').trim()
  );
  const intake=findIntake(r);

  if(!reviewedSessions.length&&!reports.length&&!intake){
    alert('사례종결평가에 사용할 검토 완료 회기기록·보고서·초기자료가 없습니다.');
    return;
  }

  state.terminationDraftLoading[reservationId]=true;
  render();

  try{
    const response=await fetch('/.netlify/functions/termination-summary',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        clientName:r.name,
        program:programBaseName(r.program),
        counselingMethod:r.type,
        currentStatus:normalizeStatus(r.status),
        tests:requestedTests(r),
        intakeSummary:intake?.summary||intake?.concern||'',
        intakeRaw:intake||{},
        formulation,
        counselingPlan,
        clinicalCaseReport,
        reportSummary:reports.map(x=>({
          title:x.title,
          summary:x.summary,
          coreSummary:x.coreSummary,
          mindProfile:x.mindProfile,
          emotionState:x.emotionState,
          thinkingRelationship:x.thinkingRelationship,
          stressDaily:x.stressDaily,
          strength:x.strength,
          caution:x.caution,
          plan:x.plan
        })),
        sessions:reviewedSessions.map(x=>({
          date:x.date,
          sessionNumber:x.sessionNumber,
          reason:x.reason,
          goal:x.goal,
          content:x.content,
          result:x.result||x.change,
          task:x.task,
          next:x.next,
          reviewStatus:x.reviewStatus
        })),
        existing:getTerminationRecord(reservationId)
      })
    });

    const data=await response.json().catch(()=>({}));
    if(!response.ok||!data.termination){
      throw new Error(data.error||'AI 사례종결평가 생성에 실패했습니다.');
    }

    save(terminationKey(reservationId),{
      ...getTerminationRecord(reservationId),
      ...data.termination,
      aiGeneratedAt:new Date().toISOString(),
      aiModel:data.model||'',
      promptVersion:data.promptVersion||'',
      reviewed:false
    });

    alert('AI 사례종결평가 초안이 생성되었습니다. 상담자가 사실관계와 임상 판단을 검토해 주세요.');
  }catch(error){
    console.error('[MML TERMINATION V21]',error);
    alert(error.message||'AI 사례종결평가 생성 중 오류가 발생했습니다.');
  }finally{
    state.terminationDraftLoading[reservationId]=false;
    render();
  }
}

function printTerminationRecord(reservationId){
  const r=state.reservations.find(x=>String(x.id)===String(reservationId));
  if(!r)return;

  const t=getTerminationRecord(reservationId);
  if(!t.aiGeneratedAt&&!t.reviewed){
    alert('저장된 사례종결평가가 없습니다.');
    return;
  }

  const safe=value=>String(value??'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  const nl=value=>safe(value).replace(/\n/g,'<br>');
  const row=(title,value)=>value?`<section><h2>${safe(title)}</h2><div>${nl(value)}</div></section>`:'';
  const compass=t.recoveryCompass||{};

  const w=openPrintWindow('','_blank','width=960,height=900');
  if(!w){
    alert('팝업이 차단되어 있습니다. 브라우저에서 팝업을 허용해 주세요.');
    return;
  }

  w.document.write(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<title>${safe(r.name)} 사례종결평가</title>
<style>
@page{size:A4;margin:16mm}
*{box-sizing:border-box}
body{margin:0;font-family:"Pretendard","Apple SD Gothic Neo",Arial,sans-serif;color:#0f172a}
.page{max-width:794px;margin:0 auto}
header{border-bottom:3px solid #047857;padding-bottom:18px;margin-bottom:20px}
.brand{font-size:11px;font-weight:900;letter-spacing:.08em;color:#047857}
h1{font-size:28px;margin:7px 0 4px}
.meta{font-size:12px;color:#64748b;line-height:1.7}
section{break-inside:avoid;border:1px solid #e2e8f0;border-radius:12px;padding:16px 18px;margin-bottom:12px}
section h2{font-size:14px;margin:0 0 9px;color:#047857}
section div{font-size:13px;line-height:1.8}
.compass{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.compass article{break-inside:avoid;border:1px solid #a7f3d0;background:#ecfdf5;border-radius:12px;padding:14px}
.compass b{display:block;font-size:12px;color:#047857;margin-bottom:6px}
.compass p{font-size:12px;line-height:1.7;margin:0}
.notice{margin-top:18px;border-top:1px solid #cbd5e1;padding-top:12px;font-size:10px;color:#64748b}
.no-print{position:fixed;right:18px;top:18px}
.no-print button{border:0;border-radius:10px;background:#047857;color:white;padding:10px 16px;font-weight:800}
@media print{.no-print{display:none}.page{max-width:none}}
</style>
</head>
<body>
<div class="no-print"><button onclick="window.print()">PDF 저장 / 인쇄</button></div>
<div class="page">
<header>
<div class="brand">MODUMAM-LAB · CASE TERMINATION EVALUATION</div>
<h1>상담 사례종결평가 및 종결보고서</h1>
<div class="meta">
내담자: ${safe(r.name||'내담자')} · 사례번호: ${safe(caseIdFromReservation(r))}<br>
프로그램: ${safe(programBaseName(r.program))} · 상담방식: ${safe(r.type||'')}<br>
작성일시: ${safe(t.completedAt||new Date(t.aiGeneratedAt||Date.now()).toLocaleString('ko-KR'))} · 검토상태: ${t.reviewed?'상담자 검토 완료':'AI 초안'}
</div>
</header>
${row('1. 종결 사유',t.reason)}
${row('2. 사례개요',t.caseOverview)}
${row('3. 상담 진행과정',t.counselingProcess)}
${row('4. 주요 개입',t.majorInterventions)}
${row('5. 상담목표 달성 평가',t.goalAchievement)}
${row('6. 증상 및 기능 변화',t.symptomFunctionChange)}
${row('7. 변화의 근거',t.changeEvidence)}
${row('8. 초기 상태와 현재 상태 비교',t.initialCurrentComparison)}
${row('9. 남아 있는 어려움',t.remaining)}
${row('10. 재발 위험 및 주의 신호',t.relapseRisk)}
${row('11. 보호요인과 회복자원',t.protectiveFactors)}
${row('12. 종결 적절성 평가',t.terminationSuitability)}
${row('13. 향후 권고',t.recommendation)}
${row('14. 사후관리 계획',t.followUp)}
${row('15. 상담 재개 기준',t.restartCriteria)}
${row('16. 내담자 종결 피드백',t.clientFeedback)}
${row('17. 종결 소견',t.finalOpinion)}
<section>
<h2>회복 나침반</h2>
<div class="compass">
<article><b>상담을 통해 이해한 핵심</b><p>${nl(compass.todayUnderstanding||'')}</p></article>
<article><b>확인된 강점</b><p>${nl(compass.strength||'')}</p></article>
<article><b>회복자원</b><p>${nl(compass.recoveryResource||'')}</p></article>
<article><b>이어갈 작은 행동</b><p>${nl(compass.smallAction||'')}</p></article>
<article><b>다시 도움을 요청할 신호</b><p>${nl(compass.returnSignal||'')}</p></article>
</div>
</section>
<div class="notice">본 문서는 제공된 자료를 바탕으로 작성된 상담자 내부 임상 문서입니다. AI 초안은 상담자의 검토와 수정 후 사용해야 하며, 위험도와 종결 적절성은 상담자의 직접 평가를 우선합니다.</div>
</div>
</body>
</html>`);
  w.document.close();
  w.focus();
}


function counselingJournalClientInfo(reservation){
  const r=reservation||{};
  const a=r.applicationForm||{};
  return [
    `성명: ${r.name||''}`,
    `생년월일: ${a.birth||''}`,
    `연락처: ${r.phone||''}`,
    `이메일: ${a.email||''}`,
    `소속/직업군: ${a.clientType||''}`,
    `상담 프로그램: ${programBaseName(r.program||'')}`,
    `상담 방식: ${r.type||r.method||r.counselingMethod||''}`,
    `이전 상담/치료/검사 경험: ${a.counselingHistory||''}`,
    `복용 중인 약: ${a.medication||''}`,
    `진단/치료 중인 질환: ${a.diagnosis||''}`
  ].filter(x=>!/:\s*$/.test(x)).join('\n');
}
function counselingJournalAssessmentAnalyses(reservation){
  const r=reservation||{};
  const norm=v=>String(v||'').trim().replace(/\s+/g,' ');
  const digits=v=>String(v||'').replace(/\D/g,'');
  const name=norm(r.name||r.clientName||r.applicationForm?.name||'');
  const phone=digits(r.phone||r.applicationForm?.phone||'');
  const email=norm(r.email||r.userEmail||r.applicationForm?.email||'').toLowerCase();
  const ids=[r.clientId,r.memberId,r.userId,r.applicationForm?.clientId,r.applicationForm?.memberId,r.applicationForm?.userId].map(norm).filter(Boolean);
  const sameClient=row=>{
    if(!row)return false;
    const rr=row.reservation||{};
    const rowName=norm(row.clientName||row.name||rr.name||row.applicationForm?.name||'');
    const rowPhone=digits(row.phone||rr.phone||row.applicationForm?.phone||'');
    const rowEmail=norm(row.email||row.userEmail||rr.email||row.applicationForm?.email||'').toLowerCase();
    const rowIds=[row.clientId,row.memberId,row.userId,rr.clientId,rr.memberId,rr.userId].map(norm).filter(Boolean);
    return Boolean(
      (name&&rowName&&name===rowName) ||
      (phone&&rowPhone&&phone===rowPhone) ||
      (email&&rowEmail&&email===rowEmail) ||
      (ids.length&&rowIds.some(id=>ids.includes(id)))
    );
  };

  const linkedReservationIds=new Set([String(r.id||'')].filter(Boolean));
  (state.reservations||[]).forEach(row=>{if(sameClient(row)&&row.id!=null)linkedReservationIds.add(String(row.id));});

  const results=[];
  const pushResult=(row,source,record)=>{
    if(!row)return;
    const reservationId=row.reservationId||record?.reservationId||'';
    if(reservationId)linkedReservationIds.add(String(reservationId));
    results.push({...row,
      reservationId,
      clientName:row.clientName||record?.clientName||name,
      phone:row.phone||record?.phone||phone,
      _journalSource:source
    });
  };

  // 1. 심리평가센터 임상 저장소: 검사분석과 발행/저장 보고서를 모두 읽습니다.
  try{
    const store=window.MMLClinicalAssessmentStore;
    if(store){
      let records=[];
      if(typeof store.recordsForClient==='function'&&(name||phone))records.push(...(store.recordsForClient(name,phone)||[]));
      if(typeof store.getRecord==='function')linkedReservationIds.forEach(id=>{const rec=store.getRecord(id);if(rec)records.push(rec);});
      if(typeof store.read==='function')records.push(...(store.read()||[]).filter(rec=>linkedReservationIds.has(String(rec.reservationId||''))||sameClient(rec)));
      const seenRec=new Set();
      records.filter(rec=>{const k=String(rec?.reservationId||''); if(!k||seenRec.has(k))return false; seenRec.add(k); return true;}).forEach(rec=>{
        (rec.tests||[]).forEach(test=>pushResult(test,'clinical-assessment-test',rec));
        (rec.issuedReports||[]).forEach(report=>pushResult(report,'clinical-assessment-report',rec));
        if(rec.integratedReport)pushResult(rec.integratedReport,'clinical-integrated-report',rec);
        if(rec.masterReport)pushResult({...rec.masterReport,testType:rec.masterReport.testType||'종합 심리평가'},'clinical-master-report',rec);
      });
    }
  }catch(e){console.warn('[MML] 상담일지 임상 검사 저장소 조회 실패',e);}

  // 2. 현재 런타임/localStorage 검사분석
  let localAnalyses=[];
  try{localAnalyses=JSON.parse(localStorage.getItem('modumam_assessment_analyses')||'[]')||[];}catch(_){localAnalyses=[];}
  [...(state.assessmentAnalyses||[]),...(Array.isArray(localAnalyses)?localAnalyses:[])].forEach(a=>{
    if(linkedReservationIds.has(String(a.reservationId||''))||sameClient(a))pushResult(a,'assessment-analysis');
  });

  // 3. 심리평가센터에서 저장한 개별/종합 보고서도 직접 조회합니다.
  let localReports=[];
  try{localReports=JSON.parse(localStorage.getItem('modumam_reports')||'[]')||[];}catch(_){localReports=[];}
  [...(state.reports||[]),...(Array.isArray(localReports)?localReports:[])].forEach(report=>{
    if(linkedReservationIds.has(String(report.reservationId||''))||sameClient(report))pushResult(report,'assessment-report');
  });

  // 4. 검사결과 업로드 메타데이터. 분석/보고서가 아직 없어도 파일 등록 사실과 요약을 표시합니다.
  let localUploads=[];
  try{localUploads=JSON.parse(localStorage.getItem('modumam_test_result_uploads')||'[]')||[];}catch(_){localUploads=[];}
  [...(state.resultUploads||[]),...(Array.isArray(localUploads)?localUploads:[])].forEach(u=>{
    if(linkedReservationIds.has(String(u.reservationId||''))||sameClient(u))pushResult({
      ...u,
      testType:u.testType||u.testName||'심리검사',
      sourceSummary:u.summary||u.sourceSummary||'심리평가센터에 검사결과 파일이 등록되어 있습니다.',
      status:u.status||'검사결과 파일 등록'
    },'result-upload');
  });

  // 소스별 중복 제거: 같은 분석/보고서 id 또는 같은 예약+검사+핵심내용은 하나만 유지
  const seen=new Set();
  return results.filter(a=>{
    const key=String(a.id||`${a._journalSource}|${a.reservationId||''}|${a.testType||a.testName||a.title||''}|${a.fileName||''}|${a.coreFindings||a.summary||a.sourceSummary||''}`);
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}
function counselingJournalAssessmentText(value){
  if(value==null)return '';
  if(Array.isArray(value))return value.map(counselingJournalAssessmentText).filter(Boolean).join('\n');
  if(typeof value==='object'){
    const preferred=['text','value','summary','overview','interpretation','finding','findings','content','description','message','result','analysis'];
    for(const key of preferred){
      const text=counselingJournalAssessmentText(value[key]);
      if(text)return text;
    }
    return Object.entries(value)
      .filter(([key])=>!['id','reservationId','clientId','memberId','userId','createdAt','updatedAt','version'].includes(key))
      .map(([,val])=>counselingJournalAssessmentText(val)).filter(Boolean).join('\n');
  }
  const text=String(value||'')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/p>|<\/div>|<\/li>|<\/h[1-6]>/gi,'\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;/gi,' ')
    .replace(/&amp;/gi,'&')
    .replace(/&lt;/gi,'<')
    .replace(/&gt;/gi,'>')
    .replace(/\r/g,'')
    .replace(/[ \t]+\n/g,'\n')
    .replace(/\n{3,}/g,'\n\n')
    .replace(/[ \t]{2,}/g,' ')
    .trim();
  return text;
}
function counselingJournalFirstAssessmentText(...values){
  for(const value of values){
    const text=counselingJournalAssessmentText(value);
    if(text)return text;
  }
  return '';
}
function counselingJournalAssessmentRawFactsText(a){
  const row=a||{};
  const raw=row.rawFacts||row.extractedFacts||row.content?.assessmentResult?.rawFacts||row.analysisSnapshot?.rawFacts||{};
  const labels={
    validityFacts:'타당도/응답 품질',scoreFacts:'주요 점수',profileFacts:'프로파일',visibleTextFacts:'결과지 확인내용',missingOrUnclear:'확인 필요 항목',sourceLines:'결과지 근거'
  };
  const parts=[];
  Object.entries(labels).forEach(([key,label])=>{
    const text=counselingJournalAssessmentText(raw?.[key]);
    if(text)parts.push(`${label}: ${text}`);
  });
  return parts.join('\n');
}
function counselingJournalAssessmentGenericText(a){
  const row=a||{};
  const skip=new Set(['id','reservationId','clientId','memberId','userId','phone','email','fileName','mimeType','storageKey','createdAt','updatedAt','uploadedAt','model','version','schemaVersion','_journalSource','visibleToClient','reviewed','needsReview','approved','approvedForClient','clientVisible','published']);
  const preferredKeys=['sourceSummary','validity','coreFindings','strengths','vulnerabilities','helpfulDirections','counselingQuestions','caseHypotheses','cautions','emotionalPattern','thinkingPattern','relationshipPattern','stressPattern','dailyMeaning','summary','interpretation','professionalSummary','reportText','body'];
  const parts=[];
  const seen=new Set();
  const add=(label,value)=>{
    const text=counselingJournalAssessmentText(value);
    if(!text||seen.has(text))return;
    seen.add(text);parts.push(label?`${label}: ${text}`:text);
  };
  preferredKeys.forEach(key=>add('',row[key]));
  add('',counselingJournalAssessmentRawFactsText(row));
  if(!parts.length){
    Object.entries(row).forEach(([key,value])=>{
      if(skip.has(key)||key.startsWith('_'))return;
      if(typeof value==='function')return;
      const text=counselingJournalAssessmentText(value);
      if(text&&text.length>=4)add(key,text);
    });
  }
  return parts.join('\n\n');
}
function counselingJournalAssessmentDetail(a){
  const row=a||{};
  const snap=row.analysisSnapshot||{};
  const result=row.assessmentResult||row.result||row.content?.assessmentResult||row.content?.result||{};
  const client=row.clientReport||snap.clientReport||result.clientReport||{};
  const counselor=row.counselorReport||snap.counselorReport||result.counselorReport||{};
  const sections=row.sections||row.reportSections||result.sections||{};
  const master=row.masterReport||result.masterReport||{};
  const generated=master.reportGenerationData||{};
  const shared=generated.shared||{};
  const generatedClient=generated.client||{};
  const generatedCounselor=generated.counselor||{};

  const core=counselingJournalFirstAssessmentText(
    row.coreFindings,row.summary,row.sourceSummary,row.resultSummary,row.interpretation,row.findings,
    snap.coreFindings,snap.summary,snap.sourceSummary,
    result.coreFindings,result.summary,result.sourceSummary,result.interpretation,
    client.overview,client.currentMind,client.coreMind,client.selfUnderstanding,client.summary,
    counselor.coreUnderstanding,counselor.professionalSummary,
    sections.keyMessage,sections.integratedUnderstanding,sections.professionalSummary,sections.evaluationOverview,
    shared.clinicalCurrentState,shared.clinicalConvergence,generatedClient.currentMind,generatedCounselor.professionalSummary,
    master.integratedSummary,master.summary
  );
  const strengths=counselingJournalFirstAssessmentText(
    row.strengths,row.strength,snap.strengths,result.strengths,result.strength,
    client.strengths,client.strengthGuide,client.strengthsResources,
    counselor.protectiveFactors,counselor.strengths,
    sections.strengthsResources,shared.clinicalProtectiveFactors,generatedClient.strengthGuide
  );
  const caution=counselingJournalFirstAssessmentText(
    row.vulnerabilities,row.cautions,row.caution,snap.vulnerabilities,snap.cautions,
    result.vulnerabilities,result.cautions,result.caution,
    client.cautionGuide,client.currentSignals,counselor.riskProtection,counselor.monitoringPoints,
    sections.currentSignals,shared.clinicalVulnerabilities
  );
  const direction=counselingJournalFirstAssessmentText(
    row.helpfulDirections,row.plan,row.recommendations,snap.helpfulDirections,result.helpfulDirections,result.plan,
    client.recoveryGuide,client.recommendations,client.professionalSummary,
    counselor.counselingFocus,counselor.interventionGuide,
    sections.psychologicalSuggestions,sections.professionalSummary,generatedClient.recoveryGuide,generatedCounselor.counselingFocus
  );
  const fallback=counselingJournalFirstAssessmentText(
    row.reportText,row.body,row.content?.text,row.content?.summary,row.approvedReportText,row.approvedReportHtml,
    counselingJournalAssessmentRawFactsText(row),counselingJournalAssessmentGenericText(row)
  );
  return {core:core||fallback,strengths,caution,direction};
}

function counselingJournalAssessmentRichness(row){
  const a=row||{};
  const d=counselingJournalAssessmentDetail(a);
  const text=[d.core,d.strengths,d.caution,d.direction,a.sourceSummary,a.coreFindings,a.summary,a.interpretation].filter(Boolean).join('\n');
  let score=text.length;
  if(a._journalSource==='assessment-analysis')score+=5000;
  if(a._journalSource==='clinical-assessment-test')score+=4000;
  if(a.analysisSnapshot)score+=2500;
  if(a.clientReport||a.counselorReport)score+=2000;
  if(a._journalSource==='result-upload')score-=3000;
  return score;
}
function counselingJournalBestAssessmentRows(reservation){
  const rows=counselingJournalAssessmentAnalyses(reservation);
  const groups=new Map();
  rows.forEach((row,index)=>{
    const label=counselingJournalFirstAssessmentText(row.testType,row.testName,row.assessmentName,row.title,row.name)||`심리검사 ${index+1}`;
    const key=String(label).trim().toLowerCase();
    const prev=groups.get(key);
    if(!prev||counselingJournalAssessmentRichness(row)>counselingJournalAssessmentRichness(prev))groups.set(key,row);
  });
  return [...groups.values()].filter(row=>{
    const d=counselingJournalAssessmentDetail(row);
    return Boolean(d.core||d.strengths||d.caution||d.direction);
  });
}
function counselingJournalCleanSummaryText(value,maxLength=520){
  let text=counselingJournalAssessmentText(value);
  if(!text)return '';
  text=text
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .split('\n')
    .map(line=>line.trim())
    .filter(line=>{
      if(!line)return false;
      if(/^[@.#][\w-]+\s*\{?/i.test(line))return false;
      if(/^[.#][^ ]+[,{]/.test(line))return false;
      if(/(?:padding|margin|border|background|font-size|font-weight|line-height|display|grid-template|box-shadow|color|height|width|position|overflow|rgba?\(|#[0-9a-f]{3,8})\s*:/i.test(line))return false;
      if((line.match(/[{};]/g)||[]).length>=3 && /[:;]/.test(line))return false;
      return true;
    })
    .join(' ')
    .replace(/\s+/g,' ')
    .trim();
  if(!text)return '';
  // 상담일지에는 전체 보고서가 아니라 핵심 임상정보만 담도록 길이를 제한한다.
  if(text.length>maxLength){
    const cut=text.slice(0,maxLength);
    const last=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('다. '),cut.lastIndexOf('음. '));
    text=(last>maxLength*0.55?cut.slice(0,last+1):cut).trim()+'…';
  }
  return text;
}
function counselingJournalAssessmentSummaryFromRows(rows){
  const summaries=(rows||[]).map((a,index)=>{
    try{
      const reviewed=Boolean(a.reviewed||a.approved||a.approvedForClient||a.status==='상담자 검토 완료'||a.status==='상담자 승인 완료'||String(a.status||'').includes('승인'));
      const testLabel=counselingJournalCleanSummaryText(counselingJournalFirstAssessmentText(a.testType,a.testName,a.assessmentName,a.title,a.name),80)||`심리검사 ${index+1}`;
      const detail=counselingJournalAssessmentDetail(a);
      const core=counselingJournalCleanSummaryText(detail.core,420);
      const strengths=counselingJournalCleanSummaryText(detail.strengths,240);
      const caution=counselingJournalCleanSummaryText(detail.caution,240);
      const direction=counselingJournalCleanSummaryText(detail.direction,260);
      if(!core&&!strengths&&!caution&&!direction)return '';
      return [
        `【${testLabel}${reviewed?' · 검토완료':''}】`,
        core?`핵심: ${core}`:'',
        strengths?`강점: ${strengths}`:'',
        caution?`유의: ${caution}`:'',
        direction?`상담참고: ${direction}`:''
      ].filter(Boolean).join('\n');
    }catch(error){console.warn('[MML] 상담일지 검사결과 요약 실패',error,a);return '';}
  }).filter(Boolean);
  return summaries.join('\n\n');
}

function counselingJournalAssessmentHighlightHtml(summary){
  const blocks=String(summary||'').split(/\n\s*\n/).map(v=>v.trim()).filter(Boolean);
  if(!blocks.length)return '<p class="text-sm text-slate-400">불러온 검사결과가 없습니다.</p>';
  return blocks.map(block=>{
    const lines=block.split('\n').map(v=>v.trim()).filter(Boolean);
    const title=(lines.shift()||'').replace(/^【|】$/g,'');
    const items=lines.map(line=>{
      const m=line.match(/^(핵심|강점|유의|상담참고):\s*(.*)$/);
      if(!m)return `<p class="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">${esc(line)}</p>`;
      const kind=m[1], text=m[2];
      const styles={
        '핵심':['bg-amber-50 border-amber-200 text-amber-900','bg-amber-200 text-amber-950','핵심'],
        '강점':['bg-emerald-50 border-emerald-200 text-emerald-900','bg-emerald-200 text-emerald-950','강점·보호요인'],
        '유의':['bg-rose-50 border-rose-200 text-rose-900','bg-rose-200 text-rose-950','유의·위험'],
        '상담참고':['bg-sky-50 border-sky-200 text-sky-900','bg-sky-200 text-sky-950','상담참고']
      }[kind];
      return `<div class="mt-2 rounded-xl border ${styles[0]} px-3 py-2.5"><span class="mr-2 inline-flex rounded-md px-2 py-0.5 text-[10px] font-extrabold ${styles[1]}">${styles[2]}</span><span class="text-xs font-semibold leading-relaxed">${esc(text)}</span></div>`;
    }).join('');
    return `<section class="rounded-xl border border-indigo-100 bg-white p-3"><div class="flex items-center gap-2"><span class="h-2 w-2 rounded-full bg-indigo-500"></span><p class="text-xs font-extrabold text-slate-900">${esc(title)}</p></div>${items}</section>`;
  }).join('<div class="h-3"></div>');
}

function counselingJournalAssessmentSummary(reservation){
  return counselingJournalAssessmentSummaryFromRows(counselingJournalBestAssessmentRows(reservation));
}
function mergeCounselingAssessmentRows(...sources){
  const rows=new Map();
  sources.forEach(source=>(Array.isArray(source)?source:[]).forEach(row=>{
    if(!row||typeof row!=='object')return;
    const key=String(row.id||JSON.stringify(row));
    const previous=rows.get(key);
    const time=value=>Date.parse(value.updatedAt||value.createdAt||'')||0;
    if(!previous||time(row)>=time(previous))rows.set(key,row);
  }));
  return [...rows.values()];
}
async function refreshCounselingAssessmentSources(){
  const sources=[['assessmentAnalyses','modumam_assessment_analyses'],['resultUploads','modumam_test_result_uploads'],['reports','modumam_reports']];
  const failures=[];
  await Promise.all(sources.map(async([field,key])=>{
    let local=[];
    try{local=JSON.parse(localStorage.getItem(key)||'[]');}catch(_){}
    const stored=field==='reports'?window.MMLReportStore?.loadAll?.():[];
    state[field]=mergeCounselingAssessmentRows(local,state[field],stored);
    if(typeof window.MMLServerStore?.read!=='function'){failures.push(key);return;}
    try{
      const remote=await window.MMLServerStore.read(key,null);
      if(remote!==null&&!Array.isArray(remote))throw new Error('검사자료 응답 형식 오류');
      state[field]=mergeCounselingAssessmentRows(state[field],remote);
    }catch(error){failures.push(key);console.warn('[MML] 상담일지 검사자료 서버 조회 실패',key,error);}
  }));
  return failures;
}
async function loadCounselingJournalAssessmentResults(caseId,reservationId){
  const button=document.getElementById(`journal-session-assessment-load-${caseId}`);
  if(button?.disabled)return;
  if(button){button.disabled=true;button.textContent='검사결과 조회 중…';}
  try{
  const failures=await refreshCounselingAssessmentSources();
  const reservation=state.reservations.find(r=>String(r.id)===String(reservationId));
  if(!reservation){alert('예약 정보를 찾지 못했습니다.');return;}
  try{
    window.MMLClinicalAssessmentStore?.syncFromRuntime?.({
      reservationId, reservations:state.reservations||[], analyses:state.assessmentAnalyses||[], reports:state.reports||[],
      reportDrafts:state.assessmentReportDrafts||[], crossAnalyses:state.assessmentCrossAnalyses||[]
    });
  }catch(_){ }
  const rows=counselingJournalBestAssessmentRows(reservation);
  const summary=counselingJournalAssessmentSummaryFromRows(rows);
  const el=document.getElementById(`journal-session-assessment-${caseId}`);
  const preview=document.getElementById(`journal-session-assessment-preview-${caseId}`);
  if(!el){alert('검사결과 입력 영역을 찾지 못했습니다.');return;}
  if(!summary){
    if(preview){preview.classList.remove('hidden');preview.innerHTML='<p class="text-sm font-bold text-rose-700">연결된 검사자료는 있지만 상담일지로 불러올 해석 결과가 없습니다.</p>';}
    alert(failures.length?'서버 조회에 실패했고 현재 브라우저에도 불러올 검사 해석이 없습니다. 기존 기록은 유지됩니다. 잠시 후 다시 시도해 주세요.':'연결된 검사 해석 결과가 없습니다. 심리평가센터에서 검사분석 저장 여부를 확인해 주세요.');
    return;
  }
  if(el.value.trim()&&el.value.trim()!==summary&&!confirm('현재 검사결과 내용을 새로 조회한 결과로 바꿀까요? 다른 상담기록은 유지됩니다.'))return;
  el.value=summary;
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  if(preview){
    preview.classList.remove('hidden');
    preview.innerHTML=`<div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-indigo-700">중요 검사결과 하이라이트</p><p class="mt-1 text-[10px] text-slate-400">핵심은 노랑, 강점은 초록, 유의사항은 빨강, 상담참고는 파랑으로 표시합니다.</p></div><span class="rounded-full bg-indigo-100 px-2.5 py-1 text-[10px] font-extrabold text-indigo-700">${rows.length}개 검사</span></div><div class="mt-3">${counselingJournalAssessmentHighlightHtml(summary)}</div>`;
  }
  if(typeof captureCounselingJournalDraft==='function')captureCounselingJournalDraft(caseId);
  if(failures.length)alert('서버 자료 일부를 조회하지 못해 현재 브라우저에서 확인된 결과를 불러왔습니다. 최신 자료인지 확인해 주세요.');
  }catch(error){console.error('[MML] 검사결과 불러오기 실패',error);alert('검사결과를 불러오지 못했습니다. 기존 기록은 유지됩니다.');}
  finally{if(button){button.disabled=false;button.textContent='검사결과 불러오기 · 새로고침';}}

}
window.loadCounselingJournalAssessmentResults=loadCounselingJournalAssessmentResults;
function toggleCounselingJournalAssessmentFull(caseId){
  const box=document.getElementById(`journal-session-assessment-full-${caseId}`);
  const btn=document.getElementById(`journal-session-assessment-toggle-${caseId}`);
  if(!box)return;
  const opening=box.classList.contains('hidden');
  box.classList.toggle('hidden',!opening);
  if(btn)btn.textContent=opening?'전체 검사결과 닫기':'전체 검사결과 보기';
}
window.toggleCounselingJournalAssessmentFull=toggleCounselingJournalAssessmentFull;

function counselingJournalRiskLevelMeta(level){
  const value=String(level||'미확인');
  return ({
    '낮음':{label:'🟢 현재 위험단계 · 낮음',className:'border-emerald-200 bg-emerald-50 text-emerald-700'},
    '중간':{label:'🟡 현재 위험단계 · 중간',className:'border-amber-200 bg-amber-50 text-amber-800'},
    '높음':{label:'🟠 현재 위험단계 · 높음',className:'border-orange-200 bg-orange-50 text-orange-800'},
    '긴급':{label:'🔴 현재 위험단계 · 긴급',className:'border-rose-300 bg-rose-100 text-rose-800'},
    '미확인':{label:'⚪ 현재 위험단계 · 미확인',className:'border-slate-200 bg-slate-50 text-slate-600'}
  })[value]||{label:`현재 위험단계 · ${value}`,className:'border-slate-200 bg-slate-50 text-slate-600'};
}
function updateCounselingJournalRiskLevel(caseId){
  const level=document.getElementById(`journal-session-risk-level-${caseId}`)?.value||'미확인';
  const badge=document.getElementById(`journal-session-risk-badge-${caseId}`);
  const statusBox=document.getElementById(`journal-session-risk-status-${caseId}`);
  const detailBox=document.getElementById(`journal-session-risk-detail-${caseId}`);
  if(badge){
    const meta=counselingJournalRiskLevelMeta(level);
    badge.className=`rounded-xl border px-4 py-2.5 text-xs font-extrabold ${meta.className}`;
    badge.textContent=meta.label;
  }
  const preparationBadge=document.getElementById(`journal-session-preparation-risk-${caseId}`);
  if(preparationBadge)preparationBadge.textContent='위험단계: '+level;
  if(statusBox) statusBox.classList.toggle('hidden',level==='미확인');
  if(detailBox) detailBox.classList.toggle('hidden',level==='미확인');
}
window.updateCounselingJournalRiskLevel=updateCounselingJournalRiskLevel;

function counselingJournalDraftKey(caseId){return 'modumam_journal_session_draft_'+String(caseId||'');}
function captureCounselingJournalDraft(caseId){
  const id=String(caseId||'');
  if(!id)return null;
  const val=suffix=>document.getElementById(`journal-session-${suffix}-${id}`)?.value??'';
  const checked=rid=>Boolean(document.getElementById(rid)?.checked);
  const draft={
    stageNotes:loadCounselingJournalDraft(id)?.stageNotes||{},
    saveRecordId:document.getElementById(`journal-session-form-${id}`)?.dataset.saveRecordId||'',
    sessionNumber:val('number'), date:val('date'), clientInfo:val('client'), complaint:val('complaint'), motivation:val('motivation'),
    risk:val('risk'), riskLevel:val('risk-level')||'미확인', assessmentResults:val('assessment'), goal:val('goal'), content:val('content'),
    intervention:val('intervention'), result:val('result'), change:val('change'), next:val('next'),
    riskChecks:{suicide:checked(`journal-risk-suicide-${id}`),selfharm:checked(`journal-risk-selfharm-${id}`),harm:checked(`journal-risk-harm-${id}`),abuse:checked(`journal-risk-abuse-${id}`),acute:checked(`journal-risk-acute-${id}`),safety:checked(`journal-risk-safety-${id}`)},
    updatedAt:new Date().toISOString()
  };
  window.MMLJournalStore?.setDraft(id,draft);
  try{localStorage.setItem(counselingJournalDraftKey(id),JSON.stringify(draft));}catch(_){ }
  return draft;
}
function loadCounselingJournalDraft(caseId){const cached=window.MMLJournalStore?.draft(caseId);if(cached!==undefined)return cached;try{return JSON.parse(localStorage.getItem(counselingJournalDraftKey(caseId))||'null');}catch(_){return null;}}
function clearCounselingJournalDraft(caseId){window.MMLJournalStore?.clearDraft(caseId);try{localStorage.removeItem(counselingJournalDraftKey(caseId));}catch(_){ }}
function restoreCounselingJournalDraft(caseId){
  const id=String(caseId||''); const d=loadCounselingJournalDraft(id); if(!d)return;
  const form=document.getElementById(`journal-session-form-${id}`);if(form&&d.saveRecordId)form.dataset.saveRecordId=d.saveRecordId;
  const set=(suffix,value)=>{const el=document.getElementById(`journal-session-${suffix}-${id}`);if(el&&value!==undefined&&value!==null)el.value=String(value);};
  set('number',d.sessionNumber);set('date',d.date);set('client',d.clientInfo);set('complaint',d.complaint);set('motivation',d.motivation);set('risk',d.risk);set('risk-level',d.riskLevel||'미확인');set('assessment',d.assessmentResults);set('goal',d.goal);set('content',d.content);set('intervention',d.intervention);set('result',d.result);set('change',d.change);set('next',d.next);
  const checks=d.riskChecks||{}; const pairs={suicide:'suicide',selfharm:'selfharm',harm:'harm',abuse:'abuse',acute:'acute',safety:'safety'};
  Object.entries(pairs).forEach(([k,suffix])=>{const el=document.getElementById(`journal-risk-${suffix}-${id}`);if(el)el.checked=Boolean(checks[k]);});
  updateCounselingJournalRiskLevel(id);
  const preview=document.getElementById(`journal-session-assessment-preview-${id}`);
  if(preview&&d.assessmentResults){preview.classList.remove('hidden');preview.innerHTML=`<div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-indigo-700">중요 검사결과 하이라이트</p><p class="mt-1 text-[10px] text-slate-400">저장 중인 상담일지 초안의 검사결과입니다.</p></div></div><div class="mt-3">${counselingJournalAssessmentHighlightHtml(d.assessmentResults)}</div>`;}
}
function enableCounselingJournalDraftAutosave(caseId){
  const form=document.getElementById(`journal-session-form-${caseId}`); if(!form||form.dataset.draftBound==='1')return;
  form.dataset.draftBound='1';
  let timer=0; const queue=()=>{clearTimeout(timer);timer=setTimeout(()=>captureCounselingJournalDraft(caseId),180);};
  form.addEventListener('input',queue); form.addEventListener('change',queue);
}
function hydrateCounselingJournalDraft(caseId){setTimeout(()=>{restoreCounselingJournalDraft(caseId);enableCounselingJournalDraftAutosave(caseId);initJournalHandwriting(caseId);},0);}
window.captureCounselingJournalDraft=captureCounselingJournalDraft;
window.restoreCounselingJournalDraft=restoreCounselingJournalDraft;

function startCounselingJournalSession(caseId,reservationId){
  state.selectedJournalCaseId=String(caseId||'');
  state.activeJournalSessionCaseId=String(caseId||'');
  state.activeJournalReservationId=String(reservationId||'');
  const reservation=state.reservations.find(r=>String(r.id)===String(reservationId));
  if(reservation && normalizeStatus(reservation.status)==='상담준비'){
    reservation.status='상담진행';
    reservation.updatedAt=new Date().toLocaleString('ko-KR');
    save('modumam_reservations',state.reservations);
  }
  try{
    render();
  }catch(error){
    console.error('[MML] 상담 작업공간 열기 실패',error);
    alert('상담 작업공간을 열지 못했습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.');
    return;
  }
  hydrateCounselingJournalDraft(caseId);
  setTimeout(()=>{
    const workspace=document.getElementById(`journal-session-form-${caseId}`);
    if(!workspace){alert('상담 작업공간을 찾지 못했습니다. 예약 상태를 확인한 뒤 다시 시도해 주세요.');return;}
    workspace.scrollIntoView({behavior:'smooth',block:'start'});
  },50);
}
function cancelCounselingJournalSession(){
  state.activeJournalSessionCaseId='';
  state.activeJournalReservationId='';
  render();
}
function renderCounselingNoShowForm(c){
  return `<details class="mt-4 rounded-2xl border border-amber-200 bg-amber-50/50 p-4"><summary class="cursor-pointer text-sm font-extrabold text-amber-800">노쇼 기록</summary><p class="mt-2 text-xs text-slate-500">예약에 참석하지 않은 사실과 확인 내용을 기록합니다.</p><label class="mt-3 block text-xs font-bold">예약일<input id="journal-noshow-date-${esc(c.caseId)}" type="date" value="${esc(c.res.date||'')}" class="mt-1 rounded-xl border border-slate-200 bg-white px-3 py-2"></label><label class="mt-3 block text-xs font-bold">확인 내용·후속 계획 (선택)<textarea id="journal-noshow-memo-${esc(c.caseId)}" rows="3" placeholder="불참 확인 시각, 연락 여부, 확인된 사유, 재예약 계획 등" class="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm"></textarea></label><button type="button" onclick="saveCounselingNoShow('${esc(c.caseId)}','${esc(String(c.res.id))}')" class="mt-3 rounded-xl bg-amber-700 px-4 py-2 text-xs font-extrabold text-white">노쇼 기록 저장</button></details>`;
}
async function saveCounselingNoShow(caseId,reservationId){
  const reservation=state.reservations.find(r=>String(r.id)===String(reservationId));
  if(!reservation||String(caseIdFromReservation(reservation))!==String(caseId)){alert('예약 정보를 확인해 주세요.');return;}
  const date=document.getElementById('journal-noshow-date-'+caseId)?.value||'';
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){alert('노쇼 예약일을 선택해 주세요.');return;}
  const memo=String(document.getElementById('journal-noshow-memo-'+caseId)?.value||'').trim();
  const key='modumam_case_sessions_'+caseId;
  const sessions=load(key,[]);
  if(sessions.some(s=>s.attendance==='no-show'&&String(s.reservationId)===String(reservationId)&&s.date===date)){alert('해당 날짜의 노쇼 기록이 이미 있습니다.');return;}
  const now=new Date().toISOString();
  const record={id:Date.now(),reservationId:String(reservationId),date,attendance:'no-show',recordType:'attendance',content:memo,attendanceMemo:memo,scheduledTime:reservation.time||'',reviewStatus:'노쇼 기록',aiGenerated:false,createdAt:now,updatedAt:now};
  if(save(key,[record,...sessions])===false)return;
  try{const result=await window.MMLJournalStore.flush();if(!result.ok){alert('노쇼 기록은 기기에 보존했습니다. 서버 동기화 상태를 확인해 주세요.');return;}alert('노쇼 기록을 저장하고 동기화했습니다.');render();}catch(error){alert(error.message||'노쇼 기록을 저장하지 못했습니다. 입력 내용을 유지합니다.');}
}
function openCounselingSessionEditor(caseId,recordId,index){
  const rows=load('modumam_case_sessions_'+caseId,[]);
  const position=recordId?rows.findIndex(r=>String(r.id)===String(recordId)):Number(index);
  const record=rows[position];
  if(!record){alert('수정할 기록을 찾지 못했습니다.');return;}
  document.getElementById('counseling-record-editor')?.remove();
  const dialog=document.createElement('dialog');
  dialog.id='counseling-record-editor';
  dialog.className='w-[min(900px,95vw)] max-h-[90vh] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl';
  dialog.dataset.caseId=String(caseId);dialog.dataset.position=String(position);dialog.dataset.snapshot=JSON.stringify(record);
  const fields={date:'상담일',sessionNumber:'회기수',counselingMethod:'상담방법',clientInfo:'내담자 정보',complaint:'주호소문제',motivation:'상담동기',risk:'위기항목 확인 내용',assessmentResults:'검사결과',goal:'상담목표',content:'상담내용',intervention:'상담자 개입',result:'상담결과',change:'내담자의 변화',next:'다음회기'};
  const values={...record,complaint:record.complaint??record.reason??'',motivation:record.motivation??record.counselingMotivation??'',risk:record.risk??record.riskItems??'',result:record.result??record.change??''};
  dialog.innerHTML=`<form><h3 class="text-xl font-extrabold">회기기록 수정</h3><div class="mt-4 grid gap-3 sm:grid-cols-2">${Object.entries(fields).map(([key,label])=>`<label class="block text-xs font-bold text-slate-600 ${['date','sessionNumber','counselingMethod'].includes(key)?'':'sm:col-span-2'}">${label}${key==='date'||key==='sessionNumber'?`<input name="${key}" type="${key==='date'?'date':'number'}" ${key==='sessionNumber'?'min="1"':''} value="${esc(values[key]??'')}" class="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm">`:`<textarea name="${key}" rows="${key==='content'?7:3}" class="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm">${esc(values[key]??'')}</textarea>`}</label>`).join('')}</div><div class="mt-4 flex justify-end gap-2"><button type="button" data-editor-cancel class="rounded-xl border px-4 py-2">취소</button><button type="submit" class="rounded-xl bg-purple-700 px-4 py-2 font-bold text-white">수정 저장</button></div></form>`;
  dialog.querySelector('[data-editor-cancel]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove());
  dialog.querySelector('form').onsubmit=event=>{event.preventDefault();saveCounselingSessionEditor(dialog);};
  document.body.appendChild(dialog);dialog.showModal();
}
async function saveCounselingSessionEditor(dialog){
  if(dialog.dataset.saving==='1')return;
  const key='modumam_case_sessions_'+dialog.dataset.caseId;
  const rows=load(key,[],{fresh:true});
  const original=JSON.parse(dialog.dataset.snapshot);
  const position=original.id!=null?rows.findIndex(r=>String(r.id)===String(original.id)):Number(dialog.dataset.position);
  if(!rows[position]||JSON.stringify(rows[position])!==dialog.dataset.snapshot){alert('기록이 다른 곳에서 변경되었습니다. 편집창을 다시 열어 주세요.');return;}
  const values=Object.fromEntries(new FormData(dialog.querySelector('form')).entries());
  if(!String(values.content||'').trim()){alert('상담내용을 입력해 주세요.');return;}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(values.date)||!Number.isInteger(Number(values.sessionNumber))||Number(values.sessionNumber)<1){alert('상담일과 회기수를 확인해 주세요.');return;}
  const updated={...rows[position],...values,sessionNumber:Number(values.sessionNumber),reason:values.complaint,counselingMotivation:values.motivation,riskItems:values.risk,reviewStatus:'상담자 수정',updatedAt:new Date().toISOString()};
  const next=rows.map((row,i)=>i===position?updated:row);
  dialog.dataset.saving='1';
  const submit=dialog.querySelector('[type=submit]');if(submit)submit.disabled=true;
  try{
    if(save(key,next)===false)return;
    const result=await window.MMLJournalStore.flush();
    if(!result.ok){dialog.dataset.snapshot=JSON.stringify(load(key,[]).find(row=>String(row.id)===String(original.id)));alert('수정본은 기기에 보존했습니다. 서버 동기화 상태를 확인해 주세요.');return;}
    dialog.close();render();alert('회기기록을 수정하고 서버에 동기화했습니다.');
  }catch(error){alert(error.message||'수정본을 저장하지 못했습니다. 작성 내용을 유지합니다.');}
  finally{dialog.dataset.saving='0';if(submit)submit.disabled=false;}
}
window.openCounselingSessionEditor=openCounselingSessionEditor;
async function saveCounselingJournalSession(caseId,reservationId){
  state.journalSaveLoading=state.journalSaveLoading||{};
  if(state.journalSaveLoading[caseId])return;
  state.journalSaveLoading[caseId]=true;
  const button=document.getElementById(`journal-session-save-${caseId}`);
  if(button){button.disabled=true;button.textContent='저장·동기화 중…';}
  try{
  await window.MMLJournalStore?.ready;
  captureCounselingJournalDraft(caseId);
  const reservation=state.reservations.find(r=>String(r.id)===String(reservationId));
  if(!reservation){alert('예약 정보를 찾지 못했습니다.');return;}
  const sessionNumber=Math.max(1,Number(document.getElementById(`journal-session-number-${caseId}`)?.value)||1);
  const date=String(document.getElementById(`journal-session-date-${caseId}`)?.value||reservation.date||new Date().toISOString().slice(0,10));
  const clientInfo=String(document.getElementById(`journal-session-client-${caseId}`)?.value||'').trim();
  const complaint=String(document.getElementById(`journal-session-complaint-${caseId}`)?.value||'').trim();
  const motivation=String(document.getElementById(`journal-session-motivation-${caseId}`)?.value||'').trim();
  let risk=String(document.getElementById(`journal-session-risk-${caseId}`)?.value||'').trim();
  const riskLevel=String(document.getElementById(`journal-session-risk-level-${caseId}`)?.value||'미확인');
  if(riskLevel==='미확인') risk='';
  let riskChecks=[
    ['자살사고',`journal-risk-suicide-${caseId}`],['자해위험',`journal-risk-selfharm-${caseId}`],['타해위험',`journal-risk-harm-${caseId}`],
    ['학대·폭력',`journal-risk-abuse-${caseId}`],['급성위기',`journal-risk-acute-${caseId}`],['안전계획 필요',`journal-risk-safety-${caseId}`]
  ].filter(([,id])=>document.getElementById(id)?.checked).map(([label])=>label);
  if(riskLevel==='미확인') riskChecks=[];
  const assessmentResults=String(document.getElementById(`journal-session-assessment-${caseId}`)?.value||'').trim();
  const goal=String(document.getElementById(`journal-session-goal-${caseId}`)?.value||'').trim();
  const content=counselingContentWithStageNotes(caseId,String(document.getElementById(`journal-session-content-${caseId}`)?.value||'').trim());
  const emotion=''; // 주요 이야기·정서는 상담내용으로 통합
  const intervention=String(document.getElementById(`journal-session-intervention-${caseId}`)?.value||'').trim();
  const result=String(document.getElementById(`journal-session-result-${caseId}`)?.value||'').trim();
  const change=String(document.getElementById(`journal-session-change-${caseId}`)?.value||'').trim();
  const next=String(document.getElementById(`journal-session-next-${caseId}`)?.value||'').trim();
  const handwritingImage=journalHandwritingImage(caseId);
    if(!content&&!handwritingImage){alert('상담내용을 입력하거나 필기 패드에 기록해 주세요.');focusCounselingJournalContent(caseId);return;}
  const key='modumam_case_sessions_'+caseId;
  const sessions=load(key,[]);
  const form=document.getElementById(`journal-session-form-${caseId}`);
  const recordId=form.dataset.saveRecordId||(form.dataset.saveRecordId=(window.crypto?.randomUUID?.()||String(Date.now())+'-'+Math.random().toString(36).slice(2)));
  captureCounselingJournalDraft(caseId);
  const previous=sessions.find(row=>String(row.id)===String(recordId));
  const record={
    _syncRevision:previous?._syncRevision,
    id:recordId, reservationId:String(reservationId), sessionNumber, date,
    counselingMethod:reservation.type||reservation.method||reservation.counselingMethod||'',
    clientInfo,
    complaint:complaint||reservation.applicationForm?.concern||reservation.concern||'',
    reason:complaint||reservation.applicationForm?.concern||reservation.concern||'',
    counselingMotivation:motivation, motivation,
    risk, riskItems:risk, riskLevel, riskChecks, assessmentResults,
    goal, content, emotion, intervention, result, change, next, handwritingImage,
    stageNotes:counselingAidStageNotes(caseId),
    reviewStatus:'상담자 수정', sourceTypes:['상담일지 직접작성',...(assessmentResults?['심리평가센터 검사결과']:[])], aiGenerated:false,
    createdAt:previous?.createdAt||new Date().toISOString(), updatedAt:new Date().toISOString()
  };
  if(save(key,[record,...sessions.filter(row=>String(row.id)!==String(recordId))])===false)return;
  const synced=await window.MMLJournalStore.flush();
  if(!synced.ok){alert('상담일지는 기기에 보존했습니다. 서버 동기화가 완료되지 않아 작성창을 유지합니다. 동기화 상태를 확인한 뒤 다시 저장해 주세요.');return;}
  if(normalizeStatus(reservation.status)==='상담준비') reservation.status='상담진행';
  reservation.updatedAt=new Date().toLocaleString('ko-KR');
  save('modumam_reservations',state.reservations);
  clearCounselingJournalDraft(caseId);
  try{localStorage.removeItem(journalHandwritingKey(caseId));}catch(_){}
  state.activeJournalSessionCaseId='';
  state.activeJournalReservationId='';
  alert(`${sessionNumber}회기 상담내용을 저장했습니다.`);
  render();
  }catch(error){alert(error.message||'상담일지를 저장하지 못했습니다. 작성 내용을 유지합니다.');}
  finally{state.journalSaveLoading[caseId]=false;const active=document.getElementById(`journal-session-save-${caseId}`)||button;if(active){active.disabled=false;active.textContent='회기기록 저장';}}
}
window.startCounselingJournalSession=startCounselingJournalSession;
window.cancelCounselingJournalSession=cancelCounselingJournalSession;
window.saveCounselingJournalSession=saveCounselingJournalSession;

function applyCounselingAidToJournal(caseId){
  const aid=loadCounselingAidForSession(caseId,null);
  if(!aid){alert('먼저 AI 상담지원을 생성해 주세요.');return;}
  if(aid.mode==='support'){alert('상담보조는 시행 전 제안입니다. 실제 개입과 내담자의 반응을 기록한 뒤 AI 회기정리를 사용해 주세요.');return;}
  // AI 반영 전에 사용자가 직접 입력한 주호소·상담내용 등 전체 폼을 먼저 보존합니다.
  if(typeof captureCounselingJournalDraft==='function') captureCounselingJournalDraft(caseId);
  const setValue=(id,value,append=false)=>{const el=document.getElementById(id);if(!el||!value)return;el.value=append&&el.value.trim()?el.value.trim()+'\n\n'+value:value;el.dispatchEvent(new Event('input',{bubbles:true}));};
  setValue('journal-session-intervention-'+caseId,aid.intervention||'',false);
  setValue('journal-session-result-'+caseId,aid.sessionResult||'',false);
  setValue('journal-session-change-'+caseId,aid.clientChange||'',false);
  setValue('journal-session-next-'+caseId,aid.nextPlan||'',false);
  if(aid.caution && (document.getElementById('journal-session-risk-level-'+caseId)?.value||'미확인')!=='미확인') setValue('journal-session-risk-'+caseId,aid.caution,true);
  // 반영 직후 동기식으로 전체 폼을 다시 저장해 이후 render에서도 입력값이 유지되게 합니다.
  if(typeof captureCounselingJournalDraft==='function') captureCounselingJournalDraft(caseId);
  alert('AI가 상담내용을 바탕으로 상담자의 개입·상담결과·내담자의 변화·다음 회기 계획을 상담일지에 반영했습니다. 입력한 내담자 정보·주호소·상담동기·상담내용은 그대로 유지됩니다.');
}
window.applyCounselingAidToJournal=applyCounselingAidToJournal;

function selectCounselingJournalCase(caseId,reservationId){
  state.counselingJournalTab='sessions';
  // 안내 문구대로 카드 선택 시에도 AI 상담보조 작업공간을 연다.
  const reservation=reservationId?state.reservations.find(r=>String(r.id)===String(reservationId)):state.reservations.find(r=>String(caseIdFromReservation(r))===String(caseId));
  startCounselingJournalSession(caseId,reservation?reservation.id:(reservationId||''));
}
function closeCounselingJournalCase(){
  state.selectedJournalCaseId='';
  render();
}
function focusCounselingJournalContent(caseId){
  const content=document.getElementById('journal-session-content-'+caseId);
  let parent=content?.parentElement;
  while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}
  content?.focus();
}
function selectJournalSummaryTranscript(input){
  const caseId=String(input.dataset.caseId||'');
  const file=input.files?.[0];
  if(!file){delete counselingTranscriptSelections[caseId];return;}
  if(!/\.(txt|pdf|png|jpe?g|webp)$/i.test(file.name)||file.size>4*1024*1024){
    input.value='';delete counselingTranscriptSelections[caseId];alert('TXT, PDF, PNG, JPG, WEBP 파일을 4MB 이하로 선택해 주세요.');return;
  }
  counselingTranscriptSelections[caseId]=file;
}
window.selectJournalSummaryTranscript=selectJournalSummaryTranscript;
const journalTranscriptSummaryPending=new Set();
async function summarizeJournalWithTranscript(caseId,reservationId,button){
  const file=counselingTranscriptSelections[String(caseId)];
  if(!file)return generateCounselingSessionSummary(caseId);
  if(journalTranscriptSummaryPending.has(String(caseId)))return;
  const types={txt:'text/plain',pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
  const mimeType=types[String(file.name||'').split('.').pop().toLowerCase()];
  if(!mimeType||file.size>4*1024*1024){alert('지원되는 축어록 파일을 4MB 이하로 선택해 주세요.');return;}
  const reservation=state.reservations.find(r=>String(r.id)===String(reservationId));
  if(!reservation){alert('예약 정보를 찾지 못했습니다.');return;}
  const get=key=>document.getElementById(`journal-session-${key}-${caseId}`);
  const keys=['content','intervention','result','change','next'];
  if(keys.some(key=>get(key)?.value.trim())&&!confirm('축어록 정리 결과로 현재 상담내용·개입·결과·변화·다음 회기 작성란을 바꿀까요?'))return;
  const sessionNumber=Number(get('number')?.value)||1;
  const date=get('date')?.value||reservation.date||'';
  const status=(text,error=false)=>{const el=document.getElementById(`journal-summary-status-${caseId}`);if(el){el.textContent=text;el.className='mt-3 text-sm font-bold '+(error?'text-rose-700':'text-emerald-700');}};
  const before=Object.fromEntries(keys.map(key=>[key,get(key)?.value||'']));
  captureCounselingJournalDraft(caseId);
  journalTranscriptSummaryPending.add(String(caseId));
  status('축어록을 정리하고 있습니다…');
  if(button){button.disabled=true;button.textContent='축어록 정리 중…';}
  try{
    const data=await callCounselingFunction('counseling-transcript-summary',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clientName:reservation.name||reservation.clientName||'',program:programBaseName(reservation.program),counselingMethod:reservation.type||'',date,sessionNumber,fileName:file.name,mimeType,base64:await fileToBase64(file)})});
    const note=data?.note;
    if(!note||typeof note.content!=='string'||!note.content.trim())throw new Error('회기정리 결과가 비어 있습니다. 다시 시도해 주세요.');
    if(!document.getElementById(`journal-session-form-${caseId}`)||sessionNumber!==(Number(get('number')?.value)||1)||date!==(get('date')?.value||reservation.date||''))throw new Error('작성 중인 회기가 바뀌어 결과를 반영하지 않았습니다. 해당 회기에서 다시 실행해 주세요.');
    if(keys.some(key=>(get(key)?.value||'')!==before[key])&&!confirm('AI 처리 중 작성 내용이 변경됐습니다. 정리 결과로 바꿀까요?'))return;
    const values={content:note.content,intervention:note.intervention||'',result:note.summary||'',change:note.change||'',next:[note.next,note.task?`실천과제: ${note.task}`:''].filter(Boolean).join('\n')};
    Object.entries(values).forEach(([key,value])=>{const el=get(key);if(el){el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));}});
    captureCounselingJournalDraft(caseId);
    status('축어록 정리 결과를 자동입력했습니다. 검토·수정한 뒤 회기기록을 저장해 주세요.');
  }catch(error){status(error.message||'축어록 정리에 실패했습니다. 기존 기록은 유지됩니다.',true);}
  finally{journalTranscriptSummaryPending.delete(String(caseId));const activeButton=document.getElementById(`journal-summary-run-${caseId}`)||button;if(activeButton){activeButton.disabled=false;activeButton.textContent='AI 회기정리 → 자동입력';}}
}
window.summarizeJournalWithTranscript=summarizeJournalWithTranscript;
const journalNextPlanPending=new Set();
async function generateJournalNextPlan(caseId,button){
  const key=journalNextPlanEditorKey(caseId);
  if(journalNextPlanPending.has(key))return;
  const c=buildCases().find(item=>String(item.caseId)===String(caseId));
  if(!c){alert('상담 사례를 찾지 못했습니다.');return;}
  const draft=captureCounselingJournalDraft(caseId)||{};
  if(!String(draft.next||'').trim()){alert('먼저 이번 회기의 다음 회기 계획을 입력해 주세요.');return;}
  const fields=['goal','questions','intervention','checks'];
  const read=()=>Object.fromEntries(fields.map(field=>[field,document.getElementById(`journal-next-plan-${field}-${caseId}`)?.value||'']));
  const before=read();
  if(Object.values(before).some(value=>value.trim())&&!confirm('작성된 상담계획을 새 AI 제안으로 바꿀까요?'))return;
  const status=(message,error=false)=>{const el=document.getElementById(`journal-next-plan-status-${caseId}`);if(el){el.textContent=message;el.className='mt-3 text-sm '+(error?'text-rose-700':'text-purple-700');}};
  journalNextPlanPending.add(key);
  if(button){button.disabled=true;button.textContent='계획 생성 중…';}
  status('이번 회기 기록을 바탕으로 다음 회기 상담계획을 생성하고 있습니다…');
  try{
    const data=await callCounselingFunction('counseling-aid',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'next_session_plan',clientName:c.res.name||c.res.clientName||'',program:programBaseName(c.res.program),counselingMethod:c.res.type||'',theoreticalOrientation:counselingAidTheory(caseId),nextSessionSource:{date:draft.date,sessionNumber:draft.sessionNumber,next:draft.next},currentNote:{complaint:draft.complaint||'',motivation:draft.motivation||'',content:counselingContentWithStageNotes(caseId,draft.content||''),intervention:draft.intervention||'',result:draft.result||'',change:draft.change||'',next:draft.next},recentSessions:[],tests:[],formulation:{}})});
    const aid=data?.aid,steps=counselingAidSteps(aid?.sessionSteps);
    if(!aid||!steps.length)throw new Error('상담계획 생성 결과가 비어 있습니다. 다시 시도해 주세요.');
    if(key!==journalNextPlanEditorKey(caseId)||!document.getElementById(`journal-next-plan-goal-${caseId}`))throw new Error('작성 회기가 바뀌어 결과를 반영하지 않았습니다. 해당 회기에서 다시 실행해 주세요.');
    const current=read();
    if(fields.some(field=>current[field]!==before[field])&&!confirm('AI 처리 중 계획을 수정했습니다. AI 결과로 바꿀까요?'))return;
    const text=value=>counselingAidText(value);
    const lines=keys=>steps.map((step,index)=>`${index+1}. ${text(step.title)}\n${keys.map(field=>text(step[field])).filter(Boolean).join('\n')}`).join('\n\n');
    const plan={goal:[text(aid.focus),lines(['goal'])].filter(Boolean).join('\n\n'),questions:lines(['questions','followUp']),intervention:lines(['intervention']),checks:[text(aid.caution),lines(['checks'])].filter(Boolean).join('\n\n')};
    fields.forEach(field=>{document.getElementById(`journal-next-plan-${field}-${caseId}`).value=plan[field];});
    status('AI 상담계획을 입력했습니다. 검토·수정한 뒤 상담계획 저장을 눌러 주세요.');
  }catch(error){status(error.message||'계획 생성에 실패했습니다. 기존 계획은 유지됩니다.',true);}
  finally{journalNextPlanPending.delete(key);if(button){button.disabled=false;button.textContent='AI 다음 회기 상담계획 생성';}}
}
window.generateJournalNextPlan=generateJournalNextPlan;
function journalNextPlanEditorKey(caseId){return 'modumam_journal_next_plan_'+caseId+'_'+counselingAidSessionNumber(caseId);}
function renderJournalNextPlanEditor(c){
  let plan={};try{plan=JSON.parse(localStorage.getItem(journalNextPlanEditorKey(c.caseId))||'{}')||{};}catch(_){}
  return `<section data-journal-next-plan class="mt-5 rounded-2xl border border-purple-200 bg-white p-4"><h5 class="text-base font-extrabold text-purple-800">다음 회기 상담계획 지원</h5><p class="mt-2 text-xs text-slate-500">이번 회기의 다음 회기 계획을 바탕으로 목표·질문·개입 방법을 준비합니다. 이번 회기 기록과 별도로 저장됩니다.</p><div class="mt-3 grid gap-3 sm:grid-cols-2">${[['goal','다음 회기 목표'],['questions','추천 질문·탐색할 내용'],['intervention','개입 방법·진행 순서'],['checks','확인사항·주의점']].map(([key,label])=>`<label class="text-xs font-bold text-purple-700">${label}<textarea id="journal-next-plan-${key}-${c.caseId}" rows="4" class="mt-2 w-full rounded-xl border border-purple-100 p-3 text-sm">${esc(plan[key]||'')}</textarea></label>`).join('')}</div><p id="journal-next-plan-status-${c.caseId}" role="status" aria-live="polite" class="mt-3 text-sm text-purple-700"></p><div class="mt-3 flex flex-wrap gap-2"><button type="button" data-case-id="${esc(c.caseId)}" onclick="generateJournalNextPlan(this.dataset.caseId,this)" class="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">AI 다음 회기 상담계획 생성</button><button type="button" data-case-id="${esc(c.caseId)}" onclick="importJournalNextPlanMemo(this.dataset.caseId)" class="rounded-xl border border-purple-200 px-4 py-2 text-xs font-bold text-purple-700">다음 회기 메모 불러오기</button><button type="button" data-case-id="${esc(c.caseId)}" onclick="saveJournalNextPlanEditor(this.dataset.caseId)" class="rounded-xl bg-purple-700 px-4 py-2 text-xs font-bold text-white">상담계획 저장</button></div></section>`;
}
function importJournalNextPlanMemo(caseId){
  const source=document.getElementById(`journal-session-next-${caseId}`)?.value||'';
  const el=document.getElementById(`journal-next-plan-goal-${caseId}`);
  if(!source.trim()){alert('먼저 다음 회기 계획을 입력해 주세요.');return;}
  if(el?.value.trim()&&!confirm('작성한 목표를 다음 회기 메모로 바꿀까요?'))return;
  if(el)el.value=source;
}
function saveJournalNextPlanEditor(caseId){
  const plan=Object.fromEntries(['goal','questions','intervention','checks'].map(key=>[key,document.getElementById(`journal-next-plan-${key}-${caseId}`)?.value||'']));
  try{localStorage.setItem(journalNextPlanEditorKey(caseId),JSON.stringify({...plan,updatedAt:new Date().toISOString()}));alert('다음 회기 상담계획을 이 브라우저에 저장했습니다.');}catch(_){alert('저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.');}
}
window.importJournalNextPlanMemo=importJournalNextPlanMemo;
window.saveJournalNextPlanEditor=saveJournalNextPlanEditor;
// Apple Pencil 필기 패드: 획 단위로 이 기기에 자동 저장하고, 회기기록 저장 시 이미지로 함께 보존한다.
window.journalHandwritingState=window.journalHandwritingState||{};
function journalHandwritingKey(caseId){
  const number=Number(document.getElementById('journal-session-number-'+caseId)?.value)||1;
  return 'modumam_journal_handwriting_'+caseId+'_session_'+number;
}
function journalHandwritingLoad(caseId){
  try{const rows=JSON.parse(localStorage.getItem(journalHandwritingKey(caseId))||'[]');return Array.isArray(rows)?rows:[];}catch(_){return [];}
}
function journalHandwritingSave(caseId){
  const st=window.journalHandwritingState[caseId];if(!st)return;
  try{localStorage.setItem(journalHandwritingKey(caseId),JSON.stringify(st.strokes));}catch(_){}
  const status=document.getElementById('journal-handwriting-status-'+caseId);
  if(status)status.textContent=st.strokes.length?'필기 자동 저장됨 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'}):'아직 필기가 없습니다.';
}
function journalHandwritingDrawStroke(ctx,stroke,width,height){
  if(!stroke.points||!stroke.points.length)return;
  ctx.save();
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.strokeStyle=stroke.tool==='eraser'?'#ffffff':'#1e293b';
  ctx.fillStyle=ctx.strokeStyle;
  if(stroke.points.length===1){
    const p=stroke.points[0];ctx.beginPath();ctx.arc(p[0]*width,p[1]*height,(stroke.tool==='eraser'?22:5),0,Math.PI*2);ctx.fill();ctx.restore();return;
  }
  for(let i=1;i<stroke.points.length;i++){
    const a=stroke.points[i-1],b=stroke.points[i];
    ctx.lineWidth=stroke.tool==='eraser'?44:3.8+(Number(b[2])||0.5)*5.5;
    ctx.beginPath();ctx.moveTo(a[0]*width,a[1]*height);ctx.lineTo(b[0]*width,b[1]*height);ctx.stroke();
  }
  ctx.restore();
}
function journalHandwritingRedraw(caseId){
  const canvas=document.getElementById('journal-handwriting-'+caseId);
  const st=window.journalHandwritingState[caseId];
  if(!canvas||!st)return;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  st.strokes.forEach(stroke=>journalHandwritingDrawStroke(ctx,stroke,canvas.width,canvas.height));
}
function initJournalHandwriting(caseId){
  const canvas=document.getElementById('journal-handwriting-'+caseId);
  if(!canvas||canvas.dataset.bound==='1')return;
  canvas.dataset.bound='1';
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const width=Math.max(320,canvas.clientWidth||800);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(600*dpr);
  const st=window.journalHandwritingState[caseId]={tool:'pen',strokes:journalHandwritingLoad(caseId),current:null};
  journalHandwritingRedraw(caseId);journalHandwritingSave(caseId);
  const point=event=>{
    const rect=canvas.getBoundingClientRect();
    return [Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width)),Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height)),event.pressure||0.5];
  };
  canvas.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch')return;
    event.preventDefault();canvas.setPointerCapture(event.pointerId);
    st.current={tool:st.tool,points:[point(event)]};
    st.strokes.push(st.current);journalHandwritingRedraw(caseId);
  });
  canvas.addEventListener('pointermove',event=>{
    if(!st.current)return;event.preventDefault();
    const events=event.getCoalescedEvents?event.getCoalescedEvents():[event];
    events.forEach(e=>st.current.points.push(point(e)));
    journalHandwritingRedraw(caseId);
  });
  const finish=()=>{if(!st.current)return;st.current=null;journalHandwritingSave(caseId);};
  canvas.addEventListener('pointerup',finish);
  canvas.addEventListener('pointercancel',finish);
}
function setJournalHandwritingTool(caseId,tool){
  const st=window.journalHandwritingState[caseId];if(st)st.tool=tool;
  ['pen','eraser'].forEach(name=>{
    const button=document.getElementById('journal-handwriting-'+name+'-'+caseId);
    if(button)button.className='min-h-[44px] rounded-xl px-4 py-2 text-sm font-extrabold '+(name===tool?'bg-slate-900 text-white':'border border-slate-200 bg-white text-slate-700');
  });
}
function undoJournalHandwriting(caseId){
  const st=window.journalHandwritingState[caseId];if(!st||!st.strokes.length)return;
  st.strokes.pop();journalHandwritingRedraw(caseId);journalHandwritingSave(caseId);
}
function clearJournalHandwriting(caseId){
  const st=window.journalHandwritingState[caseId];if(!st||!st.strokes.length)return;
  if(!confirm('필기 내용을 모두 지울까요?'))return;
  st.strokes=[];journalHandwritingRedraw(caseId);journalHandwritingSave(caseId);
}
function journalHandwritingImage(caseId){
  const st=window.journalHandwritingState[caseId];
  const strokes=st&&st.strokes.length?st.strokes:journalHandwritingLoad(caseId);
  if(!strokes.length)return '';
  const canvas=document.createElement('canvas');canvas.width=1400;canvas.height=760;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  strokes.forEach(stroke=>journalHandwritingDrawStroke(ctx,stroke,canvas.width,canvas.height));
  return canvas.toDataURL('image/png');
}
function renderJournalHandwritingPad(c){
  return `<details open class="rounded-2xl border border-slate-200 bg-white p-4" style="position:sticky;top:16px;align-self:start"><summary class="cursor-pointer text-sm font-extrabold text-slate-800">필기 패드 · Apple Pencil</summary><div class="mt-3 flex flex-wrap items-center gap-2"><button type="button" id="journal-handwriting-pen-${c.caseId}" onclick="setJournalHandwritingTool('${c.caseId}','pen')" class="min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-sm font-extrabold text-white">펜</button><button type="button" id="journal-handwriting-eraser-${c.caseId}" onclick="setJournalHandwritingTool('${c.caseId}','eraser')" class="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-extrabold text-slate-700">지우개</button><button type="button" onclick="undoJournalHandwriting('${c.caseId}')" class="min-h-[44px] rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-extrabold text-slate-700">되돌리기</button><button type="button" onclick="clearJournalHandwriting('${c.caseId}')" class="min-h-[44px] rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-extrabold text-rose-600">전체 지우기</button><span id="journal-handwriting-status-${c.caseId}" class="text-xs font-bold text-slate-500"></span></div><canvas id="journal-handwriting-${c.caseId}" class="mt-3 block w-full rounded-xl border border-slate-300 bg-white" style="height:600px;touch-action:none"></canvas><p class="mt-2 text-[11px] leading-relaxed text-slate-500">Apple Pencil과 마우스로만 써집니다. 손바닥이 닿아도 그려지지 않습니다. 필기는 이 기기에 자동 저장되고, 회기기록을 저장하면 이미지로 함께 보존됩니다.</p></details>`;
}
window.initJournalHandwriting=initJournalHandwriting;
window.setJournalHandwritingTool=setJournalHandwritingTool;
window.undoJournalHandwriting=undoJournalHandwriting;
window.clearJournalHandwriting=clearJournalHandwriting;
function renderIntegratedCounselingSupportSafe(c){
  try{return renderIntegratedCounselingSupport(c);}catch(error){
    console.error('[MML] AI 상담지원 작업공간 렌더링 실패',error);
    return `<section id="journal-session-form-${c.caseId}" data-integrated-counseling-support class="mt-5 rounded-[1.75rem] border-2 border-rose-200 bg-rose-50/40 p-4 sm:p-6"><h4 class="text-xl font-extrabold text-slate-950">AI 상담지원 작업공간</h4><p class="mt-2 text-sm text-rose-700">작업공간 일부를 불러오지 못했습니다. 아래 오류 내용을 Muse에게 알려 주세요.</p><p class="mt-2 break-all rounded-xl bg-white p-3 text-xs text-slate-700">${esc(String(error&&error.message||error))}</p><div class="mt-4"><label class="text-xs font-extrabold text-slate-600">회기 전체 메모<textarea id="journal-session-content-${c.caseId}" rows="6" class="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm"></textarea></label></div></section>`;
  }
}
function renderIntegratedCounselingSupport(c){
  const aid=loadCounselingAidForSession(c.caseId,null);
  const riskLevel=loadCounselingJournalDraft(c.caseId)?.riskLevel||'미확인';
  return `<section id="journal-session-form-${c.caseId}" data-integrated-counseling-support class="mt-5 rounded-[1.75rem] border-2 border-purple-200 bg-purple-50/30 p-4 sm:p-6">
    <div class="flex flex-wrap items-start justify-between gap-3"><div><p class="text-xs font-extrabold text-purple-700">AI COUNSELING SUPPORT</p><h4 class="mt-1 text-xl font-extrabold text-slate-950">AI 상담지원 · ${counselingAidSessionNumber(c.caseId)}회기</h4><p class="mt-1 text-sm text-slate-500">상담 준비 → 단계별 질문·메모 → AI 회기정리 → 회기기록 저장</p></div><button type="button" onclick="cancelCounselingJournalSession()" class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold">작성 닫기</button></div>
    <div class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-[120px_180px] sm:items-end"><label class="text-xs font-extrabold text-slate-600">회기수<input id="journal-session-number-${c.caseId}" onchange="captureCounselingJournalDraft(this.dataset.caseId);render();hydrateCounselingJournalDraft(this.dataset.caseId)" data-case-id="${esc(c.caseId)}" type="number" min="1" value="${c.sessions.filter(s=>s.attendance!=='no-show').length+1}" class="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"></label><label class="text-xs font-extrabold text-slate-600">상담일<input id="journal-session-date-${c.caseId}" type="date" value="${esc(c.res.date||new Date().toISOString().slice(0,10))}" class="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"></label></div>
    <div class="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4"><div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p class="text-xs font-extrabold text-indigo-700">심리평가센터 검사결과</p><p class="mt-1 text-[11px] text-slate-500">같은 예약 내담자의 심리평가센터 검사분석을 회기기록으로 불러옵니다.</p></div><button id="journal-session-assessment-load-${c.caseId}" type="button" onclick="loadCounselingJournalAssessmentResults('${c.caseId}','${esc(String(c.res.id))}')" class="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-extrabold text-white">검사결과 불러오기 · 새로고침 (${counselingJournalBestAssessmentRows(c.res).length}개 검사)</button></div><div class="mt-3 flex justify-end"><button type="button" onclick="toggleCounselingJournalAssessmentFull('${c.caseId}')" id="journal-session-assessment-toggle-${c.caseId}" class="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-indigo-700">전체 검사결과 보기</button></div><div id="journal-session-assessment-full-${c.caseId}" class="hidden"><textarea id="journal-session-assessment-${c.caseId}" rows="6" placeholder="검사별 핵심결과·강점·유의사항·상담 참고방향이 표시됩니다." class="mt-3 w-full resize-y rounded-xl border border-indigo-200 bg-white px-4 py-3 text-sm leading-relaxed">${esc(counselingJournalAssessmentSummary(c.res))}</textarea></div><div id="journal-session-assessment-preview-${c.caseId}" class="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/30 p-4"><div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-indigo-700">중요 검사결과 하이라이트</p><p class="mt-1 text-[10px] text-slate-400">핵심은 노랑, 강점은 초록, 유의사항은 빨강, 상담참고는 파랑으로 표시합니다.</p></div><span class="rounded-full bg-indigo-100 px-2.5 py-1 text-[10px] font-extrabold text-indigo-700">${counselingJournalBestAssessmentRows(c.res).length}개 검사</span></div><div class="mt-3">${counselingJournalAssessmentHighlightHtml(counselingJournalAssessmentSummary(c.res))}</div></div></div>
    <details data-counseling-preparation class="mt-5 rounded-2xl border border-slate-200 bg-white p-4" ${aid?'':'open'}><summary class="cursor-pointer text-sm font-extrabold text-slate-800">상담 준비 · 내담자 정보·주호소·동기·검사결과 <span id="journal-session-preparation-risk-${c.caseId}" class="ml-2 text-xs text-rose-700">위험단계: ${esc(riskLevel)}</span></summary><div class="mt-3"><div class="mt-5 rounded-2xl border border-slate-200 bg-white p-4"><div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-slate-700">내담자 정보</p><p class="mt-1 text-[11px] text-slate-400">예약·상담신청서 정보를 자동으로 불러왔습니다. 필요하면 수정할 수 있습니다.</p></div></div><textarea id="journal-session-client-${c.caseId}" rows="6" class="mt-3 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed">${esc(counselingJournalClientInfo(c.res))}</textarea></div><label class="mt-4 block text-xs font-extrabold text-slate-600">주호소문제<textarea id="journal-session-complaint-${c.caseId}" rows="4" placeholder="현재 가장 힘든 점과 상담에서 다루고 싶은 핵심 문제" class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed">${esc(c.res.applicationForm?.concern||c.res.concern||'')}</textarea></label><label class="mt-4 block text-xs font-extrabold text-slate-600">상담동기<textarea id="journal-session-motivation-${c.caseId}" rows="4" placeholder="상담을 신청하게 된 계기, 기대, 변화 의지, 주변 권유 여부 등을 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed">${esc(c.res.applicationForm?.motivation||c.res.motivation||'')}</textarea></label><div class="mt-4 rounded-2xl border border-rose-200 bg-rose-50/40 p-4"><div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><label class="text-xs font-extrabold text-rose-700">현재 위험단계<select id="journal-session-risk-level-${c.caseId}" onchange="updateCounselingJournalRiskLevel('${c.caseId}')" class="mt-2 w-full min-w-[180px] rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-extrabold text-slate-800"><option value="미확인" ${(c.sessions?.[0]?.riskLevel||'미확인')==='미확인'?'selected':''}>⚪ 미확인</option><option value="낮음" ${c.sessions?.[0]?.riskLevel==='낮음'?'selected':''}>🟢 낮음</option><option value="중간" ${c.sessions?.[0]?.riskLevel==='중간'?'selected':''}>🟡 중간</option><option value="높음" ${c.sessions?.[0]?.riskLevel==='높음'?'selected':''}>🟠 높음</option><option value="긴급" ${c.sessions?.[0]?.riskLevel==='긴급'?'selected':''}>🔴 긴급</option></select></label><div id="journal-session-risk-badge-${c.caseId}" class="rounded-xl border px-4 py-2.5 text-xs font-extrabold ${counselingJournalRiskLevelMeta(c.sessions?.[0]?.riskLevel||'미확인').className}">${counselingJournalRiskLevelMeta(c.sessions?.[0]?.riskLevel||'미확인').label}</div></div><div id="journal-session-risk-status-${c.caseId}" class="mt-4 ${(c.sessions?.[0]?.riskLevel||'미확인')==='미확인'?'hidden':''}"><p class="text-xs font-extrabold text-rose-700">현재 상태 체크</p><div class="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-suicide-${c.caseId}" type="checkbox">자살사고</label><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-selfharm-${c.caseId}" type="checkbox">자해위험</label><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-harm-${c.caseId}" type="checkbox">타해위험</label><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-abuse-${c.caseId}" type="checkbox">학대·폭력</label><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-acute-${c.caseId}" type="checkbox">급성위기</label><label class="flex items-center gap-2 rounded-xl border border-rose-100 bg-white px-3 py-2 text-xs font-bold"><input id="journal-risk-safety-${c.caseId}" type="checkbox">안전계획 필요</label></div></div><div id="journal-session-risk-detail-${c.caseId}" class="${(c.sessions?.[0]?.riskLevel||'미확인')==='미확인'?'hidden':''}"><label class="mt-4 block text-xs font-extrabold text-rose-700">위기항목 상세<textarea id="journal-session-risk-${c.caseId}" rows="4" placeholder="위험의 내용, 빈도, 강도, 계획·수단·의도, 보호요인, 안전조치 등을 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm leading-relaxed">${esc(c.res.applicationForm?.risk||c.res.risk||'')}</textarea></label></div><p class="mt-2 text-[10px] leading-relaxed text-rose-500">위험단계는 상담자가 현재 상태를 직접 확인한 뒤 선택합니다. 긴급 위험 시에는 안전 확보와 즉각적인 전문·응급 지원 연결을 우선합니다.</p></div><label class="mt-4 block text-xs font-extrabold text-slate-600">상담목표<input id="journal-session-goal-${c.caseId}" placeholder="이번 회기의 상담목표" class="mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm"></label></div></details>
    <div class="mt-4 space-y-3"><div class="rounded-xl border border-purple-100 bg-white p-3">${renderCounselingAidTheoryControl(c.caseId)}<button type="button" onclick="generateCounselingAid('${c.caseId}','support')" ${state.counselingAidLoading?.[c.caseId]?'disabled':''} class="h-[46px] rounded-xl bg-purple-600 px-5 text-xs font-extrabold text-white disabled:opacity-50">${state.counselingAidLoading?.[c.caseId]?'AI 분석 중...':'AI 상담보조 생성'}</button></div></div>
    <div class="mt-5 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"><section data-counseling-stage-plan>${aid?renderCounselingAidPlan(c.caseId,aid):'<div class="rounded-2xl border border-dashed border-purple-200 bg-white p-5 text-sm text-purple-800">상담 준비 내용을 확인한 뒤 AI 상담보조를 생성해 주세요. 단계별 질문과 메모칸이 여기에 표시됩니다. 생성 없이 회기 전체 메모로 기록할 수도 있습니다.</div>'}</section>
    ${renderJournalHandwritingPad(c)}</div>
    <details id="journal-session-notes-details-${c.caseId}" class="mt-5 rounded-2xl border border-slate-200 bg-white p-4"><summary class="cursor-pointer text-sm font-extrabold text-slate-800">회기 전체 메모 (선택) · 단계별 메모에 덧붙일 내용</summary><div class="mt-4"><div class="flex flex-wrap items-center justify-between gap-2"><label for="journal-session-content-${c.caseId}" class="text-xs font-extrabold text-slate-600">회기 전체 메모 (선택)</label></div><textarea id="journal-session-content-${c.caseId}" rows="6" placeholder="내담자가 표현한 주요 이야기와 정서, 상담에서 다룬 내용, 주요 질문과 반응, 상담의 핵심 흐름을 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-emerald-300 bg-white px-4 py-3 text-sm leading-relaxed"></textarea><p class="mt-1 text-[10px] text-slate-400">상담내용을 입력한 뒤 AI 회기정리를 누르면 상담자의 개입·상담결과·내담자의 변화·다음 회기 계획이 자동으로 채워집니다.</p></div></details>
    <section data-counseling-summary class="mt-5 rounded-2xl border border-emerald-200 bg-white p-4 sm:p-5"><div class="flex flex-wrap items-center justify-between gap-3"><div><h5 class="text-base font-extrabold text-emerald-800">회기정리와 저장할 기록</h5><p class="mt-1 text-xs text-slate-500">실제 상담내용을 바탕으로 정리하고 확인·수정한 뒤 저장합니다.</p></div><div class="mt-3"><button id="journal-summary-run-${c.caseId}" type="button" onclick="summarizeJournalWithTranscript(this.dataset.caseId,this.dataset.reservationId,this)" data-case-id="${esc(c.caseId)}" data-reservation-id="${esc(String(c.res.id))}" ${state.counselingAidLoading?.[c.caseId]||journalTranscriptSummaryPending.has(String(c.caseId))?'disabled':''} class="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50">${state.counselingAidLoading?.[c.caseId]||journalTranscriptSummaryPending.has(String(c.caseId))?'AI 정리 중...':'AI 회기정리 → 자동입력'}</button></div></div><p id="journal-summary-status-${c.caseId}" role="status" aria-live="polite" class="mt-3 text-sm text-emerald-700"></p><div data-summary-transcript class="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/40 p-3"><label class="block text-xs font-extrabold text-emerald-800">축어록 첨부<input id="journal-summary-transcript-${c.caseId}" data-case-id="${esc(c.caseId)}" type="file" accept=".txt,.pdf,.png,.jpg,.jpeg,.webp" onchange="selectJournalSummaryTranscript(this)" class="mt-2 block w-full text-xs"></label><p class="mt-2 text-xs text-slate-500">TXT·PDF·이미지, 최대 4MB. 첨부한 축어록을 Google Gemini로 정리해 아래 작성란에 자동입력합니다. 파일 미첨부 시 현재 상담메모로 정리합니다. 결과 검토 후 회기기록을 저장해 주세요.</p>${counselingTranscriptSelections[String(c.caseId)]?`<p class="mt-2 text-xs font-bold text-emerald-700">선택된 축어록: ${esc(counselingTranscriptSelections[String(c.caseId)].name)}</p>`:''}</div><div class="grid gap-x-4 sm:grid-cols-2"><label class="mt-4 block text-xs font-extrabold text-slate-600">상담자의 개입<textarea id="journal-session-intervention-${c.caseId}" rows="5" placeholder="상담자가 사용한 질문, 반영, 해석, 개입 등을 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed"></textarea></label><label class="mt-4 block text-xs font-extrabold text-slate-600">상담결과<textarea id="journal-session-result-${c.caseId}" rows="4" placeholder="이번 회기에서 확인된 결과, 합의된 내용, 새롭게 명료해진 점을 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed"></textarea></label><label class="mt-4 block text-xs font-extrabold text-slate-600">내담자의 변화<textarea id="journal-session-change-${c.caseId}" rows="4" placeholder="회기 중 관찰되거나 내담자가 표현한 정서·인지·행동·관계의 변화를 기록하세요." class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed"></textarea></label><label class="mt-4 block text-xs font-extrabold text-slate-600">다음 회기 계획<textarea id="journal-session-next-${c.caseId}" rows="4" placeholder="다음 회기에 이어갈 내용이나 과제" class="mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm leading-relaxed"></textarea></label></div></section>
    ${renderJournalNextPlanEditor(c)}
    <div class="mt-5 flex justify-end gap-2"><button type="button" onclick="cancelCounselingJournalSession()" class="rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-extrabold">취소</button><button type="button" id="journal-session-save-${c.caseId}" onclick="saveCounselingJournalSession('${c.caseId}','${esc(String(c.res.id))}')" class="rounded-xl bg-slate-950 px-6 py-3 text-sm font-extrabold text-white">회기기록 저장</button></div>
  </section>`;
}

async function syncCounselingJournals(){
  if(state.activeJournalSessionCaseId)captureCounselingJournalDraft(state.activeJournalSessionCaseId);
  const result=await window.MMLJournalStore.sync();
  if(!state.activeJournalSessionCaseId&&!document.getElementById('counseling-record-editor'))render();
  updateJournalSyncStatus();return result;
}
function updateJournalSyncStatus(){const el=document.getElementById('journal-device-sync-status');if(el){el.textContent=window.MMLJournalStore.status.message;el.className='mt-2 text-sm '+(window.MMLJournalStore.status.error?'text-rose-700':'text-emerald-800');}const conflicts=document.getElementById('journal-device-conflicts');if(conflicts)conflicts.hidden=!window.MMLJournalStore.hasConflicts();}
async function preserveJournalConflictCopies(){await window.MMLJournalStore.resolveConflicts();if(!state.activeJournalSessionCaseId)render();updateJournalSyncStatus();}
window.syncCounselingJournals=syncCounselingJournals;window.preserveJournalConflictCopies=preserveJournalConflictCopies;
window.addEventListener('mml-journal-status',updateJournalSyncStatus);
function renderLegacyJournalArchive(){
  const groups=(window.MMLJournalStore?.caseIds()||[]).map(caseId=>({caseId,rows:load('modumam_case_sessions_'+caseId,[])})).filter(group=>group.rows.length);
  const count=groups.reduce((n,group)=>n+group.rows.length,0);
  return `<details class="rounded-2xl border border-slate-200 bg-white p-4"><summary class="cursor-pointer text-sm font-bold">기존 상담일지 전체 조회 · ${count}건</summary><p class="mt-2 text-xs text-slate-500">현재 예약 목록과 연결되지 않은 기존 기록도 포함합니다. 기존 기록을 작성한 컴퓨터에서도 로그인 후 동기화해야 아이패드에서 조회할 수 있습니다.</p><div class="mt-3 space-y-3">${groups.map(group=>`<details class="rounded-xl border border-slate-100 p-3"><summary class="cursor-pointer text-sm font-bold">${esc(group.caseId)} · ${group.rows.length}건</summary>${group.rows.map(record=>`<article class="mt-3 rounded-xl bg-slate-50 p-3"><p class="text-sm font-bold">${esc(record.date||'날짜 미입력')} · ${esc(record.sessionNumber||'')}회기 ${record.attendance==='no-show'?'· 노쇼':''}</p><p class="mt-2 whitespace-pre-wrap text-sm">${esc(record.clientInfo||'')}</p>${[['상담내용',record.content],['상담결과',record.result||record.change],['다음회기',record.next]].filter(([,value])=>value).map(([label,value])=>`<p class="mt-2 whitespace-pre-wrap text-sm"><b>${label}</b>\n${esc(value)}</p>`).join('')}</article>`).join('')}</details>`).join('')}</div></details>`;
}
function renderJournalSyncToolbar(){return `<section class="rounded-2xl border border-emerald-200 bg-white p-4"><div class="flex flex-wrap items-center justify-between gap-3"><h3 class="text-sm font-extrabold text-emerald-800">상담일지 기기 간 동기화</h3><button type="button" onclick="syncCounselingJournals()" class="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white">서버 동기화·새로고침</button></div><p id="journal-device-sync-status" role="status" class="mt-2 text-sm text-slate-700">${esc(window.MMLJournalStore?.status.message||'기존 기록 확인 중')}</p><div id="journal-device-conflicts" ${window.MMLJournalStore?.hasConflicts()?'':'hidden'}><p class="mt-2 text-sm text-rose-700">같은 회기를 다른 기기에서 수정했습니다. 서버 기록과 이 기기의 수정본을 별도 회기록으로 모두 보존할 수 있습니다.</p><button type="button" onclick="preserveJournalConflictCopies()" class="mt-2 rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold">두 기록 모두 보존하고 동기화</button></div></section>`;}
function counselingJournalView(){
  const tab=state.counselingJournalTab||'sessions';
  if(state.activeJournalSessionCaseId) setTimeout(()=>hydrateCounselingJournalDraft(String(state.activeJournalSessionCaseId)),0);
  const allCases=buildCases();
  const cases=allCases.filter(c=>{
    const r=c.res||{};
    const status=normalizeStatus(r.status);
    if(['예약취소','취소요청'].includes(status))return false;
    const method=String(r.type||r.method||r.counselingMethod||'');
    const program=String(r.program||'');
    return /상담|대면|비대면|화상|Zoom|AI/i.test(method)||/상담|마음이음|해석/i.test(program);
  });
  const selectedCaseId=String(state.selectedJournalCaseId||'');
  const activeCases=selectedCaseId?cases.filter(c=>String(c.caseId)===selectedCaseId):[];
  if(tab==='termination'){
    const rows=state.reservations.filter(r=>['상담완료','종결'].includes(normalizeStatus(r.status)));
    return layout(`<div class="space-y-6">${renderJournalSyncToolbar()}${renderLegacyJournalArchive()}<section class="rounded-[2rem] bg-gradient-to-r from-slate-950 to-emerald-950 p-6 text-white shadow-xl sm:p-8"><p class="text-xs font-extrabold text-emerald-300">COUNSELING</p><h2 class="mt-2 text-2xl font-extrabold">상담기록</h2><p class="mt-2 text-sm text-slate-300">상담기록을 관리합니다.</p><div class="mt-5 flex gap-2"><button onclick="setCounselingJournalTab('sessions')" class="rounded-xl bg-white/10 px-4 py-2 text-xs font-extrabold">회기기록</button><button onclick="setCounselingJournalTab('termination')" class="rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-slate-950">종결기록</button></div></section><section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm"><div class="mb-5 flex items-center justify-between"><div><p class="text-xs font-extrabold text-rose-600">TERMINATION RECORD</p><h3 class="mt-1 text-xl font-extrabold">종결기록</h3></div><button onclick="setMenu('termination')" class="rounded-xl bg-slate-900 px-4 py-2 text-xs font-extrabold text-white">종결기록 작성·확인</button></div><div class="space-y-3">${rows.length?rows.map(r=>`<button onclick="setMenu('termination')" class="w-full rounded-2xl border border-slate-100 bg-slate-50 p-4 text-left"><b>${esc(r.name)}님</b> · ${esc(r.date||'')}</button>`).join(''):empty('종결기록 대상이 없습니다.')}</div></section></div>`);
  }
  return layout(`<div class="space-y-6">${renderJournalSyncToolbar()}${renderLegacyJournalArchive()}<section class="rounded-[2rem] bg-gradient-to-r from-slate-950 to-emerald-950 p-6 text-white shadow-xl sm:p-8"><p class="text-xs font-extrabold text-emerald-300">COUNSELING JOURNAL</p><h2 class="mt-2 text-2xl font-extrabold">상담일지</h2><p class="mt-2 text-sm text-slate-300">예약된 상담 내담자를 불러와 상담을 시작하고, 기존 회기기록·축어록·AI 회기정리·검토·PDF 기능을 한 곳에서 관리합니다.</p><div class="mt-5 flex gap-2"><button onclick="setCounselingJournalTab('sessions')" class="rounded-xl bg-white px-4 py-2 text-xs font-extrabold text-slate-950">회기기록</button><button onclick="setCounselingJournalTab('termination')" class="rounded-xl bg-white/10 px-4 py-2 text-xs font-extrabold">종결기록</button></div></section>
  <section class="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm sm:p-6"><div class="flex items-center justify-between gap-3"><div><p class="text-xs font-extrabold text-emerald-600">예약 내담자</p><h3 class="mt-1 text-xl font-extrabold">상담할 내담자 선택</h3><p class="mt-1 text-xs text-slate-500">예약관리의 상담예약을 불러옵니다. 내담자를 선택하면 아래에 기존 상담기록 작업공간이 열립니다.</p></div><span class="rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">${cases.length}명</span></div><div class="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2">${cases.length?cases.map(c=>`<div class="rounded-2xl border ${String(c.caseId)===selectedCaseId?'border-emerald-400 bg-emerald-50':'border-slate-200 bg-slate-50'} p-4 hover:border-emerald-300"><div class="flex items-start justify-between gap-3"><button type="button" onclick="selectCounselingJournalCase('${c.caseId}','${esc(String(c.res.id))}')" class="min-h-[44px] min-w-0 flex-1 text-left"><p class="text-base font-extrabold text-slate-900">${esc(c.res.name)}님</p><p class="mt-1 text-xs text-slate-500">${esc(c.res.date||'일정 미정')} ${esc(c.res.time||'')} · ${esc(c.res.type||'상담방법 미정')}</p><p class="mt-1 text-xs text-slate-400">${esc(programBaseName(c.res.program)||'프로그램 미정')} · 저장된 회기 ${c.sessions.length}건</p></button><button type="button" onclick="startCounselingJournalSession('${c.caseId}','${esc(String(c.res.id))}')" class="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 min-h-[44px] text-sm font-extrabold text-white hover:bg-emerald-700">상담 시작</button></div></div>`).join(''):empty('예약된 상담 내담자가 없습니다.')}</div></section>
  ${selectedCaseId?`<div class="flex items-center justify-between gap-3"><p class="text-sm font-extrabold text-slate-700">선택한 내담자의 상담기록</p><button type="button" onclick="closeCounselingJournalCase()" class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold">선택 닫기</button></div>`:''}
  ${activeCases.map(c=>`<section class="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm sm:p-6"><div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><h3 class="text-xl font-extrabold">${esc(c.res.name)}님</h3><p class="mt-1 text-sm text-slate-500">${esc(programBaseName(c.res.program))} · ${esc(c.res.type||'')} · ${esc(c.res.date||'')} ${esc(c.res.time||'')}</p></div><span class="rounded-full bg-emerald-50 px-3 py-1 text-xs font-extrabold text-emerald-700">저장 ${c.sessions.length}건</span></div>
    ${renderCounselingNoShowForm(c)}
    ${String(state.activeJournalSessionCaseId||'')===String(c.caseId)?renderIntegratedCounselingSupportSafe(c):''}
    <div class="mt-6"><div class="mb-3 flex items-center justify-between"><h4 class="text-lg font-extrabold">저장된 회기록</h4><span class="text-xs font-bold text-slate-400">상담일자 · 회기수 · 상담방법</span></div><div class="space-y-4">${c.sessions.length?c.sessions.map((s,i)=>s.attendance==='no-show'?`<article class="rounded-2xl border border-amber-200 bg-amber-50 p-5"><div class="flex flex-wrap items-center gap-2"><span class="rounded-full bg-amber-200 px-3 py-1 text-xs font-extrabold text-amber-900">노쇼</span><p class="text-sm font-bold">${esc(s.date)} ${esc(s.scheduledTime||'')}</p></div><p class="mt-3 whitespace-pre-wrap text-sm text-slate-700">${esc(s.attendanceMemo||s.content||'추가 메모 없음')}</p></article>`:`<article class="rounded-2xl border border-slate-100 bg-slate-50 p-5"><div class="mb-3 flex flex-wrap justify-end gap-2">${s.reviewStatus==='상담자 검토 완료'?`<button type="button" onclick="setCounselingSessionReviewStatus('${c.caseId}','${esc(String(s.id||''))}',${i},'상담자 수정')" class="rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs font-extrabold text-amber-700 hover:bg-amber-50">확정 취소</button>`:`<button type="button" onclick="setCounselingSessionReviewStatus('${c.caseId}','${esc(String(s.id||''))}',${i},'상담자 검토 완료')" class="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700">검토 완료</button>`}<button type="button" onclick="rewriteCounselingSessionWithAI('${c.caseId}',${JSON.stringify(String(c.res.id))},'${esc(String(s.id||''))}',${i})" class="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-extrabold text-emerald-700 hover:bg-emerald-50">AI 다시 작성</button><button type="button" onclick="printCounselingSessionRecord('${c.caseId}','${esc(String(s.id||''))}',${i})" class="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-700 hover:bg-slate-100">PDF / 인쇄</button><button type="button" onclick="openCounselingSessionEditor('${c.caseId}','${esc(String(s.id||''))}',${i})" class="rounded-lg border border-purple-200 bg-white px-3 py-1.5 text-xs font-extrabold text-purple-700 hover:bg-purple-50">기록 수정</button><button type="button" onclick="deleteCounselingSessionRecord('${c.caseId}','${esc(String(s.id||''))}',${i})" class="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-extrabold text-rose-600 hover:bg-rose-50">기록 삭제</button></div><div class="grid grid-cols-1 gap-3 sm:grid-cols-3"><div><p class="text-[10px] font-extrabold text-slate-400">상담일자</p><p class="mt-1 text-sm font-extrabold">${esc(s.date||c.res.date||'')}</p></div><div><p class="text-[10px] font-extrabold text-slate-400">회기수</p><p class="mt-1 text-sm font-extrabold">${esc(s.sessionNumber||c.sessions.length-i)}회기</p></div><div><p class="text-[10px] font-extrabold text-slate-400">상담방법</p><p class="mt-1 text-sm font-extrabold">${esc(s.counselingMethod||c.res.type||'미정')}</p></div></div><div class="mt-4 grid grid-cols-1 gap-4"><div><p class="text-xs font-extrabold text-emerald-700">내담자 정보</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.clientInfo||'미입력')}</p></div><div><p class="text-xs font-extrabold text-emerald-700">주호소문제</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.complaint||s.reason||c.res.applicationForm?.concern||'미입력')}</p></div><div><p class="text-xs font-extrabold text-emerald-700">상담동기</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.counselingMotivation||s.motivation||'미입력')}</p></div><div class="rounded-xl border border-rose-100 bg-rose-50/40 p-3"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-xs font-extrabold text-rose-700">위기항목</p><span class="rounded-full border px-2.5 py-1 text-[10px] font-extrabold ${counselingJournalRiskLevelMeta(s.riskLevel||'미확인').className}">${counselingJournalRiskLevelMeta(s.riskLevel||'미확인').label}</span></div>${s.riskChecks?.length?`<div class="mt-2 flex flex-wrap gap-1.5">${s.riskChecks.map(x=>`<span class="rounded-full bg-white px-2.5 py-1 text-[10px] font-extrabold text-rose-700">${esc(x)}</span>`).join('')}</div>`:''}<p class="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.risk||s.riskItems||'미입력')}</p></div>${s.assessmentResults?`<div class="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3"><p class="text-xs font-extrabold text-indigo-700">불러온 검사결과</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.assessmentResults)}</p></div>`:''}<div><p class="text-xs font-extrabold text-emerald-700">상담목표</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.goal||'미입력')}</p></div><div><p class="text-xs font-extrabold text-emerald-700">상담내용</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.content||'미입력')}</p></div><div><p class="text-xs font-extrabold text-emerald-700">상담결과</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.result||s.change||'미입력')}</p></div><div><p class="text-xs font-extrabold text-emerald-700">다음회기</p><p class="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-700">${esc(s.next||'미입력')}</p></div></div>${renderNextSessionPlanSupport(c,s,i)}${s.sourceTypes?.length?`<p class="mt-4 text-[10px] font-bold text-purple-600">AI 생성근거: ${s.sourceTypes.map(esc).join(' + ')}</p>`:''}${s.handwritingImage?`<div class="mt-3"><p class="text-xs font-extrabold text-slate-700">필기 기록</p><img src="${s.handwritingImage}" alt="필기 기록" class="mt-2 w-full rounded-xl border border-slate-200 bg-white"></div>`:''}${s.transcriptFile?.name?`<div class="mt-2 rounded-xl border border-purple-100 bg-purple-50 px-3 py-2 text-[11px] font-bold text-purple-700">첨부 축어록: ${esc(s.transcriptFile.name)}${s.transcriptFile.size?` · ${Math.ceil(Number(s.transcriptFile.size)/1024)}KB`:''}</div>`:''}</article>`).join(''):empty('저장된 회기록이 없습니다.')}</div></div></section>`).join('')}${selectedCaseId&&!activeCases.length?empty('선택한 상담 사례를 찾을 수 없습니다.'):''}</div>`);
}

function terminationView(){
  const rows=state.reservations
    .filter(r=>['상담완료','종결'].includes(normalizeStatus(r.status)))
    .sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));

  return layout(`<div class="space-y-6">
    <div class="rounded-[2rem] bg-gradient-to-r from-slate-950 to-emerald-950 p-6 text-white shadow-xl sm:p-8">
      <p class="text-xs font-extrabold text-emerald-300">CASE TERMINATION EVALUATION</p>
      <h2 class="mt-2 text-2xl font-extrabold">AI 사례종결평가</h2>
      <p class="mt-2 text-sm leading-relaxed text-slate-300">초기 상태와 상담과정, 현재 상태를 비교하여 목표 달성도·변화 근거·남은 어려움·재발 위험·사후관리 계획을 정리합니다.</p>
    </div>

    ${rows.map(r=>{
      const t=getTerminationRecord(r.id);
      const caseId=caseIdFromReservation(r);
      const sessions=load('modumam_case_sessions_'+caseId,[]);
      const reviewedCount=sessions.filter(s=>s.reviewStatus==='상담자 검토 완료').length;
      const compass=t.recoveryCompass||{};

      return `<section class="rounded-[2rem] border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
        <div class="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-xl font-extrabold">${esc(r.name)}님</h3>
              <span class="rounded-full px-3 py-1 text-xs font-bold ${statusClass(r.status)}">${esc(normalizeStatus(r.status))}</span>
              ${t.reviewed?'<span class="rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-700">상담자 검토 완료</span>':t.aiGeneratedAt?'<span class="rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-700">검토 필요</span>':''}
            </div>
            <p class="mt-2 text-sm text-slate-500">${esc(programBaseName(r.program))} · ${esc(r.type||'')} · 전체 회기 ${sessions.length}건 · 검토 완료 ${reviewedCount}건</p>
            <p class="mt-1 text-xs text-slate-400">신청검사: ${requestedTests(r).map(shortTestName).join(', ')||'없음'}</p>
            ${t.aiGeneratedAt?`<p class="mt-2 text-[11px] font-bold text-purple-600">AI 초안 ${new Date(t.aiGeneratedAt).toLocaleString('ko-KR')} ${t.aiModel?`· ${esc(t.aiModel)}`:''}</p>`:''}
          </div>
          <div class="flex flex-wrap gap-2">
            <button onclick="generateTerminationSummary(${r.id})" ${state.terminationDraftLoading[r.id]?'disabled':''} class="rounded-xl bg-purple-600 px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50">${state.terminationDraftLoading[r.id]?'비교·분석 중...':t.aiGeneratedAt?'AI 다시 생성':'AI 종결평가 생성'}</button>
            <button onclick="printTerminationRecord(${r.id})" class="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-extrabold">PDF·인쇄</button>
          </div>
        </div>

        <div class="mt-5 grid grid-cols-1 gap-3 xl:grid-cols-2">
          <textarea id="term-reason-${r.id}" rows="3" placeholder="1. 종결 사유" class="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">${esc(t.reason||'')}</textarea>
          <textarea id="term-overview-${r.id}" rows="5" placeholder="2. 사례개요" class="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">${esc(t.caseOverview||'')}</textarea>
          <textarea id="term-process-${r.id}" rows="6" placeholder="3. 상담 진행과정" class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">${esc(t.counselingProcess||'')}</textarea>
          <textarea id="term-interventions-${r.id}" rows="6" placeholder="4. 주요 개입" class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">${esc(t.majorInterventions||'')}</textarea>
          <textarea id="term-goal-${r.id}" rows="6" placeholder="5. 상담목표 달성 평가" class="rounded-2xl border border-indigo-100 bg-indigo-50/40 px-4 py-3 text-sm">${esc(t.goalAchievement||'')}</textarea>
          <textarea id="term-function-${r.id}" rows="6" placeholder="6. 증상 및 기능 변화" class="rounded-2xl border border-emerald-100 bg-emerald-50/40 px-4 py-3 text-sm">${esc(t.symptomFunctionChange||'')}</textarea>
          <textarea id="term-evidence-${r.id}" rows="6" placeholder="7. 변화의 근거 · 내담자 진술, 행동, 기능, 회기기록 근거 구분" class="rounded-2xl border border-cyan-100 bg-cyan-50/40 px-4 py-3 text-sm">${esc(t.changeEvidence||'')}</textarea>
          <textarea id="term-comparison-${r.id}" rows="6" placeholder="8. 초기 상태와 현재 상태 비교 · 좋아진 점, 유지된 점, 새롭게 확인된 점" class="rounded-2xl border border-blue-100 bg-blue-50/40 px-4 py-3 text-sm">${esc(t.initialCurrentComparison||'')}</textarea>
          <textarea id="term-remaining-${r.id}" rows="5" placeholder="9. 남아 있는 어려움" class="rounded-2xl border border-amber-100 bg-amber-50/40 px-4 py-3 text-sm">${esc(t.remaining||'')}</textarea>
          <textarea id="term-relapse-${r.id}" rows="5" placeholder="10. 재발 위험 및 주의 신호" class="rounded-2xl border border-rose-100 bg-rose-50/40 px-4 py-3 text-sm">${esc(t.relapseRisk||'')}</textarea>
          <textarea id="term-protective-${r.id}" rows="5" placeholder="11. 보호요인과 회복자원" class="rounded-2xl border border-emerald-100 bg-emerald-50/40 px-4 py-3 text-sm">${esc(t.protectiveFactors||'')}</textarea>
          <textarea id="term-suitability-${r.id}" rows="5" placeholder="12. 종결 적절성 평가 · 적절, 조건부 적절, 추가 상담 권고 및 근거" class="rounded-2xl border border-violet-100 bg-violet-50/40 px-4 py-3 text-sm">${esc(t.terminationSuitability||'')}</textarea>
          <textarea id="term-recommendation-${r.id}" rows="5" placeholder="13. 향후 권고" class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">${esc(t.recommendation||'')}</textarea>
          <textarea id="term-followup-${r.id}" rows="5" placeholder="14. 사후관리 계획" class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">${esc(t.followUp||'')}</textarea>
          <textarea id="term-restart-${r.id}" rows="5" placeholder="15. 상담 재개 기준" class="rounded-2xl border border-rose-100 bg-rose-50/40 px-4 py-3 text-sm">${esc(t.restartCriteria||'')}</textarea>
          <textarea id="term-feedback-${r.id}" rows="5" placeholder="16. 내담자 종결 피드백 및 확인 질문" class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm">${esc(t.clientFeedback||'')}</textarea>
          <textarea id="term-opinion-${r.id}" rows="6" placeholder="17. 종결 소견" class="rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm xl:col-span-2">${esc(t.finalOpinion||'')}</textarea>
        </div>

        <div class="mt-5 rounded-[1.5rem] border border-emerald-100 bg-emerald-50/40 p-4">
          <p class="text-xs font-extrabold text-emerald-700">회복 나침반</p>
          <div class="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <textarea id="term-compass-understanding-${r.id}" rows="3" placeholder="상담을 통해 이해한 핵심" class="rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm">${esc(compass.todayUnderstanding||'')}</textarea>
            <textarea id="term-compass-strength-${r.id}" rows="3" placeholder="확인된 강점" class="rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm">${esc(compass.strength||'')}</textarea>
            <textarea id="term-compass-resource-${r.id}" rows="3" placeholder="회복자원" class="rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm">${esc(compass.recoveryResource||'')}</textarea>
            <textarea id="term-compass-action-${r.id}" rows="3" placeholder="이어갈 작은 행동" class="rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm">${esc(compass.smallAction||'')}</textarea>
            <textarea id="term-compass-signal-${r.id}" rows="3" placeholder="다시 도움을 요청할 신호" class="rounded-xl border border-emerald-100 bg-white px-3 py-3 text-sm md:col-span-2">${esc(compass.returnSignal||'')}</textarea>
          </div>
        </div>

        <button onclick="saveTerminationRecord(${r.id})" class="mt-4 w-full rounded-2xl bg-slate-900 py-3 text-sm font-extrabold text-white">사례종결평가 검토본 저장 및 종결 처리</button>
        <p class="mt-3 text-[10px] leading-relaxed text-slate-400">AI 초안은 상담자의 직접 평가를 대신하지 않습니다. 특히 위험도, 종결 적절성, 재상담 기준은 상담자가 확인한 뒤 저장하세요.</p>
      </section>`;
    }).join('')||empty('상담완료 또는 종결 상태의 사례가 없습니다.')}
  </div>`);
}

function monthKey(date){return String(date||'').slice(0,7)||'미정'}
function countBy(items,getKey){return items.reduce((acc,item)=>{const key=getKey(item)||'기타';acc[key]=(acc[key]||0)+1;return acc},{})}
function statBars(obj,maxItems=8){const rows=Object.entries(obj).sort((a,b)=>b[1]-a[1]).slice(0,maxItems),max=Math.max(1,...rows.map(x=>x[1]));return rows.length?`<div class="space-y-3">${rows.map(([k,v])=>`<div><div class="flex justify-between text-xs"><span class="font-bold text-slate-600">${esc(k)}</span><span class="font-extrabold">${v}건</span></div><div class="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-slate-900" style="width:${Math.max(5,Math.round(v/max*100))}%"></div></div></div>`).join('')}</div>`:'<p class="text-sm text-slate-400">집계할 데이터가 없습니다.</p>'}


/* V25: AI 사례관리 및 AI 임상지원 코드는 js/modules/clinical-workspace.js로 분리되었습니다. */

function allTerminationRecords(){
  return state.reservations.map(r=>({
    reservation:r,
    termination:getTerminationRecord(r.id)
  })).filter(item=>item.termination&&(item.termination.reviewed||item.termination.aiGeneratedAt));
}

function terminationSuitabilityGroup(value){
  const text=String(value||'');
  if(text.includes('조건부'))return '조건부 적절';
  if(text.includes('추가 상담')||text.includes('추가상담'))return '추가 상담 권고';
  if(text.includes('적절'))return '종결 적절';
  return '미분류';
}

function goalAchievementGroup(value){
  const text=String(value||'');
  if(text.includes('미달성'))return '미달성 포함';
  if(text.includes('부분 달성')||text.includes('부분달성'))return '부분 달성';
  if(text.includes('달성'))return '달성';
  if(text.includes('평가 불가')||text.includes('평가불가'))return '평가 불가';
  return '미분류';
}

function escapeCsv(value){
  const text=String(value??'').replace(/\r?\n/g,' ');
  return `"${text.replace(/"/g,'""')}"`;
}

function downloadOutcomeCsv(){
  const rows=allTerminationRecords();
  if(!rows.length){
    alert('내보낼 종결평가 데이터가 없습니다.');
    return;
  }

  const header=[
    '사례번호','프로그램','상담방식','예약일','상태',
    '종결적절성','목표달성분류','종결사유',
    '목표달성평가','증상및기능변화','남은어려움',
    '재발위험및주의신호','보호요인','사후관리','상담재개기준',
    '상담자검토여부','검토일시'
  ];

  const lines=[header.map(escapeCsv).join(',')];

  rows.forEach(({reservation:r,termination:t})=>{
    lines.push([
      caseIdFromReservation(r),
      programBaseName(r.program),
      counselingMethodKey(r.type),
      r.date||'',
      normalizeStatus(r.status),
      terminationSuitabilityGroup(t.terminationSuitability),
      goalAchievementGroup(t.goalAchievement),
      t.reason||'',
      t.goalAchievement||'',
      t.symptomFunctionChange||'',
      t.remaining||'',
      t.relapseRisk||'',
      t.protectiveFactors||'',
      t.followUp||'',
      t.restartCriteria||'',
      t.reviewed?'상담자 검토 완료':'AI 초안',
      t.reviewedAt||t.aiGeneratedAt||''
    ].map(escapeCsv).join(','));
  });

  const bom='\uFEFF';
  const blob=new Blob([bom+lines.join('\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=`modumam-counseling-outcomes-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  if(typeof appendAuditLog==='function'){
    appendAuditLog('통계 내보내기','상담성과 CSV',`${rows.length}건`);
  }
}
window.downloadOutcomeCsv=downloadOutcomeCsv;

function outcomeKeywordCounts(rows,field,keywords){
  const result={};
  keywords.forEach(keyword=>{result[keyword]=0});
  rows.forEach(({termination})=>{
    const text=String(termination?.[field]||'');
    keywords.forEach(keyword=>{
      if(text.includes(keyword))result[keyword]+=1;
    });
  });
  return result;
}

function reviewedTerminationRate(rows){
  if(!rows.length)return 0;
  return Math.round(rows.filter(({termination})=>termination.reviewed).length/rows.length*100);
}

function statisticsView(){
  const active=state.reservations.filter(r=>normalizeStatus(r.status)!=='예약취소');
  const total=active.length;
  const completed=active.filter(r=>['상담완료','종결'].includes(normalizeStatus(r.status))).length;
  const terminated=active.filter(r=>normalizeStatus(r.status)==='종결').length;
  const monthCounts=countBy(active,r=>monthKey(r.date));
  const programCounts=countBy(active,r=>programBaseName(r.program));
  const methodCounts=countBy(active,r=>counselingMethodKey(r.type));
  const testCounts={};
  active.forEach(r=>requestedTests(r).forEach(t=>{
    const key=shortTestName(t);
    testCounts[key]=(testCounts[key]||0)+1;
  }));

  const recentMonths=Object.entries(monthCounts)
    .sort((a,b)=>String(b[0]).localeCompare(String(a[0])))
    .slice(0,6)
    .reverse();

  const outcomeRows=allTerminationRecords();
  const reviewedCount=outcomeRows.filter(({termination})=>termination.reviewed).length;
  const reviewRate=reviewedTerminationRate(outcomeRows);
  const suitabilityCounts=countBy(outcomeRows,({termination})=>terminationSuitabilityGroup(termination.terminationSuitability));
  const goalCounts=countBy(outcomeRows,({termination})=>goalAchievementGroup(termination.goalAchievement));
  const outcomeProgramCounts=countBy(outcomeRows,({reservation})=>programBaseName(reservation.program));
  const outcomeMethodCounts=countBy(outcomeRows,({reservation})=>counselingMethodKey(reservation.type));

  const riskKeywords=outcomeKeywordCounts(
    outcomeRows,
    'relapseRisk',
    ['불안','우울','수면','관계','회피','스트레스','자해','자살','분노','과부하']
  );
  const resourceKeywords=outcomeKeywordCounts(
    outcomeRows,
    'protectiveFactors',
    ['가족','친구','배우자','부모','자녀','상담','운동','휴식','직장','지역사회']
  );

  const followUpCount=outcomeRows.filter(({termination})=>String(termination.followUp||'').trim()).length;
  const restartCriteriaCount=outcomeRows.filter(({termination})=>String(termination.restartCriteria||'').trim()).length;

  return layout(`<div class="space-y-8">
    <div class="flex flex-col gap-4 rounded-[2rem] bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 p-6 text-white shadow-xl sm:p-8 xl:flex-row xl:items-center xl:justify-between">
      <div>
        <p class="text-xs font-extrabold text-emerald-300">COUNSELING OUTCOMES DASHBOARD</p>
        <h2 class="mt-2 text-2xl font-extrabold">상담성과 통계</h2>
        <p class="mt-2 max-w-3xl text-sm leading-relaxed text-slate-300">예약·상담·심리검사 운영 현황과 상담자 검토가 완료된 종결평가를 함께 집계합니다. 성과자료는 사례 식별정보를 최소화하여 CSV로 내보낼 수 있습니다.</p>
      </div>
      <button onclick="downloadOutcomeCsv()" class="rounded-2xl bg-white px-5 py-3 text-sm font-extrabold text-slate-900">상담성과 CSV 내보내기</button>
    </div>

    <div class="grid grid-cols-2 gap-4 xl:grid-cols-6">
      ${card('전체 예약',total+'건','취소 제외','📅','blue')}
      ${card('상담 완료',completed+'건',total?Math.round(completed/total*100)+'%':'0%','✅','emerald')}
      ${card('종결 사례',terminated+'건','예약 상태 기준','🏁','orange')}
      ${card('종결평가',outcomeRows.length+'건','AI 초안 포함','🧭','purple')}
      ${card('검토 완료',reviewedCount+'건',reviewRate+'%','🔎','emerald')}
      ${card('사후관리 기록',followUpCount+'건',restartCriteriaCount+'건 재개기준','🌱','blue')}
    </div>

    <div class="grid grid-cols-1 gap-5 xl:grid-cols-2">
      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">최근 6개월 예약</h2>
        <p class="mt-1 text-xs text-slate-400">예약일 기준 월별 건수</p>
        <div class="mt-5 grid h-52 grid-cols-6 items-end gap-3">
          ${recentMonths.length?recentMonths.map(([month,value])=>{
            const max=Math.max(...recentMonths.map(item=>item[1]),1);
            return `<div class="flex h-full flex-col justify-end text-center">
              <p class="mb-2 text-xs font-extrabold">${value}</p>
              <div class="mx-auto w-full max-w-10 rounded-t-xl bg-emerald-500" style="height:${Math.max(12,Math.round(value/max*150))}px"></div>
              <p class="mt-2 text-[10px] text-slate-400">${esc(month)}</p>
            </div>`;
          }).join(''):'<p class="col-span-6 text-sm text-slate-400">예약 데이터가 없습니다.</p>'}
        </div>
      </section>

      <section class="rounded-[2rem] border border-emerald-100 bg-emerald-50/30 p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">종결 적절성 분포</h2>
        <p class="mt-1 text-xs text-slate-400">상담자 검토 전 AI 초안도 포함되므로 최종 판단 자료로 단독 사용하지 않습니다.</p>
        <div class="mt-5">${statBars(suitabilityCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-indigo-100 bg-indigo-50/30 p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">상담목표 달성 분포</h2>
        <p class="mt-1 text-xs text-slate-400">종결평가 문구에서 달성·부분 달성·미달성·평가 불가를 분류합니다.</p>
        <div class="mt-5">${statBars(goalCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">종결사례 프로그램별 분포</h2>
        <p class="mt-1 text-xs text-slate-400">종결평가가 생성된 사례 기준</p>
        <div class="mt-5">${statBars(outcomeProgramCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">종결사례 상담방식</h2>
        <p class="mt-1 text-xs text-slate-400">종결평가가 생성된 사례 기준</p>
        <div class="mt-5">${statBars(outcomeMethodCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-rose-100 bg-rose-50/30 p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">재발 위험·주의 신호 키워드</h2>
        <p class="mt-1 text-xs text-slate-400">종결평가의 재발 위험 및 주의 신호 문장에서 단순 출현 건수를 집계합니다.</p>
        <div class="mt-5">${statBars(riskKeywords,10)}</div>
      </section>

      <section class="rounded-[2rem] border border-cyan-100 bg-cyan-50/30 p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">보호요인·회복자원 키워드</h2>
        <p class="mt-1 text-xs text-slate-400">종결평가의 보호요인 문장에서 단순 출현 건수를 집계합니다.</p>
        <div class="mt-5">${statBars(resourceKeywords,10)}</div>
      </section>

      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">프로그램별 전체 이용</h2>
        <p class="mt-1 text-xs text-slate-400">취소 제외 전체 예약 기준</p>
        <div class="mt-5">${statBars(programCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">심리검사별 신청</h2>
        <p class="mt-1 text-xs text-slate-400">기본검사와 추가검사 포함</p>
        <div class="mt-5">${statBars(testCounts)}</div>
      </section>

      <section class="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-sm">
        <h2 class="text-lg font-extrabold">상담방식별 전체 이용</h2>
        <p class="mt-1 text-xs text-slate-400">장소 조율·찾아가는·화상·AI</p>
        <div class="mt-5">${statBars(methodCounts)}</div>
      </section>
    </div>

    <div class="rounded-[1.75rem] border border-amber-100 bg-amber-50 p-5 text-xs leading-relaxed text-amber-900">
      <strong>통계 해석 주의:</strong> 본 화면은 저장된 기록을 자동 집계한 운영 보조자료입니다. 키워드 출현과 AI 문구 분류는 임상적 효과크기나 치료 효과를 의미하지 않으며, 상담자 검토 완료 자료를 우선하여 해석해야 합니다.
    </div>
  </div>`);
}
function toggleOperatingMethod(method,checked){
  const settings=getOperatingSettings();
  const set=new Set(settings.enabledMethods||[]);
  checked?set.add(method):set.delete(method);
  settings.enabledMethods=[...set];
  save('modumam_operating_settings',settings);refreshOperatingSettings();render();
}
function collectProgramTests(id){return String(document.getElementById(id)?.value||'').split(',').map(v=>v.trim()).filter(Boolean)}
function saveOperatingSettings(){
  const settings={
    ...getOperatingSettings(),
    centerName:document.getElementById('setting-center-name').value.trim()||DEFAULT_OPERATING_SETTINGS.centerName,
    counselorName:document.getElementById('setting-counselor-name').value.trim(),
    contactMessage:document.getElementById('setting-contact-message').value.trim(),
    openTime:document.getElementById('setting-open-time').value||'09:00',
    closeTime:document.getElementById('setting-close-time').value||'18:00',
    intervalMinutes:Number(document.getElementById('setting-interval').value)||30,
    autoRules:document.getElementById('setting-auto-rules').checked,
    aiApprovalRequiresReport:document.getElementById('setting-ai-report').checked,
    programDefaultTests:{
      '개인 마음이음':collectProgramTests('setting-tests-personal'),
      '부부 마음이음':collectProgramTests('setting-tests-couple'),
      '부모-자녀 마음이음':collectProgramTests('setting-tests-parent')
    }
  };
  const start=Number(settings.openTime.replace(':','')),end=Number(settings.closeTime.replace(':',''));
  if(start>end){alert('운영 종료시간은 시작시간보다 늦어야 합니다.');return}
  if(!settings.enabledMethods.length){alert('상담방식을 한 가지 이상 활성화해 주세요.');return}
  save('modumam_operating_settings',settings);refreshOperatingSettings();alert('운영 설정을 저장했습니다. 회원 예약 화면에는 새로고침 후 반영됩니다.');render();
}

function collectBackupItems(){
  const items={};
  for(let i=0;i<localStorage.length;i++){
    const key=localStorage.key(i);
    if(key&&key.startsWith('modumam_')) items[key]=localStorage.getItem(key);
  }
  return items;
}
function backupSummary(items=collectBackupItems()){
  const keys=Object.keys(items);
  const bytes=keys.reduce((sum,key)=>sum+key.length+String(items[key]||'').length,0);
  return {count:keys.length,bytes,labels:{
    reservations:keys.filter(k=>k==='modumam_reservations').length,
    reports:keys.filter(k=>k==='modumam_reports').length,
    uploads:keys.filter(k=>k==='modumam_test_result_uploads').length,
    caseFiles:keys.filter(k=>k.startsWith('modumam_case_')).length,
    notes:keys.filter(k=>k.startsWith('modumam_counseling_notes_')).length
  }};
}
function downloadOperatingBackup(){
  const items=collectBackupItems();
  const payload={
    schema:'modumam-counseling-center-backup',
    version:1,
    exportedAt:new Date().toISOString(),
    origin:location.origin,
    summary:backupSummary(items),
    items
  };
  const stamp=new Date().toISOString().replace(/[:.]/g,'-');
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=`modumam-backup-${stamp}.json`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  localStorage.setItem('modumam_last_backup_at',new Date().toISOString());
  appendAuditLog('백업','전체 데이터',`${payload.summary.count}개 저장항목`);
  alert(`백업 파일을 만들었습니다.\n저장항목 ${payload.summary.count}개`);
  render();
}
function openBackupRestore(){const el=document.getElementById('backup-restore-file');if(el)el.click()}
async function restoreOperatingBackup(input){
  const file=input&&input.files&&input.files[0];if(!file)return;
  if(file.size>25*1024*1024){alert('백업 파일은 25MB 이하만 복원할 수 있습니다.');input.value='';return}
  try{
    const payload=JSON.parse(await file.text());
    if(!payload||payload.schema!=='modumam-counseling-center-backup'||!payload.items||typeof payload.items!=='object') throw new Error('지원하지 않는 백업 형식입니다.');
    const entries=Object.entries(payload.items).filter(([key,value])=>key.startsWith('modumam_')&&typeof value==='string');
    if(!entries.length) throw new Error('복원할 상담운영 데이터가 없습니다.');
    const mode=(document.getElementById('backup-restore-mode')||{}).value||'merge';
    const message=mode==='replace'
      ? `현재 상담운영 데이터를 지우고 백업 ${entries.length}개 항목으로 교체합니다. 계속할까요?`
      : `백업 ${entries.length}개 항목을 현재 데이터에 병합합니다. 같은 항목은 백업 내용으로 바뀝니다. 계속할까요?`;
    if(!confirm(message)){input.value='';return}
    if(mode==='replace'){
      const remove=[];for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);if(key&&key.startsWith('modumam_'))remove.push(key)}
      remove.forEach(key=>localStorage.removeItem(key));
    }
    entries.forEach(([key,value])=>localStorage.setItem(key,value));
    appendAuditLog('복원','전체 데이터',`${mode==='replace'?'교체':'병합'} · ${entries.length}개 항목 · ${file.name}`);
    alert('백업 복원이 완료되었습니다. 화면을 다시 불러옵니다.');
    location.reload();
  }catch(error){alert(`백업 복원에 실패했습니다.\n${error.message||'파일을 확인해 주세요.'}`)}finally{input.value=''}
}
function clearAuditLog(){if(!confirm('관리자 변경기록을 모두 삭제할까요? 상담·예약 데이터는 삭제되지 않습니다.'))return;localStorage.removeItem('modumam_admin_audit_log');appendAuditLog('초기화','관리자 변경기록');render()}
function auditLogView(limit=30){
  const logs=load('modumam_admin_audit_log',[]).slice(0,limit);
  if(!logs.length)return '<p class="text-sm text-slate-400">아직 저장된 관리자 변경기록이 없습니다.</p>';
  return `<div class="max-h-96 space-y-2 overflow-y-auto pr-1">${logs.map(log=>`<div class="rounded-2xl border border-slate-100 bg-slate-50 p-3"><div class="flex flex-wrap items-center justify-between gap-2"><p class="text-xs font-extrabold text-slate-700">${esc(log.action)} · ${esc(log.key)}</p><p class="text-[10px] text-slate-400">${esc(new Date(log.at).toLocaleString('ko-KR'))}</p></div>${log.detail?`<p class="mt-1 text-[11px] text-slate-500">${esc(log.detail)}</p>`:''}</div>`).join('')}</div>`;
}

function resetOperatingSettings(){if(!confirm('운영 설정을 기본값으로 되돌릴까요?'))return;save('modumam_operating_settings',DEFAULT_OPERATING_SETTINGS);refreshOperatingSettings();render()}
