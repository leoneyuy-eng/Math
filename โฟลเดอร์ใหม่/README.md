# Math Hop

เว็บเกมคณิตศาสตร์ภาษาไทย สร้างด้วย React + TypeScript + Vite มีโหมดฝึกเล่น, เข้าสู่ระบบ Google, สถานะออนไลน์, กระดาษทด และอันดับ 8 หมวด

## พัฒนาในเครื่อง

```sh
pnpm install
Copy-Item .env.example .env.local
pnpm dev
```

หากยังไม่กรอก Firebase config เกมจะเปิดเป็นโหมดฝึกในเครื่อง ผู้เล่นยังทำโจทย์ได้ แต่ Google Login, ตัวเลขออนไลน์ และอันดับจะยังไม่เปิด

## เชื่อมต่อ Firebase

1. สร้าง Firebase project แล้วเพิ่ม Web App จากนั้นกรอกค่าที่ได้ลง `.env.local` โดยใช้ชื่อตัวแปรตาม `.env.example`.
2. เปิดใช้ Authentication providers: **Anonymous** สำหรับสถานะผู้เยี่ยมชม และ **Google** สำหรับบัญชีที่ส่งคะแนนเข้าอันดับ.
3. เพิ่มโดเมนเว็บ (เช่น `leoneyuy-eng.github.io`) ใน Firebase Authentication authorized domains.
4. สร้าง Realtime Database และ Firestore ใน region ใกล้ผู้เล่น จากนั้น deploy functions และ security rules:

   ```sh
   pnpm install
   pnpm --dir functions install
   pnpm dlx firebase-tools login
   pnpm dlx firebase-tools use --add
   pnpm deploy:functions
   ```

   Cloud Functions ต้องใช้ Firebase Blaze ซึ่งผูก Cloud Billing; budget alerts เป็นเพียงการแจ้งเตือน ไม่ได้จำกัดยอดใช้จ่าย [รายละเอียดและแนวทางคุมค่าใช้จ่าย](https://firebase.google.com/docs/functions/faq-and-troubleshooting).

5. ตั้ง GitHub repository variables ให้ตรงกับตัวแปร `VITE_FIREBASE_*` ใน `.env.example` แล้วไปที่ **Settings → Pages → Build and deployment → GitHub Actions**; workflow จะ build และ deploy ไป GitHub Pages เมื่อ push เข้า `main`.

Cloud Functions เป็นผู้สร้างและตรวจโจทย์ของรอบจัดอันดับ ส่วน Firestore rules ปิดการเขียนคะแนนจาก browser โดยตรง รอบที่เล่นแบบ guest จะไม่สร้างรายการอันดับ

## การสร้างไฟล์สำหรับ deploy

```sh
pnpm build
```

ไฟล์เว็บที่ build แล้วจะอยู่ใน `dist/`; ฟังก์ชัน Firebase อยู่ใน `functions/`.
