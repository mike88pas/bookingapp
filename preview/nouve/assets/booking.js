/* Atelier Nouvé — pokazowa rezerwacja. Nic nie jest zapisywane ani wysyłane: wszystko zostaje w przeglądarce. */
(function(){
  var CATS = {
    hair:{label:'Fryzjerstwo', who:'Kinga', whom:'u Kingi', items:[
      ['Strzyżenie',60],['Koloryzacja',150],['Pielęgnacja i regeneracja',60],['Hair Spa',75],['Przedłużanie włosów — konsultacja',30]]},
    style:{label:'Styl & Moda', who:'Aga', whom:'u Agi', items:[
      ['Analiza kolorystyczna',90],['Analiza sylwetki',90],['Stylizacje i kapsuły garderoby — konsultacja',60],['Metamorfoza wizerunkowa — konsultacja',45]]}
  };
  var DOW=['nd','pn','wt','śr','cz','pt','sb'];
  var MON=['stycznia','lutego','marca','kwietnia','maja','czerwca','lipca','sierpnia','września','października','listopada','grudnia'];
  var NAMES=['Usługa','Termin','Twoje dane','Podsumowanie'];
  var s={step:0,cat:'hair',svc:null,day:null,time:null,name:'',phone:'',email:'',note:''};

  var flow=document.createElement('div');
  flow.className='flow';flow.id='flow';
  flow.setAttribute('role','dialog');flow.setAttribute('aria-modal','true');flow.setAttribute('aria-label','Rezerwacja wizyty');
  flow.innerHTML='<header><button class="icon" id="back" aria-label="Wstecz">←</button><div class="t" id="stepname"></div>'+
    '<button class="icon" id="close" aria-label="Zamknij">×</button></header><div class="prog"><i id="prog"></i></div>'+
    '<div class="body"><div id="view"></div></div>'+
    '<div class="bar" id="bar"><div><p class="pick" id="pick"></p><button class="btn solid block" id="next">Dalej</button></div></div>';
  document.body.appendChild(flow);

  var $=function(id){return document.getElementById(id)};
  var view=$('view'),next=$('next'),pick=$('pick'),bar=$('bar'),opener=null;

  function esc(t){return String(t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function dur(m){var h=Math.floor(m/60),r=m%60;return 'ok. '+(h?h+' godz.':'')+(h&&r?' ':'')+(r?r+' min':'')}
  function hm(m){return Math.floor(m/60)+':'+('0'+m%60).slice(-2)}
  function days(){var out=[],d=new Date();d.setHours(12,0,0,0);
    while(out.length<14){d=new Date(d.getTime()+864e5);if(d.getDay()!==0&&d.getDay()!==6)out.push(d)}return out}
  function dayLabel(d){return DOW[d.getDay()]+'., '+d.getDate()+' '+MON[d.getMonth()]}
  function taken(d,m){var x=((d.getDate()*31+d.getMonth()*13+(m/30)*17+(s.cat==='hair'?3:5))*7919%97)%10;return x<3}
  function svc(){return CATS[s.cat].items[s.svc]}

  function render(){
    $('stepname').textContent=s.step<4?NAMES[s.step]:'Gotowe';
    $('prog').style.width=(Math.min(s.step+1,4)/4*100)+'%';
    bar.style.display=s.step===4?'none':'';
    $('back').style.visibility=s.step===4?'hidden':'visible';
    [stepService,stepDate,stepData,stepSum,stepDone][s.step]();
    view.parentNode.scrollTop=0;
  }

  function stepService(){
    var h='<h3>Na co chcesz się umówić?</h3><p class="hint">Wybierz dział i usługę.</p><div class="tabs" role="tablist">';
    Object.keys(CATS).forEach(function(k){h+='<button class="tab" role="tab" aria-selected="'+(k===s.cat)+'" data-cat="'+k+'">'+esc(CATS[k].label)+'</button>'});
    h+='</div>';
    CATS[s.cat].items.forEach(function(it,i){
      h+='<button class="opt" aria-pressed="'+(i===s.svc)+'" data-svc="'+i+'"><div><b>'+esc(it[0])+'</b><span>'+dur(it[1])+' · '+CATS[s.cat].whom+'</span></div><span class="chev" aria-hidden="true">→</span></button>'});
    view.innerHTML=h;
    pick.textContent=s.svc===null?'':svc()[0];
    next.textContent='Wybierz termin';next.disabled=s.svc===null;
  }

  function stepDate(){
    var ds=days();if(!s.day)s.day=ds[0];
    var h='<h3>Kiedy Ci pasuje?</h3><p class="hint">'+esc(svc()[0])+' · '+dur(svc()[1])+' · '+CATS[s.cat].whom+'</p><div class="days">';
    ds.forEach(function(d,i){h+='<button class="day" aria-pressed="'+(d.getTime()===s.day.getTime())+'" data-day="'+i+'" aria-label="'+dayLabel(d)+'"><small>'+DOW[d.getDay()]+'</small><strong>'+d.getDate()+'</strong></button>'});
    h+='</div>';
    var am='',pm='';
    for(var m=540;m+svc()[1]<=1080;m+=30){if(taken(s.day,m))continue;
      var b='<button class="time" aria-pressed="'+(m===s.time)+'" data-time="'+m+'">'+hm(m)+'</button>';
      if(m<720)am+=b;else pm+=b}
    if(am)h+='<p class="part">Rano</p><div class="times">'+am+'</div>';
    if(pm)h+='<p class="part">Po południu</p><div class="times">'+pm+'</div>';
    if(!am&&!pm)h+='<p class="note">Tego dnia nie ma już wolnych terminów. Wybierz inny dzień.</p>';
    view.innerHTML=h;view._days=ds;
    pick.textContent=s.time===null?'':dayLabel(s.day)+', godz. '+hm(s.time);
    next.textContent='Dalej';next.disabled=s.time===null;
    var sel=view.querySelector('.day[aria-pressed=true]');if(sel&&sel.scrollIntoView)sel.scrollIntoView({block:'nearest',inline:'center'});
  }

  function stepData(){
    view.innerHTML='<h3>Jak się z Tobą skontaktować?</h3><p class="hint">Bez zakładania konta. Na telefon wyślemy potwierdzenie i przypomnienie.</p>'+
      '<label for="f-name">Imię i nazwisko</label><input id="f-name" autocomplete="name" value="'+esc(s.name)+'">'+
      '<label for="f-phone">Telefon</label><input id="f-phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="np. 600 100 200" value="'+esc(s.phone)+'">'+
      '<label for="f-email">E-mail <i>(opcjonalnie)</i></label><input id="f-email" type="email" inputmode="email" autocomplete="email" value="'+esc(s.email)+'">'+
      '<label for="f-note">Uwagi <i>(opcjonalnie)</i></label><textarea id="f-note" placeholder="np. długość włosów, czego oczekujesz">'+esc(s.note)+'</textarea>'+
      '<p class="note">To podgląd — wpisane dane zostają tylko na Twoim telefonie i nigdzie nie są wysyłane.</p>';
    pick.textContent=dayLabel(s.day)+', godz. '+hm(s.time);
    next.textContent='Dalej';check();
  }
  function check(){var n=$('f-name'),p=$('f-phone');if(!n)return;
    s.name=n.value;s.phone=p.value;s.email=$('f-email').value;s.note=$('f-note').value;
    next.disabled=!(s.name.trim().length>1&&s.phone.replace(/\D/g,'').length>=9)}

  function stepSum(){
    view.innerHTML='<h3>Wszystko się zgadza?</h3><p class="hint">Sprawdź szczegóły przed potwierdzeniem.</p><dl class="sum">'+
      row('Usługa',svc()[0])+row('U kogo',CATS[s.cat].who)+row('Termin',dayLabel(s.day)+', '+hm(s.time))+row('Czas',dur(svc()[1]))+
      row('Cena','do ustalenia')+row('Płatność','w salonie')+row('Kontakt',s.name+' · '+s.phone)+'</dl>'+
      '<p class="small muted">Atelier Nouvé, ul. Słowackiego 1, Rynek, Krosno</p>';
    pick.textContent='';next.textContent='Potwierdzam wizytę';next.disabled=false;
  }
  function row(a,b){return '<div><dt>'+a+'</dt><dd>'+esc(b)+'</dd></div>'}

  function stepDone(){
    view.innerHTML='<div class="done"><div class="tick" aria-hidden="true">✓</div><h3>Tak będzie wyglądać potwierdzenie</h3>'+
      '<p class="hint">'+esc(svc()[0])+' '+CATS[s.cat].whom+'<br>'+dayLabel(s.day)+', godz. '+hm(s.time)+'</p>'+
      '<p class="note">To wersja pokazowa: wizyta <strong>nie została zapisana</strong> i nikt nie dostał wiadomości. W gotowej wersji klientka dostanie SMS z potwierdzeniem i przypomnienie dzień przed wizytą.</p>'+
      '<p style="margin-top:1.5rem"><button class="btn solid block plain" id="finish">Wróć na stronę</button></p></div>';
  }

  function open(cat,idx){
    if(cat&&CATS[cat]){s.cat=cat;s.svc=null}
    if(idx!==null&&idx!==''&&CATS[s.cat].items[+idx])s.svc=+idx;
    s.step=0;s.time=null;s.day=null;
    opener=document.activeElement;
    flow.classList.add('open');document.body.style.overflow='hidden';render();$('close').focus();
  }
  function close(){flow.classList.remove('open');document.body.style.overflow='';if(opener&&opener.focus)opener.focus()}

  document.addEventListener('click',function(e){
    var t=e.target.closest('[data-open],[data-cat],[data-svc],[data-day],[data-time],#finish');if(!t)return;
    if(t.hasAttribute('data-open')){e.preventDefault();return open(t.getAttribute('data-open'),t.getAttribute('data-pick'))}
    if(!flow.contains(t))return;
    if(t.id==='finish')return close();
    if(t.dataset.cat){s.cat=t.dataset.cat;s.svc=null}
    else if(t.dataset.svc){s.svc=+t.dataset.svc;s.time=null}
    else if(t.dataset.day){s.day=view._days[+t.dataset.day];s.time=null}
    else if(t.dataset.time){s.time=+t.dataset.time}
    render();
  });
  view.addEventListener('input',check);
  next.addEventListener('click',function(){if(next.disabled)return;if(s.step===2)check();s.step++;render()});
  $('back').addEventListener('click',function(){if(s.step===0)close();else{s.step--;render()}});
  $('close').addEventListener('click',close);
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&flow.classList.contains('open'))close()});

  /* spokojne wejścia sekcji */
  var els=document.querySelectorAll('.rise');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(en){en.forEach(function(x){if(x.isIntersecting){x.target.classList.add('in');io.unobserve(x.target)}})},{rootMargin:'0px'});
    els.forEach(function(el){io.observe(el)});
  }else{els.forEach(function(el){el.classList.add('in')})}

  /* komunikat „w przygotowaniu” dla atrap */
  var toast=document.createElement('div');toast.className='toast';toast.setAttribute('role','status');document.body.appendChild(toast);var tt;
  window.nouveToast=function(msg){toast.textContent=msg;toast.classList.add('show');clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove('show')},2600)};
  document.addEventListener('click',function(e){var t=e.target.closest('[data-soon]');if(!t)return;e.preventDefault();window.nouveToast(t.getAttribute('data-soon')||'Sklep w przygotowaniu — to wersja pokazowa.')});
})();
