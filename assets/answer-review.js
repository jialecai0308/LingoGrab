(function(root){
 const VERDICTS={both_acceptable:'这个表达在当前语境也可以成立',target_preferred:'本题更适合目标表达',not_acceptable:'当前表达仍需调整',needs_context:'还需要更多语境才能判断'};
 function open({current,value,box,button,ask,submit,confirm,skip,isCurrent=()=>true}){
  if(!box||!value)return;
  box.hidden=false;box.replaceChildren();
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='正在独立核对这两个表达…';box.append(status);
  if(button)button.disabled=true;
  let review=null,submitted=false,confirmed=false,learnerChoice='';
  const alive=()=>box.isConnected&&isCurrent(confirmed);
  const actions=document.createElement('div');actions.className='review-actions';box.append(actions);
  function add(label,handler,primary=false){const b=document.createElement('button');b.type='button';b.className='btn '+(primary?'dark':'ghost');b.textContent=label;b.onclick=handler;actions.append(b);return b}
  async function saveAppeal(note=''){
   const meta={source:'lingograb_web',brand:'lingograb',category:'answer_appeal',area:'answer_feedback',cardId:current.c.id,deckId:current.d.id,contentVersion:current.c.contentVersion,cloze:current.c.cloze,target:current.c.target,translation:current.c.translation||'',userAnswer:value,aiVerdict:review?.verdict||'unavailable',aiReason:review?.reason||'',learnerChoice};
   try{return await submit({content:`题卡答案异议\n我的表达：${value}\n本题目标：${current.c.target}${note?'\n补充：'+note:''}`,meta})}catch{return {ok:false}}
  }
  function report(){
   if(submitted)return;
   actions.replaceChildren();
   const note=document.createElement('textarea');note.setAttribute('aria-label','补充说明（选填）');note.placeholder='补充说明（选填）';actions.before(note);
   const send=add('提交异议',async()=>{
    if(note.value.length>400){status.textContent='补充说明最多400字，请调整后再提交。';return}
    send.disabled=true;status.textContent='正在提交…';
    const result=await saveAppeal(note.value);
    if(!alive())return;
    if(result.ok){submitted=true;status.textContent='异议已提交，公共题库会在审核后修订。';send.disabled=true;note.disabled=true}else{status.textContent='提交失败，说明已保留，请重试。';send.disabled=false}
   },true);
   if(skip)add('先跳过',skip);
   status.textContent='将提交题目、版本和本次答案，补充说明可留空。';
  }
  ask({task:'review_answer',language:current.d.lang,userAnswer:value,card:{cloze:current.c.cloze,target:current.c.target,translation:current.c.translation||''}}).then(response=>{
   if(!alive()){if(box.isConnected)box.hidden=true;return}
   const parsed=JSON.parse(response.content);
   if(!VERDICTS[parsed.verdict]||typeof parsed.reason!=='string'||!parsed.reason.trim()||parsed.reason.length>400)throw Error('invalid_review');
   review=parsed;status.textContent=`AI复核建议：${VERDICTS[review.verdict]}。${review.reason}`;
   if(review.verdict==='both_acceptable'){
    const question=document.createElement('p');question.textContent='按可接受表达记录，只调整你的练习。异议将提交核对，还练原用法吗？';actions.before(question);
    const accept=async keep=>{
     if(!alive()||confirmed)return;
     confirmed=true;learnerChoice=keep?'keep':'pause';actions.replaceChildren();confirm(keep);
     const prefix=keep?'已保留原卡。':'已暂停此卡，记录保留，可在设置恢复。';question.textContent=prefix+'正在提交异议…';
     const result=await saveAppeal();if(!alive())return;
     if(result.ok){submitted=true;question.textContent=prefix+'异议已提交。'}else{question.textContent=prefix+'异议提交失败，选择已保存。';const retry=add('重试提交异议',async()=>{retry.disabled=true;const result=await saveAppeal();if(!alive())return;if(result.ok){submitted=true;question.textContent=prefix+'异议已提交。';retry.remove()}else retry.disabled=false})}
    };
    add('保留原用法',()=>accept(true),true);add('暂不复习',()=>accept(false));
   }else{add('仍有异议',report);if(skip)add('先跳过',skip);}
  }).catch(()=>{if(alive()){status.textContent='暂时无法复核，原答案和练习进度已保留。';add('提交人工核对',report);if(skip)add('先跳过',skip)}}).finally(()=>{if(button?.isConnected)button.disabled=confirmed});
 }
 root.LingoGrabAnswerReview={open};
})(typeof globalThis!=='undefined'?globalThis:window);
