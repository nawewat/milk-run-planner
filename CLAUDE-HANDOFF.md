# Milk Run Planner — ส่งต่องานให้ Claude Code

ตรวจเมื่อ 12 ธันวาคม 2026 UTC จาก repository `nawewat/milk-run-planner` เอกสารนี้บันทึกไว้บน branch `docs/claude-handoff` สำหรับอ้างอิง เริ่มแก้งานบน branch ใหม่จาก `origin/main` ตัวอย่างที่ใช้ตรวจเป็นข้อมูลจำลองทั้งหมด

## 1. รุ่นที่ใช้งานและงานใน workspace

| ตำแหน่ง | Branch / Revision | สถานะ |
|---|---|---|
| `/workspace/milk-run-pai-preview` | `review/pai-pallet-builder` ที่ `867688dcf776e1a71038312cf45f50fd19938824` | `git status -sb` แสดง `M HANDOVER.md` เพียงไฟล์เดียว เป็นการแก้เอกสารที่ยังไม่ได้ stage ไม่มีไฟล์แอปที่แก้ค้างหรือ untracked |
| `/workspace/milk-run-planner` | `work` ที่ `5886910741137687c78bef03d6f70b5885382063` | สะอาด แต่เก่ากว่ารุ่นใช้งาน |
| `/tmp/pai-baseline-db` | Detached HEAD ที่ `bda14badc30496e8ae9855e48b258fd1d19b8c49` | สะอาด เป็นฐานเปรียบเทียบเดิม |
| GitHub `main` และ local `origin/main` | ทั้งคู่ที่ `867688dcf776e1a71038312cf45f50fd19938824` | ตรวจจาก `git ls-remote origin refs/heads/main` เทียบกับ `git rev-parse origin/main` |
| GitHub Pages | `867688d` | Workflow สำเร็จ และ deployment `8486705762` ยืนยันสถานะ `success` เมื่อ 2026-12-12 00:24:38 UTC |

[เว็บ GitHub Pages](https://nawewat.github.io/milk-run-planner/) · [Workflow สำหรับรุ่น 867688d](https://github.com/nawewat/milk-run-planner/actions/runs/48905405990)

ตรวจ deployment ผ่าน GitHub API โดยตรง การเปิด URL สาธารณะจาก Cloud Runtime รอบนี้เจอ proxy ปฏิเสธ CONNECT (403) จึงยืนยันรุ่นที่เผยแพร่ผ่านสถานะ deployment และใช้ production build ของ commit เดียวกันตรวจ UI ในเครื่อง

- **ขึ้นเว็บแล้ว** ฐานข้อมูลออเดอร์ IndexedDB และการกู้ข้อมูลจาก `c4832c3` อยู่ในประวัติของรุ่นล่าสุด ส่วน `867688d` รวมธีมและโลโก้ใหม่, dropdown/ช่องแนะนำและการปรับมือถือ, ปฏิทินที่กำหนดสีตามธีม, รูปกล่อง 3D แบบนิ่งในรายการ Supplier และ Rack วางพื้นรถพร้อมช่องงาคู่
- **เฉพาะ workspace / preview** `HANDOVER.md` มีเพิ่ม 7 บรรทัดสำหรับประวัติพรีวิวสี โลโก้ dropdown และปฏิทิน ข้อความเดิมที่บอกว่ายังเป็นพรีวิวอ้างถึงช่วงก่อน `867688d` ไฟล์ HTML เช่น `mobile-review.html` และ `rack-forklift-preview.html` อยู่ใน `/workspace/shared/downloads/pai-pallet-preview` เป็นไฟล์ทดสอบนอก Git ซึ่งใช้ storage แยก ไม่ต้องคัดลอกกลับเข้า repo
- **ยังต้องแก้** การปิดปฏิทินเมื่อปุ่มเปิดถูกบังบนหน้าจอสั้น และคำเรียกด้าน/ป้ายกำกับในผังภาษาไทยตามผลด้านล่าง

ไม่ต้องย้าย patch แอปจาก worktree เดิม งานแอปทุกชิ้นข้างต้นอยู่ใน commit บน `origin/main` แล้ว หากต้องอ่านบันทึกท้องถิ่น ใช้ `git -C /workspace/milk-run-pai-preview diff -- HANDOVER.md` โดยคงไฟล์นั้นไว้ในที่เดิม

## 2. เริ่มรอบถัดไปบน branch แยก

หากใช้ workspace เดิม ให้เลือก path และชื่อ branch ใหม่ที่ยังไม่ถูกใช้ คำสั่งตัวอย่างสำหรับ Claude รอบถัดไป

```bash
git -C /workspace/milk-run-pai-preview status -sb
git -C /workspace/milk-run-pai-preview fetch origin main
git -C /workspace/milk-run-pai-preview worktree add -b fix/qa-calendar-pallet-labels /workspace/milk-run-claude origin/main
cd /workspace/milk-run-claude
npm install
npm run typecheck
npm test
npm run build
npm run dev -- --host 127.0.0.1
```

หากใช้เครื่องอื่น ให้เปิด checkout ใหม่ของ `nawewat/milk-run-planner` ที่ `origin/main` แล้วสร้าง branch สำหรับ QA ใช้ URL ที่ Vite แสดง โดยแอปตั้ง base path เป็น `/milk-run-planner/` ใช้ `npm install` สำหรับ checkout นี้เพราะไม่มี lockfile ใน Git

**ผลก่อนแก้ที่ Codex รันจริง** ใช้ Node v24.22.3 และ npm 11.19.1 กับ dependencies ที่มีอยู่ใน worktree `867688d`

| คำสั่ง | ผล |
|---|---|
| `npm run typecheck` | ผ่าน ทั้ง `tsconfig.app.json` และ `tsconfig.node.json` |
| `npm test` | ผ่าน 24/24 จาก `src/engine/__tests__/engine.test.ts` 19 ข้อ และ `src/utils/__tests__/excelIO.test.ts` 5 ข้อ |
| `npm run build` | ผ่าน ได้ bundle `index-gfZ2d3L0.js` มีคำเตือนเดิมว่า JS chunk เกิน 500 kB |
| `git status -sb` หลังตรวจ | มีเฉพาะ `HANDOVER.md` ที่แก้ค้างอยู่เหมือนก่อนตรวจ |

## 3. QA ที่ตรวจซ้ำแล้วกับ 867688d

ตรวจด้วย Chromium headless ผ่าน production build ที่รันจาก `npm run preview` ใช้ browser profile ใหม่บน localhost จำลอง viewport และปิดการโหลด Google Fonts ในรอบตรวจเพราะคำขอค้างในสภาพแวดล้อมนี้ ยังไม่ได้ทดสอบ Safari บน iPhone จริง

### QA 1 — ปฏิทินทับปุ่มเปิดและขาดปุ่มปิดบน 320 × 568

**ยืนยันแล้วในหน้าภาพรวมภาษาไทย** ที่ตำแหน่งเริ่มหน้า แตะปุ่มที่มีชื่อสำหรับการเข้าถึง “เลือกวันที่จัดส่ง” (ข้อความบนปุ่ม “ทุกวันที่”) แล้วแตะ “เดือนถัดไป” เดือนเปลี่ยนจากธันวาคม 2026 เป็นมกราคม 2027 ขณะที่ตัวกรองยังเป็น “ทุกวันที่” ตำแหน่งปฏิทินอยู่ช่วง y=8–361 และตัวเปิดอยู่ y=226–264 จึงทับปุ่มทั้งก่อนและหลังข้ามเดือน ไม่มีปุ่มปิดที่เห็นได้ ปุ่ม “ทุกวันที่” เป็นคำสั่งเปลี่ยนตัวกรอง ในการทดสอบ Escape ปิดได้โดยค่าวันที่ไม่เปลี่ยนและ focus กลับไปที่ปุ่มเดิม หลังเลื่อนหน้าลง 105 px ปฏิทินเปิดใต้ปุ่มได้ แสดงว่าอาการทับขึ้นกับพื้นที่เหนือ/ใต้ปุ่ม

**จุดอ่านโค้ด** `src/components/shared/DatePicker.tsx` ใน `DatePicker` ดู `place` ใน `useLayoutEffect`, `shiftMonth`, `select`, ตัวจัดการ Escape และ dismiss ภายนอก ปฏิทินใช้ portal ไปที่ `document.body`, `position: fixed` และคำนวณจาก `visualViewport` เมื่อจอสูงไม่พอสำหรับด้านใดด้านหนึ่ง โค้ดจำกัดความสูงด้วย viewport ทั้งจอและ clamp ตำแหน่ง จึงยังคร่อมปุ่มได้ ตรวจทางเข้าที่ `DashboardView.tsx` และ `OrdersView.tsx` (ตัวกรอง วันที่นำเข้าหลายรายการ และฟอร์ม) รวมสไตล์ `.picker-calendar` และ `.calendar-day` ใน `src/index.css`

**เกณฑ์รับงาน** เปิดและเปลี่ยนเดือนบนจอสั้นได้โดยยังมีทางปิดที่เห็นและแตะได้ชัด พร้อมชื่อที่อ่านได้ด้วยโปรแกรมอ่านหน้าจอ การยกเลิกไม่เรียก `onChange` และคืน focus ให้ตัวเปิดเดิม คงการเลือกวันจริง ปุ่ม “ทุกวันที่” และ Escape ตรวจกล่องโต้ตอบฟอร์มเพื่อให้การปิดปฏิทินไม่ปิดฟอร์มตามไปด้วย

### QA 2 — ป้ายด้านและชื่อสำหรับโปรแกรมอ่านหน้าจอยังเป็นอังกฤษในโหมดไทย

**ยืนยันแล้ว** เปิดจำลองพาเลต Supplier ทดสอบแล้วเพิ่ม `TP-01` ตัวอย่างที่หัน Tag ออกด้านซ้าย ที่ 320, 390, 768 และ 1366 px ผัง 2D แสดง `LEFT (1.20m)` และด้านอื่นเป็นอังกฤษ กล่องมี accessible name `TP-01 · 0.55 × 0.40 × 0.25 m · Tag left` ทุกขนาด ส่วน `LEFT (x=0)` ยืนยันว่าแสดงในแผง 3D ที่ 1366 px ในรอบนี้ และพบข้อความตรงกันในโค้ดของ 3D จอแคบเริ่มที่มุม 2D จึงไม่เห็นข้อความ 3D นี้พร้อมกัน

**จุดอ่านโค้ด**

- `src/components/visualizer/InteractivePalletDeck.tsx` ดูข้อความด้านใน SVG, `aria-label` ของกล่อง, `<title>` ของรูปและป้าย และบรรทัดรายละเอียดกล่องที่เลือก
- `src/components/visualizer/Pallet3DView.tsx` ดู `LABEL_EDGE_SHORT`, `createFloorDecalTexture` และจุดเรียกใช้ใน tooltip/รายละเอียดกล่อง
- `src/components/visualizer/Pallet2DLayerView.tsx` มีข้อความด้านแยกสำหรับผังตรวจรถและใช้ `getLabelArrowBadge` ควรตรวจด้วยเมื่อแก้ข้อความที่แชร์กัน
- รวมข้อความแปลที่ `src/i18n/translations.ts` โดยคงค่า `LabelEdge` ในข้อมูลและระบบจัดวาง เช่น `left` และ `right`

**เกณฑ์รับงาน** โหมดไทยใช้คำสั้นที่บอกทิศและอ่านได้ เช่น “ซ้าย (x=0)” และ “ป้ายด้านซ้าย” ส่วน EN ใช้ข้อความสั้น เช่น “Left (x=0)” และ “Tag left” ตรวจข้อความบนผังและ accessible name ที่ 320/390/768/1366 px และบันทึกแยกว่าเป็นการจำลองหรือ Safari บน iPhone จริง

## 4. สิ่งที่ต้องรักษาและจุดที่แนะนำให้ตรวจถดถอย

รายการส่วนนี้เป็นข้อกำหนดและกรณีตรวจถดถอย มิใช่บั๊กที่ยืนยันใหม่

- **กติกาจัดวาง** ใช้พื้นที่ให้คุ้มโดยแยกจุดส่ง โดยเฉพาะ 7D กับ 7E พาเลตที่รองพาเลตอื่นต้องหน้าเรียบ อนุญาตผิวต่างระดับเป็นทางเลือกสุดท้ายเฉพาะพาเลตท้ายหรือชั้นบนสุด และห้ามซ้อนทับพาเลตนั้น ตรวจ `buildPalletDraftsForRound`, `isLayerSupportedBy`, `chooseOutwardLabelEdge` ใน `src/engine/palletizer.ts`, `findPalletStackBlock` ใน `src/engine/palletStacking.ts` และ `allocatePalletsToTrucks` ใน `src/engine/loadBalancer.ts`
- **รายการ Supplier** คงรูปกล่องจากมุมด้านหน้าเฉียงแบบนิ่งที่เห็นทั้งใบของโมเดลเดียวกับหน้าข้อมูลกล่อง `FixedBoxThumbnail` และ `makePreviewBox` ใน `src/components/visualizer/Box3DPreview.tsx` ใช้ `BoxTextureFactory.createLoadModel` คงการลากจากรายการ การกดเพิ่ม และการหมุนกล่องบนผังใน `PalletSimulatorView.tsx` และ `InteractivePalletDeck.tsx`
- **Rack** `isRackType` ใน `src/types/rack.ts` ใช้ประเภทกล่องตรวจ Rack ส่วน `buildRackFloorDrafts` และ `rackFloorObstacles` ใน `palletizer.ts` ใช้ขนาดพื้นรถจริงในแผน วางชั้นเดียวแยกจุดส่ง และหลบซุ้มล้อสำหรับรถวางพื้นที่เปิดตัวเลือกซุ้มล้อ `packBinTimeRound` ไม่นำ Rack เข้า pallet pattern และ `allocatePalletsToTrucks` จัดงาน Rack แยกคันจากงานพาเลตเมื่อมีทั้งคู่ในรอบเดียวกัน ข้อจำกัดคือยังจัด Rack กับพาเลตบนพื้นรถคันเดียวกันไม่ได้ ฐานช่องงาคู่เป็นส่วนหนึ่งของโมเดล 3D ใน `rackFrame` (`src/components/visualizer/rackModel.ts`) และ `createLoadModel` (`textureFactory.ts`) ขนาดช่องงาเป็นสัดส่วนในโมเดล ไม่มีการตรวจขนาดงาหรือการรับน้ำหนักจริง แค่ตรวจภาพใน `Truck3DView.tsx` หากมีผลกระทบจากงาน QA รอบนี้ คง Rack อยู่นอกผังบันทึกแบบพาเลต
- **ข้อมูลและ Excel** คงหัวคอลัมน์เดิม ตรวจ `parseOrderExcelOrCsv`, `createMasterOrderTemplate`, `exportPlanToExcel` ใน `src/utils/excelIO.ts` และใช้ข้อมูลจำลองหากต้องตรวจ round-trip หรือบันทึกแล้วเปิดใหม่ ใน `src/data/orderDatabase.ts` มี `openOrders`, `writeOrders`, `previousOrders` สำหรับเปิด บันทึกใน transaction และกู้ snapshot ก่อนหน้า ส่วน `src/App.tsx` เรียกงานบันทึก/กู้ข้อมูล การบันทึกและเปิดใหม่เป็นรายการตรวจถดถอย ในรอบส่งต่อนี้ไม่ได้ทดสอบซ้ำ
- **จบงาน** รัน typecheck, unit tests และ build ก่อนและหลังแก้ สรุปสภาพจอและภาษา พร้อมภาพ 320 × 568 ของปฏิทินและผังภาษาไทยให้ปายตรวจพรีวิวก่อนอนุมัติเผยแพร่

## Prompt สำหรับวางใน Claude Code

```text
อ่าน CLAUDE-HANDOFF.md จาก branch docs/claude-handoff ของ nawewat/milk-run-planner (ในเครื่องใช้ git fetch origin docs/claude-handoff แล้ว git show FETCH_HEAD:CLAUDE-HANDOFF.md) และตรวจ HEAD, origin/main, git status ก่อนเริ่ม ใช้ branch/worktree แยกจาก origin/main (รุ่นที่ Codex ยืนยันคือ 867688d) เก็บงานและข้อมูลเดิมไว้ ใช้ข้อมูลจำลองเท่านั้น เริ่มจากทำซ้ำ QA สองข้อแล้วแก้เฉพาะ (1) ปฏิทินที่ 320×568 หลังแตะเดือนถัดไปให้ปิดได้ชัดเจนโดยไม่เปลี่ยนวันและคืน focus (2) แปลป้ายด้านกับชื่อสำหรับโปรแกรมอ่านหน้าจอในผังพาเลตเป็นไทย ส่วน EN ใช้คำสั้น รักษากติกา 7D/7E การซ้อน โมเดลกล่อง การลากและหมุนบนผัง เงื่อนไข Rack และหัวคอลัมน์ Excel ตามเอกสาร ทดสอบ 320/390/768/1366 px ทั้งสองภาษา แยกผลจำลองกับ Safari จริง และรัน typecheck, npm test, npm run build ก่อนและหลังแก้ ส่งภาพและพรีวิวให้ปายตรวจ หยุดก่อน push, PR, merge หรือ deploy
```
