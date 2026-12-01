const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const db = new sqlite3.Database(path.join(__dirname, "driveease.sqlite"));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || "CHANGE_THIS_SECRET_BEFORE_DEPLOYMENT",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: false, maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, "public")));

const run = (sql, params=[]) => new Promise((resolve,reject) =>
  db.run(sql, params, function(err){ if(err) reject(err); else resolve({id:this.lastID, changes:this.changes}); }));
const get = (sql, params=[]) => new Promise((resolve,reject) =>
  db.get(sql, params, (err,row)=> err ? reject(err) : resolve(row)));
const all = (sql, params=[]) => new Promise((resolve,reject) =>
  db.all(sql, params, (err,rows)=> err ? reject(err) : resolve(rows)));

db.serialize(async () => {
  db.run("PRAGMA foreign_keys = ON");
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer',
    active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS cars (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, model_year INTEGER,
    registration_no TEXT UNIQUE, category TEXT, seats INTEGER DEFAULT 5,
    daily_rate REAL NOT NULL, late_fee_per_day REAL NOT NULL DEFAULT 2000,
    image_url TEXT, status TEXT NOT NULL DEFAULT 'available',
    notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, car_id INTEGER NOT NULL,
    pickup_date TEXT NOT NULL, return_date TEXT NOT NULL, actual_return_date TEXT,
    daily_rate REAL NOT NULL, rental_days INTEGER NOT NULL, rental_total REAL NOT NULL,
    late_days INTEGER NOT NULL DEFAULT 0, fine_total REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'confirmed', payment_status TEXT NOT NULL DEFAULT 'unpaid',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id), FOREIGN KEY(car_id) REFERENCES cars(id)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER NOT NULL, amount REAL NOT NULL,
    type TEXT NOT NULL, method TEXT DEFAULT 'demo', status TEXT DEFAULT 'recorded',
    paid_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(booking_id) REFERENCES bookings(id)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT, car_id INTEGER, title TEXT NOT NULL,
    amount REAL NOT NULL, expense_date TEXT NOT NULL, notes TEXT,
    FOREIGN KEY(car_id) REFERENCES cars(id)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS activity_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, action TEXT NOT NULL,
    details TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS employee_salaries (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount REAL NOT NULL, pay_date TEXT NOT NULL, notes TEXT, FOREIGN KEY(user_id) REFERENCES users(id))`);
  db.run(`CREATE TABLE IF NOT EXISTS damage_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, booking_id INTEGER NOT NULL, description TEXT NOT NULL, fine_amount REAL DEFAULT 0, photo_url TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(booking_id) REFERENCES bookings(id))`);
  db.run(`CREATE TABLE IF NOT EXISTS admin_profile (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT, email TEXT, phone TEXT, photo_url TEXT, office_address TEXT)`);
  db.run(`INSERT OR IGNORE INTO admin_profile(id,name,email,phone,photo_url,office_address) VALUES(1,'Ayesha Khan','admin@driveease.pk','','','DriveEase Demo Office, Gulgasht Colony, Multan, Pakistan')`);

  const count = await get("SELECT COUNT(*) AS n FROM users");
  if (count.n === 0) {
    const hash = await bcrypt.hash("ChangeMe123!", 10);
    await run("INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,?)",
      ["Ayesha Khan","admin@driveease.pk","",hash,"head_admin"]);
  }
  const carCount = await get("SELECT COUNT(*) AS n FROM cars");
  if (carCount.n === 0) {
    const samples = [
      ["Toyota Corolla","2022","DRV-001","Sedan",5,6500,2000,"https://images.unsplash.com/photo-1623869675781-80aa31012a5a?auto=format&fit=crop&w=900&q=80"],
      ["Honda Civic","2023","DRV-002","Sedan",5,8000,2500,"https://images.unsplash.com/photo-1590362891991-f776e747a588?auto=format&fit=crop&w=900&q=80"],
      ["Suzuki Alto","2022","DRV-003","Hatchback",4,4000,1200,"https://images.unsplash.com/photo-1511919884226-fd3cad34687c?auto=format&fit=crop&w=900&q=80"],
      ["Toyota Yaris","2023","DRV-004","Sedan",5,6000,1800,"https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&q=80"],
      ["Kia Sportage","2022","DRV-005","SUV",5,10000,3000,"https://images.unsplash.com/photo-1519641471654-76ce0107ad1b?auto=format&fit=crop&w=900&q=80"],
      ["Honda City","2021","DRV-006","Sedan",5,5500,1500,"https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=900&q=80"]
    ];
    for (const c of samples) await run(
      "INSERT INTO cars(name,model_year,registration_no,category,seats,daily_rate,late_fee_per_day,image_url) VALUES(?,?,?,?,?,?,?,?)", c);
  }
});

function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:"Please log in first."}); next(); }
function roles(...allowed){ return (req,res,next)=> {
  if(!req.session.user) return res.status(401).json({error:"Please log in first."});
  if(!allowed.includes(req.session.user.role)) return res.status(403).json({error:"You do not have permission for this action."});
  next();
};}
async function logAction(req, action, details=""){
  if(req.session.user) await run("INSERT INTO activity_logs(user_id,action,details) VALUES(?,?,?)",[req.session.user.id,action,details]);
}
const staffRoles = ["head_admin","manager","booking_officer","accountant","car_inspector"];

app.get("/api/health", (req,res)=>res.json({ok:true, app:"DriveEase"}));
app.get("/api/me", (req,res)=>res.json({user:req.session.user || null}));

app.post("/api/register", async (req,res)=>{
  try{
    const {name,email,phone,password}=req.body;
    if(!name || !email || !password || password.length<8) return res.status(400).json({error:"Name, email and password (at least 8 characters) are required."});
    const hash=await bcrypt.hash(password,10);
    const result=await run("INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,?)",[name.trim(),email.toLowerCase().trim(),phone||"",hash,"customer"]);
    req.session.user={id:result.id,name:name.trim(),email:email.toLowerCase().trim(),role:"customer"};
    res.json({ok:true,user:req.session.user});
  }catch(e){res.status(400).json({error:e.message.includes("UNIQUE")?"This email is already registered.":"Could not create account."});}
});
app.post("/api/login", async (req,res)=>{
  try{
    const email=(req.body.email||"").toLowerCase().trim();
    const user=await get("SELECT * FROM users WHERE email=? AND active=1",[email]);
    if(!user || !(await bcrypt.compare(req.body.password||"",user.password_hash))) return res.status(401).json({error:"Incorrect email or password."});
    req.session.user={id:user.id,name:user.name,email:user.email,role:user.role};
    await logAction(req,"LOGIN",user.email);
    res.json({ok:true,user:req.session.user});
  }catch(e){res.status(500).json({error:"Login failed."});}
});
app.post("/api/logout",auth,(req,res)=>req.session.destroy(()=>res.json({ok:true})));

app.get("/api/cars",async(req,res)=>{
  try{
    const cars=await all("SELECT c.*, CASE WHEN EXISTS(SELECT 1 FROM bookings b WHERE b.car_id=c.id AND b.status IN ('confirmed','active') AND date(b.pickup_date)<=date('now') AND date(b.return_date)>=date('now')) THEN 'rented' ELSE c.status END AS live_status FROM cars c ORDER BY c.id DESC");
    res.json(cars);
  }catch(e){res.status(500).json({error:"Could not load cars."});}
});
app.post("/api/cars",roles("head_admin","manager"),async(req,res)=>{
  try{
    const {name,model_year,registration_no,category,seats,daily_rate,late_fee_per_day,image_url}=req.body;
    if(!name || !daily_rate || Number(daily_rate)<=0) return res.status(400).json({error:"Car name and a valid daily rate are required."});
    const r=await run("INSERT INTO cars(name,model_year,registration_no,category,seats,daily_rate,late_fee_per_day,image_url) VALUES(?,?,?,?,?,?,?,?)",
      [name,model_year||null,registration_no||null,category||"Sedan",Number(seats)||5,Number(daily_rate),Number(late_fee_per_day)||2000,image_url||""]);
    await logAction(req,"ADD_CAR",name); res.json({ok:true,id:r.id});
  }catch(e){res.status(400).json({error:"Could not add car. Check that registration number is unique."});}
});
app.put("/api/cars/:id",roles("head_admin","manager"),async(req,res)=>{
  try{
    const {name,daily_rate,status,late_fee_per_day,image_url}=req.body;
    await run("UPDATE cars SET name=COALESCE(?,name),daily_rate=COALESCE(?,daily_rate),status=COALESCE(?,status),late_fee_per_day=COALESCE(?,late_fee_per_day),image_url=COALESCE(?,image_url) WHERE id=?",
      [name||null,daily_rate?Number(daily_rate):null,status||null,late_fee_per_day?Number(late_fee_per_day):null,image_url||null,req.params.id]);
    await logAction(req,"UPDATE_CAR",req.params.id);res.json({ok:true});
  }catch(e){res.status(400).json({error:"Could not update car."});}
});

app.post("/api/bookings",auth,async(req,res)=>{
  try{
    const carId=Number(req.body.car_id), pickup=req.body.pickup_date, ret=req.body.return_date;
    if(!carId||!pickup||!ret||ret<pickup) return res.status(400).json({error:"Choose a car and valid pickup/return dates."});
    const car=await get("SELECT * FROM cars WHERE id=?",[carId]);
    if(!car || car.status!=="available") return res.status(400).json({error:"This car is not available."});
    const overlap=await get(`SELECT id FROM bookings WHERE car_id=? AND status IN ('confirmed','active')
      AND date(pickup_date)<=date(?) AND date(return_date)>=date(?)`,[carId,ret,pickup]);
    if(overlap) return res.status(409).json({error:"This car is already booked for the selected dates."});
    const days=Math.max(1,Math.ceil((new Date(ret+"T00:00:00")-new Date(pickup+"T00:00:00"))/86400000)+1);
    const total=days*car.daily_rate;
    const r=await run(`INSERT INTO bookings(user_id,car_id,pickup_date,return_date,daily_rate,rental_days,rental_total,status,payment_status)
      VALUES(?,?,?,?,?,?,?,'confirmed','unpaid')`,[req.session.user.id,carId,pickup,ret,car.daily_rate,days,total]);
    await logAction(req,"CREATE_BOOKING","Booking #"+r.id);
    res.json({ok:true,booking_id:r.id,total,rental_days:days,message:"Booking created. Payment is not collected by this demo."});
  }catch(e){res.status(500).json({error:"Booking could not be created."});}
});
app.get("/api/my-bookings",auth,async(req,res)=>{
  const rows=await all(`SELECT b.*,c.name AS car_name,c.registration_no FROM bookings b JOIN cars c ON c.id=b.car_id WHERE b.user_id=? ORDER BY b.id DESC`,[req.session.user.id]);
  res.json(rows);
});
app.get("/api/bookings",roles("head_admin","manager","booking_officer","accountant","car_inspector"),async(req,res)=>{
  const rows=await all(`SELECT b.*,u.name AS customer_name,u.email,c.name AS car_name,c.registration_no FROM bookings b
    JOIN users u ON u.id=b.user_id JOIN cars c ON c.id=b.car_id ORDER BY b.id DESC`);
  res.json(rows);
});
app.post("/api/returns/:id",roles("head_admin","manager","car_inspector"),async(req,res)=>{
  try{
    const b=await get("SELECT b.*,c.late_fee_per_day FROM bookings b JOIN cars c ON c.id=b.car_id WHERE b.id=?",[req.params.id]);
    if(!b) return res.status(404).json({error:"Booking not found."});
    if(b.actual_return_date) return res.status(400).json({error:"This car has already been returned."});
    const actual=req.body.actual_return_date;
    if(!actual) return res.status(400).json({error:"Actual return date is required."});
    const late=Math.max(0,Math.ceil((new Date(actual+"T00:00:00")-new Date(b.return_date+"T00:00:00"))/86400000));
    const fine=late*b.late_fee_per_day;
    await run("UPDATE bookings SET actual_return_date=?,late_days=?,fine_total=?,status='returned' WHERE id=?",[actual,late,fine,b.id]);
    await run("UPDATE cars SET status='available' WHERE id=?",[b.car_id]);
    await logAction(req,"CAR_RETURNED",`Booking #${b.id}; late days ${late}; fine ${fine}`);
    res.json({ok:true,late_days:late,fine_total:fine});
  }catch(e){res.status(500).json({error:"Return could not be recorded."});}
});
app.post("/api/payments",roles("head_admin","manager","accountant"),async(req,res)=>{
  try{
    const {booking_id,amount,type}=req.body;
    if(!booking_id||!amount||Number(amount)<=0||!["rental","fine"].includes(type)) return res.status(400).json({error:"Enter a valid payment."});
    const b=await get("SELECT * FROM bookings WHERE id=?",[booking_id]);
    if(!b) return res.status(404).json({error:"Booking not found."});
    await run("INSERT INTO payments(booking_id,amount,type,method,status) VALUES(?,?,?,'manual-demo','recorded')",[booking_id,Number(amount),type]);
    if(type==="rental") await run("UPDATE bookings SET payment_status='paid' WHERE id=?",[booking_id]);
    await logAction(req,"RECORD_PAYMENT",`Booking #${booking_id}; ${type}; ${amount}`);
    res.json({ok:true,message:"Payment record saved (demo/manual record only; no money transferred)."});
  }catch(e){res.status(500).json({error:"Could not record payment."});}
});
app.post("/api/expenses",roles("head_admin","manager","accountant"),async(req,res)=>{
  try{
    const {car_id,title,amount,expense_date,notes}=req.body;
    if(!title||!amount||Number(amount)<=0||!expense_date) return res.status(400).json({error:"Title, amount and date are required."});
    await run("INSERT INTO expenses(car_id,title,amount,expense_date,notes) VALUES(?,?,?,?,?)",[car_id||null,title,Number(amount),expense_date,notes||""]);
    await logAction(req,"ADD_EXPENSE",`${title}: ${amount}`);res.json({ok:true});
  }catch(e){res.status(500).json({error:"Could not save expense."});}
});
app.get("/api/reports",roles("head_admin","manager","accountant"),async(req,res)=>{
  const totals=await get(`SELECT
    (SELECT COUNT(*) FROM cars) AS total_cars,
    (SELECT COUNT(*) FROM cars WHERE status='available') AS available_cars,
    (SELECT COUNT(*) FROM bookings) AS total_bookings,
    (SELECT COALESCE(SUM(amount),0) FROM payments) AS recorded_payments,
    (SELECT COALESCE(SUM(fine_total),0) FROM bookings) AS fines_assessed,
    (SELECT COALESCE(SUM(amount),0) FROM expenses) AS expenses`);
  const perCar=await all(`SELECT c.id,c.name,c.registration_no,COUNT(b.id) AS total_bookings,
    COALESCE(SUM(b.rental_days),0) AS rental_days,COALESCE(SUM(b.rental_total),0) AS rental_revenue,
    COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.car_id=c.id),0) AS expenses,
    COALESCE(SUM(b.rental_total),0)-COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.car_id=c.id),0) AS net_before_other_costs
    FROM cars c LEFT JOIN bookings b ON b.car_id=c.id GROUP BY c.id ORDER BY c.name`);
  const yearly=await all(`SELECT strftime('%Y',created_at) AS year,COUNT(*) AS bookings,COALESCE(SUM(rental_total),0) AS revenue
    FROM bookings GROUP BY strftime('%Y',created_at) ORDER BY year DESC`);
  res.json({totals,perCar,yearly});
});
app.get("/api/employees",roles("head_admin","manager"),async(req,res)=>{
  res.json(await all("SELECT id,name,email,phone,role,active,created_at FROM users WHERE role!='customer' ORDER BY id"));
});
app.post("/api/employees",roles("head_admin"),async(req,res)=>{
  try{
    const {name,email,phone,password,role}=req.body;
    if(!name||!email||!password||password.length<8||!["manager","booking_officer","accountant","car_inspector"].includes(role))
      return res.status(400).json({error:"Provide valid employee details, role and password (8+ characters)."});
    const hash=await bcrypt.hash(password,10);
    const r=await run("INSERT INTO users(name,email,phone,password_hash,role) VALUES(?,?,?,?,?)",[name,email.toLowerCase(),phone||"",hash,role]);
    await logAction(req,"ADD_EMPLOYEE",`${name} (${role})`);res.json({ok:true,id:r.id});
  }catch(e){res.status(400).json({error:"Employee email already exists or details are invalid."});}
});
app.get("/api/logs",roles("head_admin","manager"),async(req,res)=>{
  res.json(await all(`SELECT l.*,u.name AS user_name FROM activity_logs l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 100`));
});

app.get("/api/profile",auth,async(req,res)=>res.json(await get("SELECT * FROM admin_profile WHERE id=1")));
app.put("/api/profile",roles("head_admin"),async(req,res)=>{const {name,email,phone,photo_url,office_address}=req.body;await run("UPDATE admin_profile SET name=?,email=?,phone=?,photo_url=?,office_address=? WHERE id=1",[name||"Ayesha Khan",email||"",phone||"",photo_url||"",office_address||"DriveEase Demo Office, Multan, Pakistan"]);res.json({ok:true});});
app.get("/api/salaries",roles("head_admin","manager","accountant"),async(req,res)=>res.json(await all("SELECT s.*,u.name AS employee_name FROM employee_salaries s JOIN users u ON u.id=s.user_id ORDER BY pay_date DESC")));
app.post("/api/salaries",roles("head_admin","accountant"),async(req,res)=>{const {user_id,amount,pay_date,notes}=req.body;if(!user_id||Number(amount)<=0||!pay_date)return res.status(400).json({error:"Employee, salary and date are required."});await run("INSERT INTO employee_salaries(user_id,amount,pay_date,notes) VALUES(?,?,?,?)",[user_id,Number(amount),pay_date,notes||""]);await logAction(req,"SALARY_RECORDED",`Employee ${user_id}: ${amount}`);res.json({ok:true});});
app.post("/api/damages/:id",roles("head_admin","manager","car_inspector"),async(req,res)=>{const {description,fine_amount,photo_url}=req.body;if(!description)return res.status(400).json({error:"Damage details are required."});await run("INSERT INTO damage_reports(booking_id,description,fine_amount,photo_url) VALUES(?,?,?,?)",[req.params.id,description,Number(fine_amount)||0,photo_url||""]);if(Number(fine_amount)>0)await run("UPDATE bookings SET fine_total=fine_total+? WHERE id=?",[Number(fine_amount),req.params.id]);await logAction(req,"DAMAGE_RECORDED",`Booking #${req.params.id}; fine ${fine_amount||0}`);res.json({ok:true});});
app.get("/api/search",roles("head_admin","manager","booking_officer","accountant","car_inspector"),async(req,res)=>{const q=`%${(req.query.q||"").trim()}%`;const [users,carRows,bookings]=await Promise.all([all("SELECT id,name,email,phone FROM users WHERE role='customer' AND (name LIKE ? OR email LIKE ? OR phone LIKE ?) LIMIT 30",[q,q,q]),all("SELECT id,name,registration_no FROM cars WHERE name LIKE ? OR registration_no LIKE ? LIMIT 30",[q,q]),all("SELECT b.id,u.name AS customer,c.name AS car,b.status,b.pickup_date FROM bookings b JOIN users u ON u.id=b.user_id JOIN cars c ON c.id=b.car_id WHERE CAST(b.id AS TEXT) LIKE ? OR u.name LIKE ? OR c.name LIKE ? LIMIT 30",[q,q,q])]);res.json({customers:users,cars:carRows,bookings});});
app.get("*",(req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`DriveEase running at http://localhost:${PORT}`));
