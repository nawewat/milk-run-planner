# Milk Run Planner API (Backend)

> **สถานะ: พักไว้** ตอนนี้เว็บใช้ Firebase แพ็กเกจฟรีโดยไม่ต้องมี backend โค้ดนี้เก็บไว้ใช้เมื่อพร้อมเชื่อม ERP

ช่องทางให้ระบบอื่น เช่น ERP ส่งหรือดึงข้อมูล รันบน Firebase Cloud Functions และใช้ข้อมูลชุดเดียวกับหน้าเว็บ
(รูปแบบข้อมูลอยู่ที่ `../shared/datasetFormat.ts`)

## Endpoints

Base URL: `https://asia-southeast1-<project-id>.cloudfunctions.net/api`

| Method | Path | ใช้ทำอะไร |
|---|---|---|
| GET | `/health` | เช็กว่า API ทำงาน (ไม่ต้องล็อกอิน) |
| GET | `/v1/me` | ข้อมูลบัญชีที่ล็อกอิน |
| GET | `/v1/datasets/{name}` | อ่านข้อมูล: `orders`, `fgMaster`, `boxMaster`, `settings`, `palletPatterns` |
| PUT | `/v1/orders` | แทนที่ออเดอร์ทั้งหมด เช่น ส่งมาจาก ERP |

ทุก `/v1` ต้องส่ง header `Authorization: Bearer <Firebase ID token>` ของบัญชีที่**อนุมัติแล้ว**

ตัวอย่างส่งออเดอร์:

```json
PUT /v1/orders
{
  "baseRevision": 12,
  "rows": [
    { "id": "erp-001", "fgCode": "FG-1001", "partName": "Bracket", "qtyBox": 20,
      "binTime": "08:00", "deliveryPoint": "7D", "date": "2026-12-14" }
  ]
}
```

- `baseRevision` ใส่หรือไม่ใส่ก็ได้ ถ้าใส่และข้อมูลถูกแก้ไปแล้ว จะได้ `409 conflict` กลับมา ข้อมูลจะไม่ถูกเขียนทับ
- ระบบเก็บออเดอร์ชุดก่อนหน้าไว้ 1 ชุดเสมอ (ปุ่ม “ย้อนการบันทึกล่าสุด” ในหน้าเว็บ)

## Deploy

1. เปลี่ยนโปรเจกต์ Firebase เป็นแพ็กเกจ **Blaze** (Console → Usage and billing)
2. ที่ root ของโปรเจกต์:
   ```bash
   cp .firebaserc.example .firebaserc     # แก้ project id
   cd backend && npm install && cd ..
   npx firebase-tools deploy --only functions,firestore:rules
   ```

## พัฒนา

```bash
npm install
npm test          # ทดสอบ API (ไม่ต้องต่อ Firebase)
npm run typecheck
npm run build     # รวมโค้ดไว้ที่ lib/index.js
```

## งานต่อเมื่อจะเชื่อม ERP จริง

- **กุญแจ API สำหรับเครื่อง:** ตอนนี้ใช้ ID token ของคน ถ้า ERP ต้องเรียกเองอัตโนมัติ ควรเพิ่ม API key แยกต่อระบบ
- **อัปเดตหน้าเว็บทันที:** หน้าเว็บโหลดข้อมูลครั้งเดียวตอนเปิด ถ้า ERP ส่งออเดอร์เข้ามาระหว่างที่หน้าเว็บเปิดอยู่ ต้องกดรีเฟรชก่อนจึงจะเห็น
  ควรเพิ่มการฟังข้อมูลแบบ realtime และเตือนก่อนบันทึกทับ
- **รูปแบบไฟล์ ERP:** ต้องรู้ว่า ERP ส่งข้อมูลแบบไหน (API, CSV, ฐานข้อมูล) เพื่อเขียนตัวแปลงให้
