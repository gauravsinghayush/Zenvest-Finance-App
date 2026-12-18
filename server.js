const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const app = express();
const isProduction = process.env.NODE_ENV === 'production';
if (isProduction) app.set('trust proxy', 1);

const dbPath = process.env.ZENVEST_DB_PATH
  ? path.resolve(process.env.ZENVEST_DB_PATH)
  : path.join(__dirname, 'zenvest.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('income','expense')),
  amount REAL NOT NULL CHECK(amount > 0),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  date TEXT NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS budgets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  month TEXT NOT NULL,
  amount REAL NOT NULL CHECK(amount >= 0),
  UNIQUE(user_id, category, month),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  target_amount REAL NOT NULL CHECK(target_amount > 0),
  saved_amount REAL NOT NULL DEFAULT 0 CHECK(saved_amount >= 0),
  target_date TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS otp_verifications (
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  payload TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(email,purpose)
);
`);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function cookie(req, name) {
  const header = req.headers.cookie || '';
  const found = header.split(';').map(v => v.trim()).find(v => v.startsWith(name + '='));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}
function auth(req, res, next) {
  const token = cookie(req, 'zenvest_session');
  const session = token && db.prepare('SELECT * FROM sessions WHERE token=? AND expires_at>?').get(token, Date.now());
  if (!session) return res.status(401).json({error: 'Please log in'});
  req.userId = session.user_id;
  next();
}
function setSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions(token,user_id,expires_at) VALUES(?,?,?)').run(token, userId, Date.now() + 7*24*60*60*1000);
  res.setHeader('Set-Cookie', `zenvest_session=${token}; HttpOnly; Path=/; SameSite=Lax${isProduction ? '; Secure' : ''}; Max-Age=${7*24*60*60}`);
}
function clearSession(req, res) {
  const token = cookie(req, 'zenvest_session');
  if (token) db.prepare('DELETE FROM sessions WHERE token=?').run(token);
  res.setHeader('Set-Cookie', `zenvest_session=; HttpOnly; Path=/; SameSite=Lax${isProduction ? '; Secure' : ''}; Max-Age=0`);
}
function monthOf(date) { return (date || '').slice(0,7); }
function otpHash(code){return crypto.createHash('sha256').update(String(code)).digest('hex')}
function createOtp(email,purpose,payload){
  const code=String(crypto.randomInt(100000,1000000));
  db.prepare('INSERT INTO otp_verifications(email,purpose,payload,code_hash,expires_at,attempts) VALUES(?,?,?,?,?,0) ON CONFLICT(email,purpose) DO UPDATE SET payload=excluded.payload,code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,created_at=CURRENT_TIMESTAMP').run(email,purpose,JSON.stringify(payload),otpHash(code),Date.now()+10*60*1000);
  return code;
}
function demoOtpEnabled() {
  return !isProduction && process.env.DEMO_OTP !== 'false';
}
function productionOtpUnavailable(res) {
  if (!isProduction) return false;
  const providerConfigured = process.env.EMAIL_PROVIDER || process.env.RESEND_API_KEY ||
    process.env.SENDGRID_API_KEY || process.env.SMTP_HOST;
  res.status(503).json(providerConfigured
    ? { error: 'Email delivery unavailable', message: 'An email provider is configured, but OTP delivery is not implemented.' }
    : { error: 'Email provider required', message: 'Production OTP delivery is not configured. Configure and implement an email provider before enabling OTP.' });
  return true;
}
function verifyOtp(email,purpose,code){
  const row=db.prepare('SELECT * FROM otp_verifications WHERE email=? AND purpose=?').get(email,purpose);
  if(!row)return {ok:false,error:'Request an OTP first'};
  if(row.expires_at<Date.now())return {ok:false,error:'OTP has expired'};
  if(row.attempts>=5)return {ok:false,error:'Too many attempts'};
  if(row.code_hash!==otpHash(code)){
    db.prepare('UPDATE otp_verifications SET attempts=attempts+1 WHERE email=? AND purpose=?').run(email,purpose);
    return {ok:false,error:'Invalid OTP'};
  }
  return {ok:true,row};
}

app.post('/api/auth/register', (req,res) => {
  const {name,email,password} = req.body;
  if (!name || !email || !password || password.length < 6) return res.status(400).json({error:'Name, valid email and a password of at least 6 characters are required'});
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email.trim().toLowerCase())) return res.status(409).json({error:'Email already registered'});
  if (productionOtpUnavailable(res)) return;
  const normalized=email.trim().toLowerCase();
  const code=createOtp(normalized,'register',{name:name.trim(),passwordHash:bcrypt.hashSync(password,12)});
  const response={requiresOtp:true,message:'Demo OTP generated.'};
  if (demoOtpEnabled()) response.demoOtp=code;
  res.json(response);
});
app.post('/api/auth/register/verify',(req,res)=>{
  const email=(req.body.email||'').trim().toLowerCase();
  const checked=verifyOtp(email,'register',req.body.code);
  if(!checked.ok)return res.status(400).json({error:checked.error});
  const payload=JSON.parse(checked.row.payload);
  if(db.prepare('SELECT id FROM users WHERE email=?').get(email))return res.status(409).json({error:'Email already registered'});
  const result=db.prepare('INSERT INTO users(name,email,password_hash) VALUES(?,?,?)').run(payload.name,email,payload.passwordHash);
  db.prepare('DELETE FROM otp_verifications WHERE email=? AND purpose=?').run(email,'register');
  setSession(res,result.lastInsertRowid);
  res.json({id:result.lastInsertRowid,name:payload.name,email});
});
app.post('/api/auth/forgot/request',(req,res)=>{
  const email=(req.body.email||'').trim().toLowerCase();
  const user=db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if(!user)return res.status(404).json({error:'No account found for that email'});
  if (productionOtpUnavailable(res)) return;
  const code=createOtp(email,'reset',{});
  const response={requiresOtp:true,message:'Demo OTP generated.'};
  if (demoOtpEnabled()) response.demoOtp=code;
  res.json(response);
});
app.post('/api/auth/forgot/reset',(req,res)=>{
  const email=(req.body.email||'').trim().toLowerCase();
  const checked=verifyOtp(email,'reset',req.body.code);
  if(!checked.ok)return res.status(400).json({error:checked.error});
  if(!req.body.password||req.body.password.length<6)return res.status(400).json({error:'Password must be at least 6 characters'});
  const user=db.prepare('SELECT id FROM users WHERE email=?').get(email);
  if(!user)return res.status(404).json({error:'Account not found'});
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(bcrypt.hashSync(req.body.password,12),user.id);
  db.prepare('DELETE FROM otp_verifications WHERE email=? AND purpose=?').run(email,'reset');
  res.json({ok:true,message:'Password updated'});
});
app.post('/api/auth/login', (req,res) => {
  const {email,password} = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email=?').get((email||'').trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password||'',user.password_hash)) return res.status(401).json({error:'Invalid email or password'});
  setSession(res,user.id);
  res.json({id:user.id,name:user.name,email:user.email});
});
app.post('/api/auth/logout', (req,res) => { clearSession(req,res); res.json({ok:true}); });
app.get('/api/auth/me', auth, (req,res) => {
  const user = db.prepare('SELECT id,name,email FROM users WHERE id=?').get(req.userId);
  res.json(user);
});

app.get('/api/transactions', auth, (req,res) => {
  res.json(db.prepare('SELECT * FROM transactions WHERE user_id=? ORDER BY date DESC, id DESC').all(req.userId));
});
app.post('/api/transactions', auth, (req,res) => {
  const {type,amount,category,description,date} = req.body;
  const value=Number(amount);
  if (!['income','expense'].includes(type) || !Number.isFinite(value) || value<=0 || !category || !date) return res.status(400).json({error:'Complete all fields with a valid positive amount'});
  const r=db.prepare('INSERT INTO transactions(user_id,type,amount,category,description,date) VALUES(?,?,?,?,?,?)').run(req.userId,type,value,category,(description||category).trim(),date);
  res.status(201).json(db.prepare('SELECT * FROM transactions WHERE id=?').get(r.lastInsertRowid));
});
app.put('/api/transactions/:id', auth, (req,res) => {
  const {type,amount,category,description,date}=req.body;
  const value=Number(amount);
  if (!['income','expense'].includes(type) || !Number.isFinite(value)||value<=0||!category||!date) return res.status(400).json({error:'Complete all fields with a valid positive amount'});
  const r=db.prepare('UPDATE transactions SET type=?,amount=?,category=?,description=?,date=? WHERE id=? AND user_id=?').run(type,value,category,(description||category).trim(),date,req.params.id,req.userId);
  if (!r.changes) return res.status(404).json({error:'Transaction not found'});
  res.json(db.prepare('SELECT * FROM transactions WHERE id=?').get(req.params.id));
});
app.delete('/api/transactions/:id', auth, (req,res) => {
  const r=db.prepare('DELETE FROM transactions WHERE id=? AND user_id=?').run(req.params.id,req.userId);
  if (!r.changes) return res.status(404).json({error:'Transaction not found'});
  res.json({ok:true});
});

app.get('/api/budgets', auth, (req,res) => {
  const month=req.query.month || new Date().toISOString().slice(0,7);
  res.json(db.prepare('SELECT * FROM budgets WHERE user_id=? AND month=?').all(req.userId,month));
});
app.post('/api/budgets', auth, (req,res) => {
  const {category,month,amount}=req.body;
  const value=Number(amount);
  if(!category||!/^\d{4}-\d{2}$/.test(month||'')||!Number.isFinite(value)||value<0) return res.status(400).json({error:'Category, month and valid amount are required'});
  db.prepare('INSERT INTO budgets(user_id,category,month,amount) VALUES(?,?,?,?) ON CONFLICT(user_id,category,month) DO UPDATE SET amount=excluded.amount').run(req.userId,category,month,value);
  res.json(db.prepare('SELECT * FROM budgets WHERE user_id=? AND category=? AND month=?').get(req.userId,category,month));
});
app.delete('/api/budgets/:id', auth, (req,res) => {
  const r=db.prepare('DELETE FROM budgets WHERE id=? AND user_id=?').run(req.params.id,req.userId);
  if(!r.changes) return res.status(404).json({error:'Budget not found'});
  res.json({ok:true});
});

app.get('/api/goals', auth,(req,res)=>res.json(db.prepare('SELECT * FROM goals WHERE user_id=? ORDER BY id DESC').all(req.userId)));
app.post('/api/goals', auth,(req,res)=>{
  const {name,targetAmount,targetDate}=req.body;
  const target=Number(targetAmount);
  if(!name||!Number.isFinite(target)||target<=0) return res.status(400).json({error:'Name and valid target amount are required'});
  const r=db.prepare('INSERT INTO goals(user_id,name,target_amount,target_date) VALUES(?,?,?,?)').run(req.userId,name.trim(),target,targetDate||null);
  res.status(201).json(db.prepare('SELECT * FROM goals WHERE id=?').get(r.lastInsertRowid));
});
app.post('/api/goals/:id/contribute', auth,(req,res)=>{
  const amount=Number(req.body.amount);
  if(!Number.isFinite(amount)||amount<=0) return res.status(400).json({error:'Contribution must be positive'});
  const goal=db.prepare('SELECT * FROM goals WHERE id=? AND user_id=?').get(req.params.id,req.userId);
  if(!goal) return res.status(404).json({error:'Goal not found'});
  db.prepare('UPDATE goals SET saved_amount=? WHERE id=?').run(Math.min(goal.target_amount,goal.saved_amount+amount),goal.id);
  res.json(db.prepare('SELECT * FROM goals WHERE id=?').get(goal.id));
});
app.delete('/api/goals/:id', auth,(req,res)=>{
  const r=db.prepare('DELETE FROM goals WHERE id=? AND user_id=?').run(req.params.id,req.userId);
  if(!r.changes)return res.status(404).json({error:'Goal not found'});
  res.json({ok:true});
});

app.get('/api/dashboard', auth,(req,res)=>{
  const transactions=db.prepare('SELECT * FROM transactions WHERE user_id=?').all(req.userId);
  const income=transactions.filter(t=>t.type==='income').reduce((s,t)=>s+t.amount,0);
  const expenses=transactions.filter(t=>t.type==='expense').reduce((s,t)=>s+t.amount,0);
  const goalSaved=db.prepare('SELECT COALESCE(SUM(saved_amount),0) saved FROM goals WHERE user_id=?').get(req.userId).saved;
  const byCategory={};
  transactions.filter(t=>t.type==='expense').forEach(t=>byCategory[t.category]=(byCategory[t.category]||0)+t.amount);
  const monthly={};
  transactions.forEach(t=>{const m=t.date.slice(0,7);monthly[m]||(monthly[m]={income:0,expense:0});monthly[m][t.type==='income'?'income':'expense']+=t.amount});
  const recent=db.prepare('SELECT * FROM transactions WHERE user_id=? ORDER BY date DESC,id DESC LIMIT 6').all(req.userId);
  res.json({totalBalance:income-expenses,totalIncome:income,totalExpenses:expenses,totalSavings:goalSaved,byCategory,monthly,recent});
});

app.get('/api/ai', auth,(req,res)=>{
  const transactions=db.prepare('SELECT * FROM transactions WHERE user_id=?').all(req.userId);
  const expenses=transactions.filter(t=>t.type==='expense');
  const total=expenses.reduce((s,t)=>s+t.amount,0);
  const by={};
  expenses.forEach(t=>by[t.category]=(by[t.category]||0)+t.amount);
  const top=Object.entries(by).sort((a,b)=>b[1]-a[1])[0];
  const message=process.env.OPENAI_API_KEY
    ? 'AI provider integration is configured, but an external OpenAI request has not been implemented in this MVP.'
    : `Local analysis: you have ${expenses.length} expense transaction(s) totaling ${total.toFixed(2)}${top?`; your highest spending category is ${top[0]} at ${top[1].toFixed(2)}`:''}. AI API integration requires configuration (OPENAI_API_KEY).`;
  res.json({message,configured:Boolean(process.env.OPENAI_API_KEY)});
});

app.get('/api/transactions/export/csv',auth,(req,res)=>{
  const rows=db.prepare('SELECT date,type,category,description,amount FROM transactions WHERE user_id=? ORDER BY date DESC').all(req.userId);
  const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const csv=['Date,Type,Category,Description,Amount',...rows.map(r=>[r.date,r.type,r.category,r.description,r.amount].map(esc).join(','))].join('\n');
  res.setHeader('Content-Type','text/csv');
  res.setHeader('Content-Disposition','attachment; filename="zenvest-transactions.csv"');
  res.send(csv);
});

app.get('/*splat',(req,res)=>{
  if(req.path.startsWith('/api/')) return res.status(404).json({error:'Not found'});
  res.sendFile(path.join(__dirname,'public','index.html'));
});

const port=process.env.PORT||3000;
app.listen(port,()=>console.log(`ZENVEST running at http://localhost:${port}`));
