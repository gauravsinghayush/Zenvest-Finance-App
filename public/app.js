const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>[...p.querySelectorAll(s)];
const api=async(url,opt={})=>{const r=await fetch(url,{headers:{'Content-Type':'application/json'},...opt});const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'Request failed');return data};
const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Number(n)||0);
const today=()=>new Date().toISOString().slice(0,10);
const currentMonth=()=>new Date().toISOString().slice(0,7);
let authMode='login', authStep='details', user=null, transactions=[], budgets=[], goals=[];

async function boot(){
  try{user=await api('/api/auth/me');showApp()}catch{showLanding()}
}
function showLanding(){ $('#landing').classList.remove('hidden');$('#app').classList.add('hidden')}
function showApp(){ $('#landing').classList.add('hidden');$('#app').classList.remove('hidden');$('#greeting').textContent=`Welcome back, ${user.name.split(' ')[0]}`;$('#avatar').textContent=user.name[0]?.toUpperName?.()||user.name[0].toUpperCase();navigate(location.hash.slice(1)||'dashboard')}

function openAuth(mode){
  authMode=mode==='forgot'?'forgot':mode;authStep='details';
  $('#authForm').reset();$('#authError').textContent='';$('#demoOtpNotice').classList.add('hidden');
  $('.auth-details').classList.remove('hidden');$('.otp-section').classList.add('hidden');
  $('.name-field').classList.toggle('hidden',authMode==='login'||authMode==='forgot');
  $('.confirm-field').classList.toggle('hidden',authMode!=='register');
  $('.password-field').classList.toggle('hidden',authMode==='forgot');
  $('.reset-password-field').classList.add('hidden');
  $('#forgotPassword').classList.toggle('hidden',authMode!== 'login');
  $('.switch').classList.toggle('hidden',authMode==='forgot');
  const titles={login:'Welcome back',register:'Create your account',forgot:'Reset your password'};
  const subtitles={login:'Log in to manage your finances.',register:'Start building clearer financial habits.',forgot:'We will verify your email before resetting access.'};
  $('#authTitle').textContent=titles[authMode];$('#authSubtitle').textContent=subtitles[authMode];
  $('#authSubmit').textContent=authMode==='login'?'Log in':authMode==='register'?'Send verification OTP':'Send reset OTP';
  $('#switchAuth').textContent=authMode==='login'?'Create one':'Log in';
  $('#authDialog').showModal();
}
$$('[data-auth]').forEach(b=>b.addEventListener('click',()=>openAuth(b.dataset.auth)));
$('#closeAuth').onclick=()=>$('#authDialog').close();
$('#switchAuth').onclick=()=>openAuth(authMode==='login'?'register':'login');
$('#forgotPassword').onclick=()=>openAuth('forgot');
$('#authForm').onsubmit=async e=>{
  e.preventDefault();
  const fd=new FormData(e.currentTarget);
  try{
    if(authStep==='otp'){
      const email=fd.get('email'),code=fd.get('otp');
      if(authMode==='register'){
        user=await api('/api/auth/register/verify',{method:'POST',body:JSON.stringify({email,code})});
        $('#authDialog').close();showApp();return;
      }
      if(!fd.get('newPassword')||fd.get('newPassword').length<6)throw new Error('New password must be at least 6 characters');
      await api('/api/auth/forgot/reset',{method:'POST',body:JSON.stringify({email,code,password:fd.get('newPassword')})});
      authStep='details';openAuth('login');$('#authError').textContent='Password updated. Please log in.';return;
    }
    const email=fd.get('email');
    if(authMode==='login'){
      user=await api('/api/auth/login',{method:'POST',body:JSON.stringify({email,password:fd.get('password')})});$('#authDialog').close();showApp();return;
    }
    if(authMode==='register'){
      if(fd.get('password')!==fd.get('confirmPassword'))throw new Error('Passwords do not match');
      const result=await api('/api/auth/register',{method:'POST',body:JSON.stringify({name:fd.get('name'),email,password:fd.get('password')})});
      authStep='otp';$('.auth-details').classList.add('hidden');$('.otp-section').classList.remove('hidden');$('.reset-password-field').classList.add('hidden');
      $('#authTitle').textContent='Verify your email';$('#authSubtitle').textContent=`Enter the 6-digit code sent to ${email}.`;$('#authSubmit').textContent='Verify & create account';
      if(result.demoOtp){$('#demoOtpNotice').textContent=`Demo OTP: ${result.demoOtp}`;$('#demoOtpNotice').classList.remove('hidden')}
      return;
    }
    const result=await api('/api/auth/forgot/request',{method:'POST',body:JSON.stringify({email})});
    authStep='otp';$('.auth-details').classList.add('hidden');$('.otp-section').classList.remove('hidden');$('.reset-password-field').classList.remove('hidden');
    $('#authTitle').textContent='Verify reset request';$('#authSubtitle').textContent=`Enter the code for ${email}, then choose a new password.`;$('#authSubmit').textContent='Update password';
    if(result.demoOtp){$('#demoOtpNotice').textContent=`Demo OTP: ${result.demoOtp}`;$('#demoOtpNotice').classList.remove('hidden')}
  }catch(err){$('#authError').textContent=err.message}
};
$('#logout').onclick=async()=>{await api('/api/auth/logout',{method:'POST',body:'{}'});user=null;showLanding();location.hash=''};

function navigate(page){
  if(!user)return;
  location.hash=page;
  $$('.side-nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
  const titles={dashboard:'Dashboard',transactions:'Transactions',budgets:'Budgets',goals:'Savings Goals',analytics:'Analytics',assistant:'AI Financial Assistant'};
  $('#pageTitle').textContent=titles[page]||page;
  if(page==='dashboard')renderDashboard();
  if(page==='transactions')renderTransactions();
  if(page==='budgets')renderBudgets();
  if(page==='goals')renderGoals();
  if(page==='analytics')renderAnalytics();
  if(page==='assistant')renderAssistant();
  setTimeout(()=>initAppMotion(page),80);
}
$$('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
window.onhashchange=()=>{if(user)navigate(location.hash.slice(1)||'dashboard')};

async function renderDashboard(){
  $('#content').innerHTML=`<div class="dashboard-page">
    <div class="dashboard-welcome"><div><span class="dashboard-kicker">Financial overview</span><h2>Here’s where you stand</h2><p>Track your cash flow and spending at a glance.</p></div><button class="dashboard-add btn primary" onclick="navigate('transactions')">View transactions <span>→</span></button></div>
    <div class="cards dashboard-cards" id="metrics"></div>
    <div class="grid-2 dashboard-charts" id="charts"></div>
    <div class="panel dashboard-recent" id="recent"></div>
  </div>`;
  const d=await api('/api/dashboard');
  $('#metrics').innerHTML=`
    ${metric('Total balance',d.totalBalance,'Across all transactions','balance')}
    ${metric('Total income',d.totalIncome,'All recorded income','income')}
    ${metric('Total expenses',d.totalExpenses,'All recorded expenses','expense')}
    ${metric('Savings goals',d.totalSavings,'Contributions saved','goal')}`;
  const months=Object.keys(d.monthly).sort().slice(-6);
  const max=Math.max(1,...months.flatMap(m=>[d.monthly[m].income,d.monthly[m].expense]));
  const bars=months.map(m=>`<div style="text-align:center;flex:1"><div class="bar-group" style="height:190px"><i class="bar income" style="height:${d.monthly[m].income/max*100}%"></i><i class="bar expense" style="height:${d.monthly[m].expense/max*100}%"></i></div><small>${m.slice(5)}</small></div>`).join('')||'<p>No monthly data yet.</p>';
  const cats=Object.entries(d.byCategory).sort((a,b)=>b[1]-a[1]);
  const colors=['#18b884','#4ea7ff','#f2b84b','#d77b67','#8b75d8','#91a2b2'];
  let pos=0,parts=[];
  cats.forEach(([,v],i)=>{const pct=v/(cats.reduce((s,[,x])=>s+x,0)||1)*100;parts.push(`${colors[i%colors.length]} ${pos}% ${pos+pct}%`);pos+=pct});
  $('#charts').innerHTML=`<div class="panel cashflow-panel"><div class="panel-head"><div><span class="dashboard-panel-kicker">Cash flow</span><h3>Monthly overview</h3></div><div class="legend"><span><i style="background:#18b884"></i>Income</span><span><i style="background:#d77b67"></i>Expenses</span></div></div><div class="chart">${bars}</div></div>
  <div class="panel category-panel"><div class="panel-head"><div><span class="dashboard-panel-kicker">Breakdown</span><h3>Expenses by category</h3></div></div><div class="donut-wrap"><div class="donut" style="background:${parts.length?'conic-gradient('+parts.join(',')+')':'#edf0f2'}"></div></div></div>`;
  $('#recent').innerHTML=`<div class="panel-head"><h3>Recent transactions</h3><button class="btn secondary" onclick="navigate('transactions')">View all</button></div>${table(d.recent||[],false)}`;
}
function metric(label,value,note,type='balance'){
  const icons={balance:'₹',income:'↗',expense:'↘',goal:'◎'};
  const numeric=Number(value);
  const count=Number.isFinite(numeric)?` data-count="${numeric}"`:'';
  return `<div class="card metric dashboard-metric ${type}"><div class="metric-top"><div class="label">${label}</div><div class="metric-icon">${icons[type]||'₹'}</div></div><h2${count}>${Number.isFinite(numeric)?money(value):esc(value)}</h2><small>${note}</small></div>`
}
function table(rows,actions=true){if(!rows.length)return '<p style="color:#728096;padding:10px">No transactions yet.</p>';return `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Amount</th>${actions?'<th></th>':''}</tr></thead><tbody>${rows.map(r=>`<tr><td>${r.date}</td><td>${esc(r.description)}</td><td><span class="tag">${esc(r.category)}</span></td><td class="${r.type==='income'?'amount-plus':'amount-minus'}">${r.type==='income'?'+':'−'}${money(r.amount)}</td>${actions?`<td><button class="icon-btn" title="Edit" onclick="editTransaction(${r.id})">✎</button><button class="icon-btn danger" title="Delete" onclick="deleteTransaction(${r.id})">×</button></td>`:''}</tr>`).join('')}</tbody></table></div>`}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

async function renderTransactions(){
  transactions=await api('/api/transactions');
  const clean=Array.isArray(transactions)?transactions:[];
  const income=clean.filter(t=>t.type==='income').reduce((s,t)=>s+Number(t.amount||0),0);
  const expense=clean.filter(t=>t.type==='expense').reduce((s,t)=>s+Number(t.amount||0),0);
  const categories=[...new Set(clean.map(t=>t.category).filter(Boolean))].sort();
  const thisMonth=new Date().toISOString().slice(0,7);
  const monthCount=clean.filter(t=>String(t.date||'').slice(0,7)===thisMonth).length;
  const largest=clean.length?[...clean].sort((a,b)=>Number(b.amount)-Number(a.amount))[0]:null;
  $('#content').innerHTML=`<div class="transactions-page">
    <div class="page-title-row"><div><span class="section-kicker">Money activity</span><h2>Transactions</h2><p>Review, add and manage every money movement.</p></div><button class="btn primary" id="addTransaction">+ Add transaction</button></div>
    <div class="transaction-summary"><div><span>Net balance</span><strong>${esc(money(income-expense))}</strong></div><div><span>Total income</span><strong>${esc(money(income))}</strong></div><div><span>Total expenses</span><strong>${esc(money(expense))}</strong></div><div><span>Transactions</span><strong>${clean.length}</strong></div></div>
    <div class="transaction-insights">
      <article><div>◎</div><span>This month</span><strong>${monthCount} entries</strong></article>
      <article><div>↗</div><span>Largest transaction</span><strong>${largest?esc(money(largest.amount)):'₹0'}</strong></article>
      <article><div>◫</div><span>Categories used</span><strong>${categories.length}</strong></article>
    </div>
    <div class="panel transactions-panel">
      <div class="panel-head"><div><span class="dashboard-panel-kicker">History</span><h3>Transaction ledger</h3></div><span class="transaction-count" id="transactionCount">${clean.length} entries</span></div>
      <div class="transaction-controls">
        <label class="transaction-search"><span>⌕</span><input id="transactionSearch" type="search" placeholder="Search description or category"></label>
        <select id="transactionType" aria-label="Filter transaction type"><option value="">All types</option><option value="income">Income</option><option value="expense">Expenses</option></select>
        <select id="transactionCategory" aria-label="Filter category"><option value="">All categories</option>${categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select>
      </div>
      <div id="transactionTable">${table(clean,true)}</div>
    </div>
  </div>`;
  $('#addTransaction').onclick=()=>openTransaction();
  const applyTransactionFilters=()=>{
    const q=$('#transactionSearch').value.trim().toLowerCase();
    const type=$('#transactionType').value;
    const category=$('#transactionCategory').value;
    const filtered=clean.filter(t=>(!q||(esc(t.description||'').toLowerCase().includes(q)||esc(t.category||'').toLowerCase().includes(q)))&&(!type||t.type===type)&&(!category||t.category===category));
    $('#transactionTable').innerHTML=table(filtered,true);
    $('#transactionCount').textContent=`${filtered.length} ${filtered.length===1?'entry':'entries'}`;
  };
  $('#transactionSearch').oninput=applyTransactionFilters;
  $('#transactionType').onchange=applyTransactionFilters;
  $('#transactionCategory').onchange=applyTransactionFilters;
}
function openTransaction(row){
  const f=$('#transactionForm');f.reset();f.elements.id.value=row?.id||'';$('#transactionTitle').textContent=row?'Edit transaction':'Add transaction';
  if(row){f.elements.type.value=row.type;f.elements.amount.value=row.amount;f.elements.category.value=row.category;f.elements.description.value=row.description;f.elements.date.value=row.date}else f.elements.date.value=today();
  $('#transactionError').textContent='';$('#transactionDialog').showModal();
}
$('#closeTransaction').onclick=()=>$('#transactionDialog').close();
$('#transactionForm').onsubmit=async e=>{
  e.preventDefault(); const f=e.currentTarget,fd=new FormData(f),body={type:fd.get('type'),amount:fd.get('amount'),category:fd.get('category'),description:fd.get('description'),date:fd.get('date')},id=f.elements.id.value;
  try{await api('/api/transactions'+(id?'/'+id:''),{method:id?'PUT':'POST',body:JSON.stringify(body)});$('#transactionDialog').close();renderTransactions()}catch(err){$('#transactionError').textContent=err.message}
};
function editTransaction(id){openTransaction(transactions.find(t=>t.id===id))}
async function deleteTransaction(id){if(confirm('Delete this transaction?')){await api('/api/transactions/'+id,{method:'DELETE',body:'{}'});renderTransactions()}}

async function renderBudgets(){
  const month=currentMonth();
  budgets=await api('/api/budgets?month='+month);
  transactions=await api('/api/transactions');
  transactions=Array.isArray(transactions)?transactions:[];
  const spent={};
  transactions.filter(t=>t&&t.type==='expense'&&String(t.date||'').slice(0,7)===month).forEach(t=>{
    const category=String(t.category||'Other').trim()||'Other';
    const amount=Number(t.amount);
    spent[category]=(spent[category]||0)+(Number.isFinite(amount)?amount:0);
  });
  const cleanBudgets=(Array.isArray(budgets)?budgets:[]).map(b=>{
    const amount=Number(b&&b.amount);
    return {id:b&&b.id,category:String(b&&b.category||'').trim()||'Uncategorized',amount:Number.isFinite(amount)&&amount>0?amount:0};
  });
  const totalLimit=cleanBudgets.reduce((sum,b)=>sum+b.amount,0);
  const totalSpent=cleanBudgets.reduce((sum,b)=>sum+(Number(spent[b.category])||0),0);
  const remaining=totalLimit-totalSpent;
  const monthDate=new Date(month+'-01T12:00:00');
  const monthLabel=Number.isNaN(monthDate.getTime())?'This month':monthDate.toLocaleDateString('en-IN',{month:'long',year:'numeric'});
  const budgetUsage=totalLimit?totalSpent/totalLimit*100:0;
  const budgetStatuses=cleanBudgets.map(b=>{
    const used=Number(spent[b.category])||0;
    const ratio=b.amount>0?used/b.amount:0;
    return ratio>=1?'over':ratio>=.8?'warning':'healthy';
  });
  const healthyCount=budgetStatuses.filter(s=>s==='healthy').length;
  const warningCount=budgetStatuses.filter(s=>s==='warning').length;
  const overCount=budgetStatuses.filter(s=>s==='over').length;
  const topCategory=Object.entries(spent).sort((a,b)=>b[1]-a[1])[0];
  const unbudgetedSpend=Object.entries(spent).reduce((sum,[category,value])=>sum+(cleanBudgets.some(b=>b.category===category)?0:value),0);
  $('#content').innerHTML=`
    <div class="budget-page">
      <div class="budget-summary" aria-label="Budget summary">
        <div class="budget-summary-main"><span class="budget-summary-label">Monthly budget</span><strong>${esc(money(totalLimit))}</strong><span class="budget-summary-month">${esc(monthLabel)}</span></div>
        <div class="budget-summary-stat"><span>Spent</span><strong>${esc(money(totalSpent))}</strong><small>${budgetUsage.toFixed(0)}% of limit used</small></div>
        <div class="budget-summary-stat"><span>${remaining>=0?'Remaining':'Over budget'}</span><strong class="${remaining<0?'budget-negative':''}">${esc(money(Math.abs(remaining)))}</strong><small>${remaining>=0?'Available to spend':'Review your limits'}</small></div>
        <div class="budget-summary-ring" style="--budget-progress:${Math.min(100,budgetUsage)}%"><span>${Math.round(Math.min(100,budgetUsage))}%</span></div>
      </div>
      <div class="budget-insights">
        <article><div class="budget-insight-icon">✓</div><div><span>Budget health</span><strong>${healthyCount} on track</strong><small>${warningCount} nearing limit · ${overCount} over limit</small></div></article>
        <article><div class="budget-insight-icon top">↗</div><div><span>Highest category spend</span><strong>${esc(topCategory?topCategory[0]: 'No spend yet')}</strong><small>${esc(topCategory?money(topCategory[1]):'Add an expense to begin')}</small></div></article>
        <article><div class="budget-insight-icon unbudgeted">◇</div><div><span>Unbudgeted spending</span><strong>${esc(money(unbudgetedSpend))}</strong><small>${unbudgetedSpend?'Needs a budget':'Everything is planned'}</small></div></article>
      </div>
      <div class="budget-layout">
        <section class="budget-list-panel">
          <div class="budget-section-head"><div><span class="section-kicker">Plan overview</span><h2>Category budgets</h2></div><span class="budget-count">${cleanBudgets.length} ${cleanBudgets.length===1?'budget':'budgets'}</span></div>
          <div id="budgetRows"></div>
        </section>
        <aside class="budget-form-panel">
          <div class="budget-form-heading"><div class="budget-form-icon" aria-hidden="true">₹</div><div><span class="section-kicker">New plan</span><h2>Set a budget</h2></div></div>
          <p class="budget-form-intro">Create a monthly spending limit for a category.</p>
          <form id="budgetForm">
            <label>Category<select name="category" required>${['Food & Dining','Transport','Housing','Shopping','Utilities','Entertainment','Healthcare','Other'].map(c=>`<option>${esc(c)}</option>`).join('')}</select></label>
            <label>Monthly limit (₹)<input name="amount" type="number" min="0.01" step="0.01" placeholder="e.g. 10000" required></label>
            <p id="budgetError" class="error"></p><button class="btn primary full">Save budget <span aria-hidden="true">→</span></button>
          </form>
        </aside>
      </div>
    </div>`;
  $('#budgetRows').innerHTML=cleanBudgets.length?cleanBudgets.map(b=>{
    const used=Number(spent[b.category])||0;
    const ratio=b.amount>0?used/b.amount:0;
    const pct=Math.min(100,ratio*100);
    const status=ratio>=1?'Over limit':ratio>=.8?'Nearing limit':'On track';
    const statusClass=ratio>=1?'over':ratio>=.8?'warning':'healthy';
    const remainingCategory=b.amount-used;
    const iconMap={'Food & Dining':'🍽','Transport':'↗','Housing':'⌂','Shopping':'◇','Utilities':'⚡','Entertainment':'♪','Healthcare':'✚','Other':'•'};
    const icon=iconMap[b.category]||'•';
    const id=Number(b.id);
    const deleteAction=Number.isFinite(id)&&id?`deleteBudget(${id})`:null;
    return `<article class="budget-card">
      <div class="budget-card-icon" aria-hidden="true">${esc(icon)}</div>
      <div class="budget-card-body">
        <div class="budget-card-top"><strong>${esc(b.category)}</strong><span class="budget-status ${statusClass}">${status}</span></div>
        <div class="budget-progress-track"><i class="${statusClass}" style="width:${pct}%"></i></div>
        <div class="budget-card-meta"><span><b>${esc(money(used))}</b> spent of ${esc(money(b.amount))}</span><span>${esc(money(Math.abs(remainingCategory)))} ${remainingCategory>=0?'remaining':'over'}</span></div>
      </div>
      ${deleteAction?`<button class="budget-delete" title="Delete ${esc(b.category)} budget" aria-label="Delete ${esc(b.category)} budget" onclick="${deleteAction}">×</button>`:''}
    </article>`;
  }).join(''):`<div class="budget-empty">
      <div class="budget-empty-art" aria-hidden="true"><div class="empty-wallet">₹</div><span class="empty-spark spark-one"></span><span class="empty-spark spark-two"></span></div>
      <h3>Start shaping your monthly plan</h3>
      <p>You haven’t set any budgets for ${esc(monthLabel)}. Choose a category and add a monthly limit to get started.</p>
      <span class="budget-empty-hint">Your budget progress will appear here.</span>
    </div>`;
  $('#budgetForm').onsubmit=async e=>{
    e.preventDefault();const fd=new FormData(e.currentTarget);
    try{await api('/api/budgets',{method:'POST',body:JSON.stringify({category:fd.get('category'),month,amount:fd.get('amount')})});renderBudgets()}catch(err){$('#budgetError').textContent=err&&err.message?err.message:'Unable to save budget.'}
  };
}
async function deleteBudget(id){if(confirm('Delete this budget?')){await api('/api/budgets/'+id,{method:'DELETE',body:'{}'});renderBudgets()}}

async function renderGoals(){
  goals=await api('/api/goals');
  const cleanGoals=(Array.isArray(goals)?goals:[]).map(g=>{
    const target=Number(g&&g.target_amount),saved=Number(g&&g.saved_amount);
    return {id:g&&g.id,name:String(g&&g.name||'Untitled goal').trim()||'Untitled goal',target:Number.isFinite(target)&&target>0?target:0,saved:Number.isFinite(saved)&&saved>0?saved:0,target_date:g&&g.target_date||''};
  });
  const totalTarget=cleanGoals.reduce((sum,g)=>sum+g.target,0),totalSaved=cleanGoals.reduce((sum,g)=>sum+g.saved,0),completed=cleanGoals.filter(g=>g.target>0&&g.saved>=g.target).length;
  const overallProgress=totalTarget?Math.min(100,totalSaved/totalTarget*100):0;
  $('#content').innerHTML=`<div class="goals-page">
    <div class="goals-page-heading"><div><span class="section-kicker">Savings plan</span><h2>Goals that grow with you</h2><p>Set targets, add contributions and keep every goal on track.</p></div><span class="goal-count">${cleanGoals.length} ${cleanGoals.length===1?'active goal':'active goals'}</span></div>
    <div class="goals-summary goals-summary-neutral">
      <div class="goals-summary-copy"><span>Overall progress</span><strong>${esc(money(totalSaved))} <small>of ${esc(money(totalTarget))}</small></strong><div class="goals-overall-progress"><i style="width:${overallProgress}%"></i></div></div>
      <div class="goals-stat"><span>Active goals</span><strong>${cleanGoals.length}</strong><small>in progress</small></div>
      <div class="goals-stat"><span>Completed</span><strong>${completed}</strong><small>targets reached</small></div>
      <div class="goals-stat"><span>Overall</span><strong>${overallProgress.toFixed(0)}%</strong><small>of combined targets</small></div>
    </div>
    <div class="goals-layout">
      <section class="goals-list"><div class="goals-section-head"><div><span class="section-kicker">Your plans</span><h2>Savings goals</h2></div></div><div id="goalCards"></div></section>
      <aside class="goal-form-panel"><div class="budget-form-heading"><div class="budget-form-icon" aria-hidden="true">+</div><div><span class="section-kicker">New goal</span><h2>Create savings goal</h2></div></div><p class="budget-form-intro">Give your savings target a name and deadline.</p><form id="goalForm"><label>Goal name<input name="name" placeholder="e.g. Emergency fund" required></label><label>Target amount (₹)<input name="targetAmount" type="number" min="1" step="0.01" placeholder="50000" required></label><label>Target date (optional)<input name="targetDate" type="date"></label><p id="goalError" class="error"></p><button class="btn primary full">Create goal <span>→</span></button></form></aside>
    </div>
  </div>`;
  $('#goalCards').innerHTML=cleanGoals.length?cleanGoals.map(g=>{
    const pct=g.target>0?Math.min(100,g.saved/g.target*100):0,remaining=Math.max(0,g.target-g.saved);
    const date=g.target_date?new Date(g.target_date+'T12:00:00'):null;
    const dateLabel=date&&!Number.isNaN(date.getTime())?date.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'No deadline';
    const status=pct>=100?'Completed':g.target_date&&date&&date<new Date()?'Past deadline':'In progress';
    return `<article class="savings-card">
      <div class="savings-card-head"><div class="goal-icon">◎</div><div><h3>${esc(g.name)}</h3><small>${esc(dateLabel)}</small></div><button class="goal-delete" title="Delete ${esc(g.name)}" aria-label="Delete ${esc(g.name)}" onclick="deleteGoal(${Number(g.id)||0})">×</button></div>
      <div class="goal-status-row"><span class="${pct>=100?'completed':''}">${status}</span><b>${pct.toFixed(0)}%</b></div>
      <div class="goal-amount-row"><strong>${esc(money(g.saved))}</strong><span>of ${esc(money(g.target))}</span></div>
      <div class="goal-progress-track"><i style="width:${pct}%"></i></div>
      <div class="goal-card-footer"><span><b>${pct.toFixed(0)}%</b> complete</span><span>${esc(money(remaining))} remaining</span></div>
      <form class="contribute-form" onsubmit="contributeGoal(event,${Number(g.id)||0})"><div><span>₹</span><input name="amount" type="number" min="0.01" step="0.01" placeholder="Contribution amount" required></div><button class="btn primary">Add savings</button></form>
    </article>`
  }).join(''):`<div class="goals-empty"><div class="goals-empty-art"><span></span><b>◎</b></div><h3>Your first goal starts here</h3><p>Create a savings goal for something that matters—an emergency fund, a trip or a new laptop.</p><button class="btn primary" onclick="document.querySelector('#goalForm [name=name]').focus()">Create a goal</button></div>`;
  $('#goalForm').onsubmit=async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);try{await api('/api/goals',{method:'POST',body:JSON.stringify({name:fd.get('name'),targetAmount:fd.get('targetAmount'),targetDate:fd.get('targetDate')})});renderGoals()}catch(err){$('#goalError').textContent=err.message}};
}
async function contributeGoal(e,id){e.preventDefault();const fd=new FormData(e.currentTarget);await api('/api/goals/'+id+'/contribute',{method:'POST',body:JSON.stringify({amount:fd.get('amount')})});renderGoals()}
async function deleteGoal(id){if(confirm('Delete this savings goal?')){await api('/api/goals/'+id,{method:'DELETE',body:'{}'});renderGoals()}}

async function renderAnalytics(){
  const d=await api('/api/dashboard');
  const months=Object.keys(d.monthly).sort();
  const income=months.reduce((s,m)=>s+d.monthly[m].income,0),expenses=d.totalExpenses,savingsPct=income?Math.max(0,(income-expenses)/income*100):0;
  const cats=Object.entries(d.byCategory||{}).sort((a,b)=>b[1]-a[1]);
  const monthlyValues=months.map(m=>d.monthly[m]);
  const avgIncome=months.length?income/months.length:0;
  const avgExpenses=months.length?expenses/months.length:0;
  const expenseRatio=income?expenses/income*100:0;
  const topCategory=cats[0];
  const latest=monthlyValues.at(-1)||{income:0,expense:0};
  const previous=monthlyValues.at(-2)||latest;
  const expenseChange=previous.expense?((latest.expense-previous.expense)/previous.expense)*100:0;
  const cashFlow=latest.income-latest.expense;
  const periodLabel=months.length>1?`${months[0]} – ${months.at(-1)}`:'All available data';
  $('#content').innerHTML=`<div class="analytics-page">
    <div class="page-title-row"><div><span class="section-kicker">Financial intelligence</span><h2>Analytics</h2><p>Understand trends, spending patterns and cash-flow health.</p></div><div class="analytics-actions"><span class="analytics-period">${esc(periodLabel)}</span><a class="btn primary" href="/api/transactions/export/csv" download>↓ Download CSV</a></div></div>
    <div class="analytics-summary">
      <div><span>Savings rate</span><strong>${savingsPct.toFixed(1)}%</strong><small>Income retained</small></div>
      <div><span>Total income</span><strong>${esc(money(d.totalIncome))}</strong><small>All recorded time</small></div>
      <div><span>Total expenses</span><strong>${esc(money(d.totalExpenses))}</strong><small>All recorded time</small></div>
    </div>
    <div class="analytics-insights">
      <article><div class="analytics-insight-icon">↗</div><div><span>Average monthly income</span><strong>${esc(money(avgIncome))}</strong><small>Across ${months.length||0} month${months.length===1?'':'s'}</small></div></article>
      <article><div class="analytics-insight-icon expense">↘</div><div><span>Average monthly spend</span><strong>${esc(money(avgExpenses))}</strong><small>${expenseRatio.toFixed(1)}% of recorded income</small></div></article>
      <article><div class="analytics-insight-icon goal">◎</div><div><span>Top spending category</span><strong>${esc(topCategory?topCategory[0]: 'No data')}</strong><small>${esc(topCategory?money(topCategory[1]):'Add an expense to begin')}</small></div></article>
      <article><div class="analytics-insight-icon flow">⌁</div><div><span>Latest month cash flow</span><strong>${esc(money(cashFlow))}</strong><small class="${expenseChange>0?'trend-up':'trend-down'}">Expenses ${expenseChange>=0?'up':'down'} ${Math.abs(expenseChange).toFixed(1)}% vs prior month</small></div></article>
    </div>
    <div class="analytics-layout">
      <div class="panel analytics-chart-panel"><div class="panel-head"><div><span class="dashboard-panel-kicker">Cash flow</span><h3>Monthly income & expenses</h3></div><div class="legend"><span><i style="background:#18b884"></i>Income</span><span><i style="background:#d77b67"></i>Expenses</span></div></div><div id="analyticsChart"></div></div>
      <div class="panel analytics-category-panel"><div class="panel-head"><div><span class="dashboard-panel-kicker">Breakdown</span><h3>Spending categories</h3></div></div>${cats.length?cats.map(([c,v])=>`<div class="analytics-category"><div><span>${esc(c)}</span><b>${esc(money(v))}</b></div><i><em style="width:${d.totalExpenses?Math.min(100,v/d.totalExpenses*100):0}%"></em></i></div>`).join(''):'<p class="analytics-empty">No expenses recorded.</p>'}</div>
    </div>
    <div class="panel analytics-table-panel"><div class="panel-head"><div><span class="dashboard-panel-kicker">Period detail</span><h3>Monthly performance</h3></div></div>
      ${months.length?`<div class="table-wrap"><table class="table analytics-table"><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Net cash flow</th><th>Expense ratio</th></tr></thead><tbody>${months.map(m=>{
        const row=d.monthly[m],net=row.income-row.expense,ratio=row.income?row.expense/row.income*100:0;
        return `<tr><td>${esc(m)}</td><td class="amount-plus">${esc(money(row.income))}</td><td class="amount-minus">${esc(money(row.expense))}</td><td class="${net>=0?'amount-plus':'amount-minus'}">${esc(money(net))}</td><td>${ratio.toFixed(1)}%</td></tr>`
      }).join('')}</tbody></table></div>`:`<p class="analytics-empty">Add transactions to populate monthly performance.</p>`}
    </div>
  </div>`;
  const max=Math.max(1,...months.flatMap(m=>[d.monthly[m].income,d.monthly[m].expense]));
  $('#analyticsChart').innerHTML=`<div class="analytics-chart">${months.map(m=>`<div class="analytics-month"><div class="analytics-bar-group"><i class="analytics-bar income" style="height:${d.monthly[m].income/max*100}%"></i><i class="analytics-bar expense" style="height:${d.monthly[m].expense/max*100}%"></i></div><small>${esc(m)}</small></div>`).join('')||'<p>No monthly data.</p>'}</div>`;
}

async function renderAssistant(){
  $('#content').innerHTML=`<div class="panel chat"><div class="messages" id="messages"><div class="message ai">Hello ${esc(user.name.split(' ')[0])}. Ask me about your spending patterns or use a quick analysis below.</div></div><form id="chatForm"><input id="chatInput" placeholder="Ask a financial question..." required><button class="btn primary">Send</button></form></div>`;
  $('#chatForm').onsubmit=async e=>{e.preventDefault();const input=$('#chatInput'),q=input.value.trim();if(!q)return;appendMessage(q,'user');input.value='';
    const data=await api('/api/ai');const ql=q.toLowerCase();let reply=data.message;if(!ql.includes('spend')&&!ql.includes('expense')&&!ql.includes('analysis'))reply+=(data.configured?'':'\n\nFor a general financial question, this MVP needs an external AI API configured. It can safely provide the local transaction analysis shown here.');
    appendMessage(reply,'ai')};
  window.appendMessage=appendMessage;
}
function appendMessage(text,type){const d=document.createElement('div');d.className='message '+type;d.textContent=text;$('#messages').append(d);d.scrollIntoView()}

function initAppMotion(page){
  if(!$('#app')||$('#app').classList.contains('hidden')) return;
  const content=$('#content');
  if(!content) return;
  content.classList.remove('app-content-enter');
  void content.offsetWidth;
  content.classList.add('app-content-enter');

  $$('.card,.panel,.budget-card,.savings-card,.transactions-panel,.analytics-chart-panel,.analytics-category-panel',content).forEach((el,i)=>{
    el.classList.add('app-reveal');
    el.style.animationDelay=(i*.055)+'s';
  });
  $$('.table tbody tr',content).forEach((row,i)=>{
    row.classList.add('app-table-row');
    row.style.animationDelay=(Math.min(i,8)*.045)+'s';
  });

  if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    $$('[data-count]',content).forEach(el=>{
      const target=Number(el.dataset.count);
      if(!Number.isFinite(target)) return;
      const duration=650,start=performance.now();
      el.textContent=money(0);
      function tick(now){
        const progress=Math.min(1,(now-start)/duration);
        const eased=1-Math.pow(1-progress,3);
        el.textContent=money(target*eased);
        if(progress<1)requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  $$('.bar.income,.bar.expense,.analytics-bar,.budget-progress-track i,.goal-progress-track i',content).forEach((bar,i)=>{
    bar.classList.add('app-grow-bar');
    bar.style.animationDelay=(.12+i*.035)+'s';
  });
}

function initLandingMotion(){
  const landing=$('#landing');
  if(!landing || window.matchMedia('(hover: none)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const cursor=document.createElement('div');
  cursor.className='zen-cursor';
  cursor.innerHTML='<span class="zen-cursor-dot"></span><span class="zen-cursor-ring"></span>';
  document.body.append(cursor);

  let mouseX=-100,mouseY=-100,ringX=-100,ringY=-100;
  window.addEventListener('mousemove',e=>{
    if(landing.classList.contains('hidden')){cursor.classList.remove('is-visible');return}
    mouseX=e.clientX;mouseY=e.clientY;
    cursor.classList.add('is-visible');
    cursor.style.setProperty('--cursor-x',mouseX+'px');
    cursor.style.setProperty('--cursor-y',mouseY+'px');
    landing.style.setProperty('--spot-x',(mouseX-landing.getBoundingClientRect().left)+'px');
    landing.style.setProperty('--spot-y',(mouseY-landing.getBoundingClientRect().top)+'px');
  });
  document.addEventListener('mouseleave',()=>cursor.classList.remove('is-visible'));
  document.addEventListener('mouseover',e=>{
    if(e.target.closest('button,a,summary,input,select')) cursor.classList.add('is-hovering');
  });
  document.addEventListener('mouseout',e=>{
    if(e.target.closest('button,a,summary,input,select')) cursor.classList.remove('is-hovering');
  });
  document.addEventListener('mousedown',()=>cursor.classList.add('is-pressed'));
  document.addEventListener('mouseup',()=>cursor.classList.remove('is-pressed'));

  function animateCursor(){
    ringX+=(mouseX-ringX)*.16;ringY+=(mouseY-ringY)*.16;
    cursor.style.setProperty('--ring-x',ringX+'px');
    cursor.style.setProperty('--ring-y',ringY+'px');
    requestAnimationFrame(animateCursor);
  }
  animateCursor();

  const dashboard=$('.hero-dashboard',landing);
  landing.addEventListener('mousemove',e=>{
    if(!dashboard)return;
    const rect=dashboard.getBoundingClientRect();
    if(e.clientX>=rect.left-50&&e.clientX<=rect.right+50&&e.clientY>=rect.top-50&&e.clientY<=rect.bottom+50){
      const x=(e.clientX-(rect.left+rect.width/2))/(rect.width/2);
      const y=(e.clientY-(rect.top+rect.height/2))/(rect.height/2);
      dashboard.style.setProperty('--tilt-x',(y*-3)+'deg');
      dashboard.style.setProperty('--tilt-y',(x*4)+'deg');
    }
  });
  landing.addEventListener('mouseleave',()=>{if(dashboard){dashboard.style.setProperty('--tilt-x','0deg');dashboard.style.setProperty('--tilt-y','0deg')}});

  const revealTargets=$$('.landing-section,.money-pillars,.landing-cta',landing);
  revealTargets.forEach(el=>el.classList.add('motion-reveal'));
  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target)}
    });
  },{threshold:.12});
  revealTargets.forEach(el=>observer.observe(el));
}

initLandingMotion();
boot();
