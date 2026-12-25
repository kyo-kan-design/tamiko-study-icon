
(() => {
  const DAYS=['月','火','水','木','金','土','日'];
  let data=null, selected=null, busy=false;
  let progressData=null, progressSubject='すべて', progressLoading=false;
  const $=id=>document.getElementById(id);

  let toastTimer=null;
  const pendingTasks=new Set(),pendingProgress=new Set();
  let queue=Promise.resolve();
  function showLogin(){
    $('app').hidden=true;$('loginPanel').hidden=false;
    $('reward').hidden=true;$('resetConfirm').hidden=true;
  }
  async function api(action,arg){
    const r=await fetch('/api/study',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,arg}),cache:'no-store'});
    const result=await r.json();
    if(!r.ok){if(r.status===401&&action!=='login')showLogin();throw new Error(result.error||'通信に失敗しました');}
    return result;
  }
  function runner(ok=()=>{},bad=()=>{}){
    const proxy={withSuccessHandler:f=>runner(f,bad),withFailureHandler:f=>runner(ok,f)};
    for(const action of ['getAppData','getProgressData','setTaskDone','setProgressDone','setTestMode','completeRequiredForDay','resetDay']){
      proxy[action]=arg=>{
        if(action==='setTestMode')arg={enabled:arg,weekKey:data?.weekKey};
        if(action==='completeRequiredForDay'||action==='resetDay')arg={day:arg,weekKey:data?.weekKey};
        if(action==='setTaskDone')arg={id:arg.id,done:arg.done,weekKey:data?.weekKey};
        const work=queue.then(()=>api(action,arg));queue=work.catch(()=>{});
        work.then(ok,bad);
      };
    }
    return proxy;
  }
  const rpc={get run(){return runner();}};
  $('loginForm').addEventListener('submit',async e=>{
    e.preventDefault();$('loginButton').disabled=true;$('loginError').textContent='';
    try{await api('login',{password:$('password').value});location.reload();}
    catch(err){$('loginError').textContent=err.message;$('loginButton').disabled=false;}
  });
  $('logout').addEventListener('click',async()=>{
    try{await queue;await api('logout');location.reload();}catch(err){fail(err);}
  });
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});


  function toast(message, isError=false){
    const t=$('saveToast');
    t.textContent=message;
    t.classList.toggle('error',!!isError);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>t.classList.remove('show'),1100);
  }

  function recalcLocalStats(changedDay){
    const old=data.dayStats;
    const stats={};
    DAYS.forEach(day=>{
      stats[day]={day,requiredTotal:0,requiredDone:0,remainingMinutes:0,percent:0,star:false};
    });

    data.tasks.forEach(t=>{
      if(!stats[t.day]) return;
      if(t.effectivePriority!=='必須' && t.effectivePriority!=='テスト') return;
      const s=stats[t.day];
      s.requiredTotal++;
      if(t.done) s.requiredDone++;
      else s.remainingMinutes+=Number(t.minutes)||0;
    });

    DAYS.forEach(day=>{
      const s=stats[day];
      s.percent=s.requiredTotal?Math.round(s.requiredDone/s.requiredTotal*100):0;
      s.star=s.requiredTotal>0 && s.requiredDone===s.requiredTotal;
    });

    DAYS.forEach((day,i)=>{if(day!==changedDay&&i<DAYS.indexOf(data.todayDay)&&old[day]?.star)stats[day].star=true;});
    data.dayStats=stats;
    data.starCount=DAYS.filter(day=>stats[day].star).length;

    let idx=DAYS.indexOf(data.todayDay);
    if(idx>=0 && !stats[DAYS[idx]].star) idx--;
    let streak=0;
    let i=idx;
    for(;i>=0;i--){
      if(stats[DAYS[i]].star) streak++;
      else break;
    }
    data.streak=streak+(i<0?(data.previousWeekStreak||0):0);
    data.todayRemainingMinutes=stats[data.todayDay] ? stats[data.todayDay].remainingMinutes : 0;
  }

  function daySummary(day){
    const s=data.dayStats[day];
    return {
      day:day,
      star:!!s.star,
      requiredDone:s.requiredDone,
      requiredTotal:s.requiredTotal,
      remainingMinutes:s.remainingMinutes,
      percent:s.percent
    };
  }


  function setBusy(v){
    busy=v;
    $('testMode').disabled=v||!data;
    $('complete').disabled=v||!data;
    $('reset').disabled=v||!data;
    document.querySelectorAll('.day').forEach(n=>n.disabled=v);if(data)renderTasks();
  }

  function fail(err){
    $('error').hidden=false;
    $('error').textContent=err&&err.message?err.message:String(err);
    $('loading').hidden=true;
    setBusy(false);
  }

  function init(next, rewardCheck=false){
    const before=data;
    data=next;
    selected=(before&&before.weekKey===data.weekKey?selected:null)||data.todayDay||'月';
    $('week').textContent=data.weekLabel+'（月曜に自動で新しい週になります）';
    $('testMode').checked=!!data.testMode;
    $('loading').hidden=true;
    $('error').hidden=true;
    render();
    setBusy(false);

    if(rewardCheck && before){
      const b=before.dayStats&&before.dayStats[selected];
      const a=data.dayStats&&data.dayStats[selected];

      const beforeDayTasks=before.tasks.filter(t=>t.day===selected);
      const afterDayTasks=data.tasks.filter(t=>t.day===selected);
      const beforeAll=beforeDayTasks.length>0 && beforeDayTasks.every(t=>!!t.done);
      const afterAll=afterDayTasks.length>0 && afterDayTasks.every(t=>!!t.done);

      if(afterAll && !beforeAll){
        showReward(selected,'perfect');
      }else if(a&&a.star&&(!b||!b.star)){
        showReward(selected,'required');
      }
    }
  }

  function render(){
    renderDays(); renderStars(); renderTasks(); renderProgress(); renderDayStat();
  }

  function renderDays(){
    const w=$('days'); w.innerHTML='';
    DAYS.forEach(day=>{
      const b=document.createElement('button');
      b.type='button';
      b.className='day'+(day===selected?' active':'')+(data.dayStats[day].star?' earned':'');
      b.textContent=day;
      b.addEventListener('click',()=>{selected=day;render()});
      w.appendChild(b);
    });
  }

  function starDateLabel(day){
    if(!data || !data.weekKey) return '';
    const parts=String(data.weekKey).split('-').map(Number);
    if(parts.length!==3 || parts.some(Number.isNaN)) return '';

    const idx=DAYS.indexOf(day);
    if(idx<0) return '';

    // Date-only calculation in UTC to avoid timezone shifts.
    const dt=new Date(Date.UTC(parts[0],parts[1]-1,parts[2]+idx));
    return (dt.getUTCMonth()+1)+'/'+dt.getUTCDate();
  }

  function renderStars(){
    const w=$('stars'); w.innerHTML='';
    DAYS.forEach(day=>{
      const d=document.createElement('div');
      d.className='star'+(data.dayStats[day].star?' earned':'')+(day===data.todayDay?' today':'');
      d.innerHTML='<div class="icon">⭐</div><small>'+day+'<span class="star-date">'+starDateLabel(day)+'</span></small>';
      w.appendChild(d);
    });
  }

  function simpleActivityLabel(text){
    const source=String(text||'');
    const labels=[];
    if(source.includes('SAPIX')) labels.push('SAPIX');
    if(source.includes('ピアノ')) labels.push('ピアノ');
    if(source.includes('合気道')) labels.push('合気道');
    return labels.join('・');
  }

  function isAllComplete(day){
    const dayTasks=data.tasks.filter(t=>t.day===day);
    return dayTasks.length>0 && dayTasks.every(t=>!!t.done);
  }

  function isHabitTask(t){
    return t.effectivePriority==='習慣' || t.timeBand==='毎日の習慣' || t.subject==='ピアノ';
  }

  function visibleTasks(){
    const req=$('requiredOnly').checked;
    return data.tasks.filter(t=>{
      if(t.day!==selected) return false;
      // 毎日の習慣は「必須だけ表示」でも独立して表示する
      if(isHabitTask(t)) return true;
      return !req || t.effectivePriority==='必須' || t.effectivePriority==='テスト';
    });
  }

  function makeTaskRow(t){
    const row=document.createElement('label');
    row.className='task'+(t.done?' done':'')+(isHabitTask(t)?' habit':'');

    const c=document.createElement('input');
    c.type='checkbox'; c.className='task-check'; c.checked=!!t.done; c.disabled=busy||pendingTasks.has(t.id);
    c.addEventListener('change',()=>{
      const val=c.checked;
      if(pendingTasks.has(t.id))return;
      pendingTasks.add(t.id);c.disabled=true;
      const beforeStar=!!(data.dayStats[t.day] && data.dayStats[t.day].star);
      const beforeAll=isAllComplete(t.day);

      // 画面は待たずに即時反映
      t.done=val;
      row.classList.toggle('done',val);
      recalcLocalStats(t.day);
      renderProgress();
      renderDayStat();
      renderDays();
      renderStars();

      const afterStar=!!(data.dayStats[t.day] && data.dayStats[t.day].star);
      const afterAll=isAllComplete(t.day);

      // 勉強の必須完了＝⭐、余裕・習慣まで全部完了＝🏆
      const rewardLevel=afterAll&&!beforeAll?'perfect':afterStar&&!beforeStar?'required':null;

      toast('保存中…');

      const payload={
        id:t.id,
        done:val,
        day:t.day,
        subject:t.subject,
        name:t.name,
        priority:t.effectivePriority,
        daySummary:daySummary(t.day)
      };

      // 保存はバックグラウンド。画面操作は止めない。
      rpc.run
        .withSuccessHandler(()=>{pendingTasks.delete(t.id);renderTasks();toast('✓ 保存済み');if(rewardLevel)showReward(t.day,rewardLevel);})
        .withFailureHandler(err=>{
          // 保存失敗時だけ元に戻す
          pendingTasks.delete(t.id);
          t.done=!val;
          c.checked=!val;
          row.classList.toggle('done',!val);
          recalcLocalStats(t.day);
          renderProgress();
          renderDayStat();
          renderDays();
          renderStars();
          renderTasks();
          toast('保存できませんでした',true);
          $('error').hidden=false;
          $('error').textContent=err&&err.message?err.message:String(err);
        })
        .setTaskDone(payload);
    });

    const main=document.createElement('div');
    const subjectLabel=isHabitTask(t) && t.subject==='ピアノ' ? '🎹 ピアノ' : t.subject;
    main.innerHTML='<div class="tags"><span class="subject '+escapeHtml(t.subject)+'">'+escapeHtml(subjectLabel)+'</span><span class="priority '+escapeHtml(t.effectivePriority)+'">'+escapeHtml(t.effectivePriority)+'</span></div><div class="name">'+escapeHtml(t.name)+'</div>';
    if(data.testMode&&t.testReplacement&&t.name!==t.originalName){
      const o=document.createElement('div'); o.className='original'; o.textContent='通常：'+t.originalName; main.appendChild(o);
    }

    const min=document.createElement('div'); min.className='minutes'; min.textContent=t.minutes+'分';
    row.append(c,main,min);
    return row;
  }

  function renderTasks(){
    const list=$('tasks'); list.innerHTML='';
    const all=data.tasks.filter(t=>t.day===selected);
    const activity=simpleActivityLabel(all.map(t=>t.activity).join('・'));
    $('meta').textContent='今日の予定：'+(activity||'なし');

    const visible=visibleTasks();
    const habits=visible.filter(isHabitTask);
    const studies=visible.filter(t=>!isHabitTask(t));

    // ピアノなどの習慣は、勉強とは分けて一番上に表示
    if(habits.length){
      const title=document.createElement('div');
      title.className='section habit-title';
      title.textContent='毎日の習慣';
      list.appendChild(title);
      habits.forEach(t=>list.appendChild(makeTaskRow(t)));
    }

    let band='';
    studies.forEach(t=>{
      if(t.timeBand!==band){
        band=t.timeBand;
        const s=document.createElement('div');
        s.className='section';
        s.textContent=band;
        list.appendChild(s);
      }
      list.appendChild(makeTaskRow(t));
    });
  }

  function renderProgress(){
    const req=data.tasks.filter(t=>t.effectivePriority==='必須'||t.effectivePriority==='テスト');
    const done=req.filter(t=>t.done).length;
    const math=req.filter(t=>t.subject==='算数');
    const mathDone=math.filter(t=>t.done).length;
    const p=req.length?Math.round(done/req.length*100):0;
    const mp=math.length?Math.round(mathDone/math.length*100):0;

    $('overall').textContent=p+'%';
    $('overallSub').textContent=done+' / '+req.length+' 完了';
    $('math').textContent=mp+'%';
    $('mathSub').textContent=mathDone+' / '+math.length+' 完了';
    $('remaining').textContent=data.todayRemainingMinutes===0?'完了！':'あと'+data.todayRemainingMinutes+'分';
    $('streak').textContent=data.streak+'日';
    $('bar').style.width=p+'%';
  }

  function renderDayStat(){
    const s=data.dayStats[selected], b=$('daystat');
    b.hidden=false;
    if(isAllComplete(selected)){
      const total=data.tasks.filter(t=>t.day===selected).length;
      b.innerHTML='<strong>🏆 '+selected+'曜日 PERFECT!</strong><span>今日の予定 '+total+' / '+total+' 完了</span>';
    }else if(s.star){
      b.innerHTML='<strong>⭐ '+selected+'曜日 CLEAR!</strong><span>必須 '+s.requiredDone+' / '+s.requiredTotal+' 完了</span>';
    }else{
      b.innerHTML='<strong>'+selected+'曜日：あと '+s.remainingMinutes+'分</strong><span>必須 '+s.requiredDone+' / '+s.requiredTotal+' 完了</span>';
    }
  }

  function showReward(day, level='required'){
    const perfect=level==='perfect';

    if(perfect){
      document.querySelector('.reward-icon').textContent='🏆';
      $('rewardTitle').textContent='PERFECT DAY！';
      $('rewardText').textContent=
        day+'曜日の予定をぜんぶ完了！ ⭐に加えてパーフェクト達成です。'+
        (data.streak>=2?' 🔥 '+data.streak+'日連続クリア！':'');
    }else{
      document.querySelector('.reward-icon').textContent='⭐';
      $('rewardTitle').textContent=day+'曜日の必須ミッション COMPLETE！';
      $('rewardText').textContent=
        'スターを1個GET！ 今週 '+data.starCount+'個目。'+
        (data.streak>=2?' 🔥 '+data.streak+'日連続クリア！':'');
    }

    if(day===data.todayDay&&data.dayStats[day].star&&([5,10,20,30,50].includes(data.streak)||(data.streak>50&&data.streak%25===0))) {
      $('rewardText').textContent+=' 🎉 '+data.streak+'日達成、おめでとう！';
    }
    $('reward').hidden=false;
    confetti(perfect ? 135 : 90);
  }

  function confetti(total=90){
    const reduceMotion = window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // 「視差効果を減らす」がONでも、お祝い自体は必ず見えるように
    // reward-burst（🎉✨🎊）は常時表示する。
    if(reduceMotion) return;

    const colors=['#f0b429','#4c6f91','#e48aa7','#71a87b','#e39c55','#8d79b8','#45a3d6'];
    for(let i=0;i<total;i++){
      const p=document.createElement('span');
      p.className='confetti';
      p.style.background=colors[Math.floor(Math.random()*colors.length)];
      p.style.width=(7+Math.random()*6)+'px';
      p.style.height=(10+Math.random()*10)+'px';
      p.style.borderRadius=Math.random()>.55?'50%':'2px';
      document.body.appendChild(p);

      const startX = window.innerWidth * (0.18 + Math.random()*0.64);
      const startY = window.innerHeight * (0.18 + Math.random()*0.12);
      const burstX = (Math.random()-.5) * 360;
      const endX = burstX + (Math.random()-.5) * 180;
      const endY = window.innerHeight + 120;
      const rotate = 540 + Math.random()*900;
      const duration = 1800 + Math.random()*1500;
      const delay = Math.random()*180;

      p.style.transform='translate('+startX+'px,'+startY+'px)';

      if(typeof p.animate === 'function'){
        const anim=p.animate([
          {transform:'translate('+startX+'px,'+startY+'px) rotate(0deg)',opacity:0},
          {transform:'translate('+(startX+burstX)+'px,'+(startY-80-Math.random()*100)+'px) rotate('+(rotate*.35)+'deg)',opacity:1,offset:.22},
          {transform:'translate('+(startX+endX)+'px,'+endY+'px) rotate('+rotate+'deg)',opacity:.9}
        ],{
          duration:duration,
          delay:delay,
          easing:'cubic-bezier(.15,.65,.3,1)',
          fill:'forwards'
        });
        anim.onfinish=()=>p.remove();
      }else{
        // 古いブラウザ用の最低限フォールバック
        p.style.transition='transform 2.6s ease-out, opacity 2.6s ease-out';
        requestAnimationFrame(()=>{
          requestAnimationFrame(()=>{
            p.style.transform='translate('+(startX+endX)+'px,'+endY+'px) rotate('+rotate+'deg)';
            p.style.opacity='.2';
          });
        });
        setTimeout(()=>p.remove(),3000);
      }
    }
  }


  function setPage(page){
    const daily=page==='daily';
    $('dailyPage').hidden=!daily;
    $('progressPage').hidden=daily;
    $('dailyTab').classList.toggle('active',daily);
    $('progressTab').classList.toggle('active',!daily);
    $('week').hidden=!daily;

    if(!daily){
      loadProgress();
    }
  }

  function loadProgress(force=false){
    if(progressLoading) return;
    if(progressData && !force){
      renderProgressPage();
      return;
    }

    progressLoading=true;
    $('progressLoading').hidden=false;
    $('progressEmpty').hidden=true;

    rpc.run
      .withSuccessHandler(next=>{
        progressLoading=false;
        $('progressLoading').hidden=true;
        progressData=next||{items:[]};
        renderProgressPage();
      })
      .withFailureHandler(err=>{
        progressLoading=false;
        $('progressLoading').hidden=true;
        toast('教材進度を読み込めませんでした',true);
        $('error').hidden=false;
        $('error').textContent=err&&err.message?err.message:String(err);
      })
      .getProgressData();
  }

  function renderProgressPage(){
    if(!progressData) return;
    const items=progressData.items||[];
    renderProgressSummaryBox(items);
    renderProgressSubjectTabs(items);

    const filtered=progressSubject==='すべて'
      ? items
      : items.filter(x=>x.subject===progressSubject);

    $('progressEmpty').hidden=items.length!==0;
    $('progressList').innerHTML='';
    if(!filtered.length) return;

    const subjects=[...new Set(filtered.map(x=>x.subject))];
    subjects.forEach(subject=>{
      const subjectItems=filtered.filter(x=>x.subject===subject);
      const done=subjectItems.filter(x=>x.done).length;

      const sh=document.createElement('div');
      sh.className='subject-progress';
      sh.innerHTML='<h3>'+escapeHtml(subject)+'</h3><span>'+done+' / '+subjectItems.length+' 完了</span>';
      $('progressList').appendChild(sh);

      const textbooks=[...new Set(subjectItems.map(x=>x.textbook))];
      textbooks.forEach(textbook=>{
        const textbookItems=subjectItems.filter(x=>x.textbook===textbook);
        $('progressList').appendChild(makeTextbookCard(textbook,textbookItems));
      });
    });
  }

  function renderProgressSummaryBox(items){
    const box=$('progressSummary');
    if(!items.length){ box.hidden=true; return; }
    box.hidden=false;
    const done=items.filter(x=>x.done).length;
    const pct=Math.round(done/items.length*100);
    box.innerHTML=
      '<div class="progress-summary-line"><strong>全体 '+pct+'%</strong><span>'+done+' / '+items.length+' 完了</span></div>'+
      '<div class="mini-bar"><div style="width:'+pct+'%"></div></div>';
  }

  function renderProgressSubjectTabs(items){
    const w=$('progressSubjectTabs');
    w.innerHTML='';
    const subjects=['すべて',...new Set(items.map(x=>x.subject))];
    if(!subjects.includes(progressSubject)) progressSubject='すべて';

    subjects.forEach(subject=>{
      const b=document.createElement('button');
      b.type='button';
      b.className='subject-tab'+(subject===progressSubject?' active':'');
      b.textContent=subject;
      b.addEventListener('click',()=>{
        progressSubject=subject;
        renderProgressPage();
      });
      w.appendChild(b);
    });
  }

  function makeTextbookCard(textbook,items){
    const card=document.createElement('section');
    card.className='textbook-card';

    const done=items.filter(x=>x.done).length;
    const pct=items.length?Math.round(done/items.length*100):0;

    const head=document.createElement('div');
    head.className='textbook-head';
    head.innerHTML=
      '<div class="textbook-titleline"><div class="textbook-title">'+escapeHtml(textbook)+'</div>'+
      '<div class="textbook-count">'+done+' / '+items.length+' 完了</div></div>'+
      '<div class="mini-bar"><div style="width:'+pct+'%"></div></div>';
    card.appendChild(head);

    items.forEach(item=>{
      const row=document.createElement('label');
      row.className='progress-row'+(item.done?' done':'');

      const c=document.createElement('input');
      c.type='checkbox';
      c.className='progress-check';
      c.checked=!!item.done; c.disabled=pendingProgress.has(item.id)||progressLoading;

      const name=document.createElement('div');
      name.className='progress-unit';
      name.textContent=item.unit||item.id;

      c.addEventListener('change',()=>{
        if(pendingProgress.has(item.id))return;
        pendingProgress.add(item.id);
        const before=item.done;
        item.done=c.checked;
        row.classList.toggle('done',item.done);
        renderProgressPage();
        toast('保存中…');

        rpc.run
          .withSuccessHandler(()=>{pendingProgress.delete(item.id);renderProgressPage();toast('✓ 保存済み');})
          .withFailureHandler(err=>{
            pendingProgress.delete(item.id);
            item.done=before;
            c.checked=before;
            renderProgressPage();
            toast('保存できませんでした',true);
            $('error').hidden=false;
            $('error').textContent=err&&err.message?err.message:String(err);
          })
          .setProgressDone({id:item.id,done:item.done});
      });

      row.append(c,name);
      card.appendChild(row);
    });

    return card;
  }

  function escapeHtml(value){
    return String(value??'')
      .replace(/&/g,'&amp;')
      .replace(/</g,'&lt;')
      .replace(/>/g,'&gt;')
      .replace(/"/g,'&quot;')
      .replace(/'/g,'&#039;');
  }

  $('rewardClose').addEventListener('click',()=>$('reward').hidden=true);
  $('reward').addEventListener('click',e=>{if(e.target===$('reward')) $('reward').hidden=true});
  $('requiredOnly').addEventListener('change',renderTasks);

  $('testMode').addEventListener('change',()=>{
    if(busy||pendingTasks.size){toast('保存が終わってから操作してね');$('testMode').checked=data.testMode;return;}
    setBusy(true); toast('保存中…');
    rpc.run.withSuccessHandler(next=>{ toast('✓ 保存済み'); init(next); }).withFailureHandler(fail).setTestMode($('testMode').checked);
  });

  $('complete').addEventListener('click',()=>{
    if(busy||pendingTasks.size){toast('保存が終わってから操作してね');return;}
    setBusy(true); toast('保存中…');
    rpc.run.withSuccessHandler(next=>{ toast('✓ 完了しました'); init(next,true); }).withFailureHandler(fail).completeRequiredForDay(selected);
  });

  $('reset').addEventListener('click',()=>{
    $('resetConfirmTitle').textContent='この日のチェックを外しますか？';
    $('resetConfirmText').textContent=selected+'曜日のチェックをすべて外します。';
    $('resetConfirm').hidden=false;
  });

  $('resetConfirmCancel').addEventListener('click',()=>{
    $('resetConfirm').hidden=true;
  });

  $('resetConfirm').addEventListener('click',e=>{
    if(e.target===$('resetConfirm')) $('resetConfirm').hidden=true;
  });

  $('resetConfirmOk').addEventListener('click',()=>{
    if(busy||pendingTasks.size){toast('保存が終わってから操作してね');return;}
    $('resetConfirm').hidden=true;
    setBusy(true);
    toast('保存中…');
    rpc.run
      .withSuccessHandler(next=>{ toast('✓ チェックを外しました'); init(next); })
      .withFailureHandler(fail)
      .resetDay(selected);
  });

  $('dailyTab').addEventListener('click',()=>setPage('daily'));
  $('progressTab').addEventListener('click',()=>setPage('progress'));

  $('globalRefresh').addEventListener('click',()=>{
    if(busy||progressLoading||pendingTasks.size||pendingProgress.size){toast('保存が終わってから更新してね');return;}
    const onProgress=!$('progressPage').hidden;
    const btn=$('globalRefresh');
    btn.disabled=true;
    toast('更新中…');

    if(onProgress){
      progressLoading=true;
      document.querySelectorAll('.progress-check').forEach(n=>n.disabled=true);
      $('progressLoading').hidden=false;
      $('progressEmpty').hidden=true;

      rpc.run
        .withSuccessHandler(next=>{
          progressLoading=false;
          $('progressLoading').hidden=true;
          progressData=next||{items:[]};
          renderProgressPage();
          btn.disabled=false;
          toast('✓ 最新にしました');
        })
        .withFailureHandler(err=>{
          progressLoading=false;
          $('progressLoading').hidden=true;
          btn.disabled=false;
          renderProgressPage();
          toast('更新できませんでした',true);
          $('error').hidden=false;
          $('error').textContent=err&&err.message?err.message:String(err);
        })
        .getProgressData();
    }else{
      setBusy(true);
      rpc.run
        .withSuccessHandler(next=>{
          init(next);
          btn.disabled=false;
          toast('✓ 最新にしました');
        })
        .withFailureHandler(err=>{
          btn.disabled=false;
          fail(err);
        })
        .getAppData();
    }
  });

  $('logout').disabled=true;
  rpc.run.withSuccessHandler(next=>{$('logout').disabled=false;init(next);}).withFailureHandler(fail).getAppData();
})();
