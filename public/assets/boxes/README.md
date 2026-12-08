# Static Box Textures (`public/assets/boxes/`)

โฟลเดอร์นี้ใช้สำหรับวางไฟล์รูปภาพพื้นผิวกล่องจริง (`.png`, `.jpg`, `.jpeg`, `.webp`) เพื่อแสดงบนโมเดล 3D ของระบบ Milk Run Load Planner & 3D Palletization โดยอัตโนมัติทั้งบนเครื่องพัฒนาและบน GitHub Pages (`/milk-run-planner/`).

## วิธีใช้งาน (How to Use)

1. วางไฟล์รูปภาพลงในโฟลเดอร์นี้ เช่น:
   - `public/assets/boxes/BLACK-front.png` (ด้านหน้าติด Label ของกล่องดำ)
   - `public/assets/boxes/BLACK-side.png` (ด้านข้างของกล่องดำ)
   - `public/assets/boxes/CB1-front.webp` (ด้านหน้ากล่องกระดาษ CB1)
   - `public/assets/boxes/SKU-A101-front.jpg` (รูปเฉพาะรหัส SKU)
2. ในหน้า **ตั้งค่ารูปลักษณ์กล่อง (Box Appearance & Texture Studio)** ของแอป สามารถ:
   - **อัปโหลดรูปภาพโดยตรง** (ระบบจะย่อขนาดไม่เกิน `512px` และเก็บใน `localStorage` ของเบราว์เซอร์) หรือ
   - **อ้างอิงไฟล์ static จากโฟลเดอร์นี้** โดยใส่ path แบบ relative เช่น:
     - `assets/boxes/BLACK-front.png`
     - `assets/boxes/CB1-front.webp`
3. ระบบจะเติม `BASE_URL` (`/milk-run-planner/`) ให้อัตโนมัติผ่าน `resolveAssetUrl()` เพื่อให้โหลดภาพได้ถูกต้องบน GitHub Pages

## แนวทางการเตรียมไฟล์ภาพ (Recommended Texture Specs)

- **ความละเอียดแนะนำ:** `256×256` ถึง `512×512` พิกเซล (ขนาดไฟล์เล็ก โหลดเร็วบนเว็บ 3D)
- **รูปแบบที่รองรับ:** `.png` (รองรับพื้นหลังโปร่งใส), `.webp`, `.jpg` / `.jpeg`
- **การวางด้านหน้า (`frontImageUrl`):** จะถูกแมปไปยังด้านที่หันออกขอบนอกพาเลท (`labelEdge`: front/back/left/right) โดยอัตโนมัติ
- **การวางด้านข้าง (`sideImageUrl`):** จะถูกแมปไปยังผนังด้านข้างและด้านหลังของกล่อง
