import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';

import { downloadOrders, openOrders } from './data/orderDatabase';
import { ORDER_STORAGE_KEY } from './data/sampleData';
import { readFirebaseConfig } from './cloud/config';
const root = createRoot(document.getElementById('root')!);
const firebaseConfig = readFirebaseConfig();
if (firebaseConfig) {
  // Cloud mode: each person signs in and gets their own data. Firebase is loaded only here.
  import('./cloud/CloudRoot')
    .then(({ CloudRoot }) => root.render(<StrictMode><CloudRoot config={firebaseConfig} /></StrictMode>))
    .catch(error => root.render(<main role="alert">โหลดระบบเข้าสู่ระบบไม่สำเร็จ กรุณาเปิดหน้าใหม่ <p>{String(error)}</p></main>));
} else openOrders().then(initial => root.render(<StrictMode><App initial={initial} /></StrictMode>))
  .catch(error => root.render(<main role="alert">เปิดฐานข้อมูลไม่ได้ ข้อมูลเดิมยังอยู่ โปรดตรวจพื้นที่จัดเก็บและสิทธิ์ของเบราว์เซอร์ <p>{String(error)}</p><button className="btn-flat" onClick={() => {
    try {
      const raw = localStorage.getItem(ORDER_STORAGE_KEY);
      if (raw !== null) downloadOrders(raw, 'milk-run-legacy-raw.json');
      else window.alert('ไม่มีข้อมูลออเดอร์ในพื้นที่จัดเก็บเดิม');
    } catch { window.alert('อ่านข้อมูลเดิมไม่ได้'); }
  }}>ดาวน์โหลดข้อมูลเดิม</button></main>));
