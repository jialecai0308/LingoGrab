(function(root){
 const VERDICTS={both_acceptable:'AI认为这个表达在这里也成立',target_preferred:'这句话更适合原来的表达',not_acceptable:'这个表达还需要调整',needs_context:'还需要一点语境才能判断'};
 const active=new WeakMap();
 function open({current,value,box,button,ask,submit,confirm,skip,isCurrent=()=>true}){
  if(!box||!value)return;
  const token={};active.set(box,token);box.hidden=false;box.replaceChildren();delete box.dataset.feedback;
  if(button)button.setAttribute('aria-expanded','true');
  const status=document.createElement('p');status.setAttribute('role','status');box.append(status);
  const actions=document.createElement('div');actions.className='review-actions';box.append(actions);
  let review=null,submitted=false,confirmed=false,learnerChoice='';
  const alive=()=>box.isConnected&&!box.hidden&&active.get(box)===token&&isCurrent(confirmed);
  function add(label,handler,primary=false){const b=document.createElement('button');b.type='button';b.className='review-action'+(primary?' primary':'');b.textContent=label;b.onclick=handler;actions.append(b);return b}
  function close(){box.hidden=true;if(button){button.disabled=false;button.setAttribute('aria-expanded','false')}document.querySelector('#answer')?.focus({preventScroll:true})}
  async function saveAppeal(note=''){
   const meta={source:'lingograb_web',brand:'lingograb',category:'answer_appeal',area:'answer_feedback',cardId:current.c.id,deckId:current.d.id,contentVersion:current.c.contentVersion,cloze:current.c.cloze,target:current.c.target,translation:current.c.translation||'',userAnswer:value,aiVerdict:review?.verdict||'unavailable',aiReason:review?.reason||'',learnerChoice};
   try{return await submit({content:`题卡答案异议\n我的表达：${value}\n本题目标：${current.c.target}${note?'\n补充：'+note:''}`,meta})}catch{return {ok:false}}
  }
  function report(){
   if(submitted)return;actions.replaceChildren();box.querySelector('textarea')?.remove();box.dataset.phase='report';
   const note=document.createElement('textarea');note.setAttribute('aria-label','补充说明（选填）');note.placeholder='想补充什么？（选填）';actions.before(note);
   status.textContent='将附上题目和本次答案。';status.className='review-privacy';
   const send=add('发送反馈',async()=>{
    if(note.value.length>400){status.textContent='补充内容最多400字';return}
    send.disabled=true;status.textContent='正在发送…';const result=await saveAppeal(note.value);if(!alive())return;
    if(result.ok){submitted=true;box.dataset.feedback='submitted';status.textContent='反馈已发送';note.remove();actions.replaceChildren();add('继续作答',close,true);if(skip)add('跳过',skip)}else{status.textContent='没能发送，请重试';send.disabled=false}
   },true);add('取消',close);note.focus({preventScroll:true});note.scrollIntoView({block:'center',behavior:'instant'});
  }
  async function accept(keep){
   if(!alive()||confirmed)return;confirmed=true;learnerChoice=keep?'keep':'pause';actions.replaceChildren();box.querySelector('.review-keep')?.remove();box.dataset.phase='accepted';confirm(keep);status.textContent='正在反馈…';
   async function send(){const result=await saveAppeal();if(!alive())return;if(result.ok){submitted=true;box.dataset.feedback='submitted';box.hidden=true;if(button)button.setAttribute('aria-expanded','false')}else{status.textContent='反馈未发出';actions.replaceChildren();const retry=add('重试',()=>{retry.disabled=true;send()},true)}}await send();
  }
  async function run(){
   actions.replaceChildren();status.className='';status.textContent='正在核对…';box.dataset.phase='loading';if(button)button.disabled=true;
   try{
    const response=await ask({task:'review_answer',language:current.d.lang,userAnswer:value,card:{cloze:current.c.cloze,target:current.c.target,translation:current.c.translation||''}});
    if(!alive())return;const parsed=JSON.parse(response.content);if(!VERDICTS[parsed.verdict]||typeof parsed.reason!=='string'||!parsed.reason.trim()||parsed.reason.length>400)throw Error('invalid_review');
    review=parsed;box.dataset.phase='reviewed';status.textContent=`AI 认为：${review.reason}`;
    if(review.verdict==='both_acceptable'){
     const label=document.createElement('label');label.className='review-keep';const keep=document.createElement('input');keep.type='checkbox';keep.checked=true;label.append(keep,document.createTextNode('以后还练原表达'));actions.append(label);add('本次算对',()=>accept(keep.checked),true);
    }else{add('反馈这道题',report,true);if(skip)add('跳过',skip)}
   }catch{if(alive()){box.dataset.phase='unavailable';status.textContent='暂时无法核对';add('重试',run,true);add('反馈这道题',report);if(skip)add('跳过',skip)}}finally{if(button?.isConnected&&active.get(box)===token)button.disabled=confirmed}
  }
  run();
 }
 root.LingoGrabAnswerReview={open};
})(typeof globalThis!=='undefined'?globalThis:window);
