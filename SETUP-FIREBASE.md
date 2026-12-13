# ตั้งค่า Firebase: ระบบล็อกอินและที่เก็บข้อมูลของแต่ละคน

ทำครั้งเดียวประมาณ 20–30 นาที ทำเสร็จแล้วเว็บจะมีหน้าเข้าสู่ระบบ ทุกคนสมัครเองได้ แต่ต้องรอคุณอนุมัติก่อนจึงจะใช้งานได้
ข้อมูลของแต่ละคน (ออเดอร์ ข้อมูล FG ข้อมูลกล่อง การตั้งค่า แพทเทิร์นพาเลท) เก็บแยกกันใน Firebase ของ Google

> ถ้ายังไม่ตั้งค่า เว็บจะยังใช้งานแบบเดิมได้ คือเก็บข้อมูลไว้ในเบราว์เซอร์แต่ละเครื่อง และไม่มีหน้าล็อกอิน

## โครงสร้างระบบ

```
หน้าเว็บ (Frontend)  ── src/       → GitHub Pages
        │  ล็อกอิน + อ่าน/เขียนข้อมูลของตัวเอง
        ▼
Firebase  ── Authentication (บัญชีผู้ใช้) + Firestore (ฐานข้อมูล) + firestore.rules (กฎสิทธิ์)
        ▲
        │  API สำหรับระบบอื่น เช่น ERP
API (Backend)  ── backend/   → Firebase Cloud Functions (เปิดใช้ทีหลังได้)

shared/  ── รูปแบบข้อมูลที่ทั้งหน้าเว็บและ API ใช้ร่วมกัน
```

## ขั้นที่ 1: สร้างโปรเจกต์ Firebase

1. เข้า https://console.firebase.google.com แล้วกด **Create a project / เพิ่มโปรเจกต์**
2. ตั้งชื่อ เช่น `milk-run-planner` ส่วน Google Analytics จะปิดก็ได้
3. รอจนสร้างเสร็จ

## ขั้นที่ 2: เปิดระบบล็อกอินด้วยอีเมล

1. เมนูซ้าย **Build → Authentication → Get started**
2. แท็บ **Sign-in method** → เลือก **Email/Password** → เปิด **Enable** (ช่องแรก) → **Save**
3. แท็บ **Settings → Authorized domains** → **Add domain** → ใส่ `nawewat.github.io`

## ขั้นที่ 3: สร้างฐานข้อมูล Firestore

1. เมนูซ้าย **Build → Firestore Database → Create database**
2. Location: เลือก **asia-southeast1 (Singapore)** เพราะใกล้ไทยที่สุด (เปลี่ยนทีหลังไม่ได้)
3. เลือก **Start in production mode** → **Create**
4. แท็บ **Rules** → ลบข้อความเดิมทั้งหมด → คัดลอกเนื้อหาไฟล์ `firestore.rules` ในโปรเจกต์นี้ไปวาง → **Publish**

## ขั้นที่ 4: เอาค่าเชื่อมต่อของเว็บ (Web config)

1. กดรูปเฟือง ⚙️ → **Project settings** → เลื่อนลงไปที่ **Your apps** → กดไอคอน **</>** (Web)
2. ตั้งชื่อแอป เช่น `milk-run-web` (ไม่ต้องติ๊ก Hosting) → **Register app**
3. จะเห็นค่าลักษณะนี้:
   ```js
   apiKey: "AIza...",
   authDomain: "milk-run-planner.firebaseapp.com",
   projectId: "milk-run-planner",
   storageBucket: "milk-run-planner.firebasestorage.app",
   messagingSenderId: "1234567890",
   appId: "1:1234567890:web:abc123"
   ```
   ค่าเหล่านี้**ไม่ใช่รหัสลับ** ใส่ในหน้าเว็บได้ตามปกติ ความปลอดภัยของข้อมูลมาจากกฎในขั้นที่ 3

## ขั้นที่ 5: ใส่ค่าใน GitHub

1. เข้า repository บน GitHub → **Settings → Secrets and variables → Actions** → แท็บ **Variables** → **New repository variable**
2. เพิ่มทีละตัว 6 ตัว:

| Name | Value (จากขั้นที่ 4) |
|---|---|
| `VITE_FIREBASE_API_KEY` | apiKey |
| `VITE_FIREBASE_AUTH_DOMAIN` | authDomain |
| `VITE_FIREBASE_PROJECT_ID` | projectId |
| `VITE_FIREBASE_APP_ID` | appId |
| `VITE_FIREBASE_STORAGE_BUCKET` | storageBucket |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | messagingSenderId |

3. รวมโค้ดเข้า `main` หรือสั่ง **Actions → Deploy → Run workflow** เว็บจะสร้างใหม่พร้อมหน้าล็อกอิน

## ขั้นที่ 6: ตั้งตัวเองเป็นผู้ดูแลระบบ (ทำครั้งเดียว)

1. เปิดเว็บ → **สมัครใช้งาน** ด้วยอีเมลของคุณ → จะขึ้นหน้า “รอผู้ดูแลระบบอนุมัติ”
2. ใน Firebase Console → **Firestore Database → Data** → คอลเลกชัน `users` → เลือกเอกสารที่มีอีเมลของคุณ
3. แก้ช่อง `status` เป็น `approved` และช่อง `role` เป็น `admin` (กดที่ค่าเดิมเพื่อแก้แล้ว Update)
4. กลับไปที่เว็บ หน้าเว็บจะเปิดเข้าแอปเอง และมีเมนู **ผู้ใช้งาน** ไว้อนุมัติคนอื่น

ถ้าเครื่องนี้เคยมีข้อมูลเก่าที่บันทึกไว้ในเบราว์เซอร์ เว็บจะถามว่าจะ “นำข้อมูลขึ้นบัญชี” ไหม

## การใช้งานประจำวัน

- คนใหม่สมัครเองที่หน้าเว็บ แล้วคุณเข้าเมนู **ผู้ใช้งาน** → กด **อนุมัติ** หรือ **ไม่อนุมัติ**
- **ระงับการใช้งาน**: คนนั้นเข้าแอปไม่ได้ทันที แต่ข้อมูลยังอยู่
- **ตั้งเป็นผู้ดูแล**: ให้คนอื่นช่วยอนุมัติได้
- ลืมรหัสผ่าน: กด “ลืมรหัสผ่าน” ที่หน้าเข้าสู่ระบบ ระบบจะส่งลิงก์ไปทางอีเมล
- มุมซ้ายล่างแสดงสถานะ 🟢 บันทึกแล้ว / 🟡 กำลังบันทึก… ถ้ายังเป็นสีเหลือง อย่าเพิ่งปิดหน้าเว็บ

## สิทธิ์ของข้อมูล (บังคับโดย `firestore.rules`)

| ใคร | ทำอะไรได้ |
|---|---|
| คนที่ยังไม่ได้อนุมัติ / ถูกระงับ | เห็นแค่สถานะของตัวเอง แตะข้อมูลไม่ได้ |
| ผู้ใช้ที่อนุมัติแล้ว | อ่าน/เขียนเฉพาะข้อมูลของตัวเอง |
| ผู้ดูแล | อนุมัติ/ระงับ/ตั้งผู้ดูแล แต่**ไม่เห็นข้อมูลงาน**ของคนอื่น |
| ทุกคน | แก้สถานะหรือสิทธิ์ของตัวเองไม่ได้ |

## ค่าใช้จ่าย

แพ็กเกจฟรี (Spark) พอสำหรับหน้าเว็บและระบบล็อกอิน: อ่าน 50,000 ครั้ง/วัน, เขียน 20,000 ครั้ง/วัน, พื้นที่ 1 GB
API ใน `backend/` (สำหรับ ERP) ต้องใช้แพ็กเกจ **Blaze** ซึ่งต้องผูกบัตร แต่ยังมีโควตาฟรีทุกเดือน ดู `backend/README.md`

## ทดสอบบนเครื่องตัวเอง (สำหรับนักพัฒนา)

```bash
npx firebase-tools emulators:start --only auth,firestore --project demo-milkrun
VITE_FIREBASE_API_KEY=demo VITE_FIREBASE_AUTH_DOMAIN=demo VITE_FIREBASE_PROJECT_ID=demo-milkrun \
VITE_FIREBASE_APP_ID=demo VITE_FIREBASE_EMULATOR_HOST=127.0.0.1 npm run dev
```
