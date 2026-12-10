# คู่มือปฏิบัติการแชตสด Website ↔ Telegram

คู่มือนี้บันทึก production และ staging แยกกัน ห้ามใส่ token, webhook secret, numeric chat ID หรือ numeric user ID ลงเอกสาร

## Production — เปิดใช้งาน 31 ต.ค. 2026

- เว็บไซต์จริง: `https://pepsproduction.com/`; หน้า `06 / SAY HELLO` แสดงฟอร์มเริ่มแชตและ `TEAM ONLINE`
- Bot production: `@PepsProductionLiveChatProdBot`; กลุ่ม private Forum: `PepsProduction Live Support Production`; เปิด Topics แล้ว
- บอตเป็นแอดมินกลุ่มโดยเปิดเฉพาะ `Manage topics`; สิทธิ์แอดมินอื่นปิด และผู้ดูแลที่ใช้คำสั่งอยู่ใน allowlist
- BotFather `setjoingroups=DISABLED` หลังเพิ่มเข้ากลุ่มแล้ว; `setprivacy=DISABLED` คงไว้เพื่อให้ webhook อ่านคำตอบใน Topics ได้
- Worker `pepsproduction-home` เปิด `CHAT_ENABLED=true`, custom domains `pepsproduction.com` และ `www.pepsproduction.com`; deployment version `730abf87-c9d8-47be-bade-29f68cfcfb81`
- D1 production แยก: `pepsproduction-chat-production`; migration `0001_chat.sql` ถูกใช้บน remote
- Turnstile แยก widget production โหมด Managed สำหรับ `pepsproduction.com` และ `www.pepsproduction.com`; public site key อยู่ใน Worker config ส่วน secret อยู่ใน Worker secret เท่านั้น
- webhook ชี้ไป `https://pepsproduction.com/api/chat/telegram/webhook`; ตรวจหลังตั้งแล้วคิว pending เป็น 0 และไม่มี last error
- คำสั่ง `/available` จากผู้ดูแลถูกประมวลผล; `/api/chat/config` ตอบ `enabled=true`, `availability=available` และมี site key
- หน้าเว็บและ `assets/live-chat.js` ตอบ HTTP 200; ฟอร์มจริงแสดงช่องชื่อ/รายละเอียดและปุ่มเริ่มแชต แต่ไม่ได้ส่งข้อความสังเคราะห์เพื่อสร้าง Topic ทดสอบใน production
- ชุด `node scripts/test-worker-chat.mjs` ผ่านและ staging เคยผ่าน E2E สองทาง; การสร้าง Topic จากลูกค้าจริงและตอบ production ยังรอข้อความแรกจากลูกค้าเพื่อยืนยันเส้นทางปลายทาง
- aggregate D1 หลังตั้งค่า: 0 conversations, 0 messages; Telegram setup updates ถูกประมวลผล/ละเว้นตามชนิดข้อความ ไม่มีเนื้อหาลูกค้าถูกอ่าน

## สถานะ staging (แยกจาก production)

## สถานะล่าสุด

- Bot แยก: `@PepsProductionLiveChatBot` (ชื่อ `PepsProduction Live Chat`)
- Private Forum `PepsProduction Live Support` สร้างแล้วและเปิด Topics แล้ว; ตอนนี้มีเจ้าของกลุ่มและบอตใหม่เป็นสมาชิก (2 members)
- BotFather `setjoingroups` ค่าที่ตรวจยืนยันล่าสุดคือ `DISABLED`; เพิ่มบอตเข้ากลุ่มสำเร็จแล้วและปิดสิทธิ์ชั่วคราวกลับ
- เพิ่ม `@PepsProductionLiveChatBot` เป็นแอดมินของกลุ่มและตรวจหน้าสิทธิ์หลังบันทึกแล้ว: เปิดเฉพาะ `Manage topics`; สิทธิ์แอดมินอื่นปิดทั้งหมด
- สร้าง D1 `pepsproduction-chat-staging`, ใช้ migration `0001_chat.sql` บน remote แล้ว และ deploy Worker แยกที่ `https://pepsproduction-chat-staging.bankkjchannel.workers.dev`
- ตั้ง secrets staging ครบ (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_SUPPORT_CHAT_ID`, `TELEGRAM_ALLOWED_USER_IDS`, `TELEGRAM_WEBHOOK_SECRET`, `TURNSTILE_SECRET_KEY`, `CHAT_RATE_LIMIT_SALT`); ค่า secret และ numeric IDs ไม่อยู่ในเอกสารนี้
- webhook ชี้ไป Worker staging แล้ว; bootstrap route และ `STAGING_SETUP_SECRET` ถูกลบหลังตั้งค่าเสร็จ
- `/api/chat/config` ตอบ `enabled=true`; staging smoke test ผ่านทั้งเว็บ → Topic Telegram และตอบจาก Topic → เว็บ
- ทดสอบ unload หน้า staging แล้วเปิด URL กลับ: ระหว่างเริ่มต้นอาจเห็นหน้า intake ชั่วคราวขณะ Turnstile โหลด; หลัง client เริ่มทำงาน session เดิมและประวัติกลับมา
- ชุดทดสอบ Worker แบบ in-memory (`node scripts/test-worker-chat.mjs`) ผ่าน: 10 clients สร้างห้องชื่อซ้ำพร้อมกันโดยไม่อ่านข้ามห้องและได้ Topics จำลองแยกกัน, retry/idempotency, webhook filtering/deduplication, recovery/revoke/expiry, close/reopen และ retry outbox เมื่อ Telegram ตอบ 429; ผลนี้เป็น mock/local ไม่ใช่ staging
- Recovery link staging: ผู้ใช้รายงานว่าเปิด Chrome Guest วางลิงก์กลับมาคุยต่อในแท็บใหม่แล้วเห็นประวัติ จึง `PASS` ตามผลยืนยันของผู้ใช้; เก็บลิงก์ส่วนตัวไว้
- ตรวจ console แล้วพบ error-level 4 และ warning 4 รายการ; ทั้ง 8 ชี้ไปที่ Cloudflare Turnstile challenge iframe (`challenges.cloudflare.com`) โดย error-level ทั้ง 4 มี argument format เป็น `NaN`/`Object`; ไม่พบ error จาก origin หรือไฟล์แชตของเราในชุดนี้
- ไฟล์ staging ที่ deploy อยู่โหลด Turnstile API ด้วย URL แบบ `render=explicit`, เรียก `turnstile.render()` และมี success/error callback ตามปกติ; โค้ดไม่ได้ปิดบัง console errors และไม่พบหลักฐานว่าการตั้งค่าฝั่งแอปเป็นต้นเหตุ จึงไม่มี source-level fix ที่ปลอดภัยสำหรับ log ภายใน challenge iframe
- Cloudflare ระบุว่า console 401 ระหว่าง Private Access Token check อาจเป็นพฤติกรรมปกติเมื่อ widget สำเร็จ แต่ log ชุดนี้ไม่มี HTTP status จึงยืนยันไม่ได้ว่าเป็นกรณีดังกล่าว: [Turnstile error codes](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/). ไม่ควรปิด Turnstile หรือกรอง console เพื่อทำให้รายการหาย
- API staging `/api/chat/config` ตอบ HTTP 200, `enabled=true`, มี site key และ `Cache-Control: no-store`; asset `assets/live-chat.js` ตอบ HTTP 200 และเป็น build ที่ใช้ explicit Turnstile ตาม source
- วัด `GET /api/chat/config` จาก Node fetch 12 ครั้ง: ทั้งหมด HTTP 200, p50 140.8 ms, p95 254.2 ms; เป็น latency ของ config route จากเครื่องทดสอบ ไม่ใช่เวลา end-to-end ของข้อความ
- บันทึกย้อนหลัง 27 ต.ค.: browser automation สร้าง session ใหม่ไม่ได้เพราะ Turnstile ไม่คืน token; วันที่ 28 ต.ค. ผู้ใช้ทดสอบจริงผ่าน Edge InPrivate สอง session แล้ว ผลล่าสุดด้านล่าง supersede ข้อจำกัดจาก automation ครั้งนั้น
- ใน Chrome session ที่ลองสร้างห้องใหม่นี้ console ไม่มี error/warning แต่ challenge ไม่ได้คืน token; จึงแยกได้ว่า 4 error/4 warning ที่พบก่อนหน้าเป็น log จากอีก session ไม่ใช่หลักฐานว่าการทดสอบนี้ล้มจาก exception ในโค้ดแชต
- D1 staging aggregate หลังทดสอบล่าสุด: 6 conversations, 6 Topics พร้อมใช้, 14 session-conversation links, 63 messages สถานะ sent, messages ที่ยังไม่ sent 0, recovery tokens active 4, active outbox 0 และ failed outbox 0; query อ่านเฉพาะจำนวน/สถานะ ไม่อ่านชื่อหรือเนื้อหาข้อความ
- 28 ต.ค. ผู้ใช้ยืนยันว่า Edge InPrivate สอง session ส่งข้อความแล้วสร้าง Topics แยกกัน, ตอบจาก Telegram ได้ และใช้ลิงก์กลับมาคุยต่อในอีกแท็บได้: `PASS` ตามรายงานผู้ใช้; D1 aggregate ยืนยันว่ามี 2 conversations/Topics เพิ่มจากค่าก่อนทดสอบ
- ปิด/เปิด Topic จริงผ่าน Telegram, sync กลับ D1 และส่งข้อความสองทางหลังเปิดใหม่: `PASS`
- ส่งข้อความตอบจาก Telegram ขณะหน้าเว็บถูก unload แล้วเปิด staging กลับ: `PASS`; ข้อความถูกบันทึกเป็น team/sent ใน D1, outbox ค้าง 0 และปรากฏในประวัติหลัง Turnstile/client เริ่มทำงาน
- Full browser-process restart: `PASS` ด้วย isolated headless Edge profile สอง process คนละ PID; process แรกเปิด synthetic recovery URL และโหลด marker จาก staging D1, ปิด process, แล้ว process ใหม่ใช้ profile เดิมเปิดหน้า root และได้ session/history เดิมกลับมา; ใช้ recovery-issued synthetic session ไม่ได้ทดสอบการผ่าน Turnstile ใหม่
- Recovery link ข้าม session/แท็บ: `PASS` ตามผลที่ผู้ใช้รายงาน; staging endpoint ปฏิเสธ expired/revoked token ด้วย HTTP 404; active synthetic recovery คืน HTTP 200 พร้อม cookie อายุ 180 วันและ flags `Secure; HttpOnly; SameSite=Lax`; ลบ session/token ชั่วคราวหลัง browser restart test แล้ว
- วัด staging send path จริง 20 รายการผ่าน `POST /api/chat/conversations/:id/messages` จาก HTTP client ไป Worker และ Telegram Bot API: `20/20` ได้สถานะ `sent` และ Telegram message ID; p50 `2,038 ms`, p95 `3,061 ms`, สูงสุด `4,627 ms`; `20/20` ต่ำกว่า 5 วินาที รวมการสร้าง Topic ในตัวอย่างแรก ตัวเลขนี้วัดถึง Bot API acknowledgement ไม่ใช่เวลาที่ Telegram UI หรือหน้าเว็บแสดงผล
- Failure/recovery บน staging: ตั้ง Topic ID สังเคราะห์ที่ไม่มีจริง ทำให้ Telegram Bot API ตอบ `400` และ outbox/message เป็น `failed`; คืน Topic ID เดิมแล้ว retry ด้วย client message ID เดิมจน `sent`; ยืนยันมี message row เดียวและไม่มี active/failed outbox หลังเก็บกวาดแถวทดสอบ
- ผู้ใช้ยืนยันการตอบจาก Telegram กลับหน้าเว็บและการใช้สอง session แยกกัน: `PASS` เชิงฟังก์ชัน; ยังไม่ได้จับเวลา Telegram webhook → browser render หรือวัด simultaneous-send แบบจับเวลา
- Regression scripts วันที่ 28 ต.ค. ผ่าน: `test-booking-state`, `test-worker-analytics`, `test-worker-schedule`, `test-worker-visitor`, `test-worker-youtube`, `test-public-calendar`, `test-portfolio` และ `test-worker-chat`
- ข้อมูลทดสอบ staging ที่คงไว้: Topic `Staging QA` และ Topic `QA browser restart · #QAR6B93DB` พร้อมข้อความสังเคราะห์ 20 รายการ; ไม่มี session/recovery token ชั่วคราวเหลืออยู่ และไม่ใช่ข้อมูลลูกค้าจริง
- ข้อมูลแชตทดสอบและ Topic ในกลุ่ม staging คงแยกจาก production; ห้ามนำ token, chat ID หรือ allowlist ข้าม environment

## เปิดพรีวิว local

- ใช้ Node.js 24 ขึ้นไป แล้วรัน `node scripts/dev-live-chat-preview.mjs`
- เปิด `http://localhost:4187/`; server ใช้ SQLite ในหน่วยความจำและจำลอง Telegram ใน process นี้เท่านั้น
- กรอกชื่อและข้อความเพื่อเปิดห้องทดสอบ; ข้อความจะไม่ส่งออกจากเครื่อง
- ระหว่าง server ทำงาน ใช้เลข `#reference` ที่แสดงบนการ์ดเพื่อทดสอบคำตอบทีม: POST JSON `{ "reference": "ABC123", "text": "ทีมได้รับข้อความแล้วครับ" }` ไป `http://localhost:4187/__preview/reply` พร้อม header `Origin: http://localhost:4187` และ `x-peps-chat-preview-key` ตามที่สคริปต์แสดงตอนเริ่ม
- ปิดด้วย Ctrl+C; ข้อมูลใน memory DB จะหายเมื่อปิด process

## หลักฐาน readiness ก่อนเปิด production (ณ 28 ต.ค. 2026)

- งาน staging ที่กำหนดไว้ผ่านแล้ว: multi-session/recovery ตามรายงานผู้ใช้, browser-process restart ด้วย isolated Edge profile, 20 real staging sends ถึง Telegram Bot API และ failure→retry จริงด้วย Topic ID ผิดแล้วคืนค่าถูก
- การตอบ Telegram → หน้าเว็บผ่านเชิงฟังก์ชันตามการทดสอบของผู้ใช้; เวลาตั้งแต่ webhook รับข้อความจน browser render ยังไม่มี timestamp ปลายทางให้วัด ส่วน simultaneous-send แบบจับเวลายังไม่ได้ทำ
- canonical origin และ cookie ที่ทดสอบเป็น `workers.dev` ของ staging; custom domain/production host ยังไม่ทดสอบและ production deployment/configuration ไม่ได้เปลี่ยน
- ไม่มีแถว outbox ค้าง/ล้มเหลวหรือ recovery/session สังเคราะห์ตกค้างหลังเก็บกวาด; คงเฉพาะ Topic/ข้อความ QA ที่ตั้งใจเก็บเป็นหลักฐาน

## Environment keys

| ชื่อ | ชนิด | หน้าที่ |
|---|---|---|
| `CHAT_DB` | D1 binding | ฐานแชตที่แยกจาก analytics |
| `CHAT_ENABLED` | non-secret | ปิด/เปิด API แชต |
| `CHAT_TEST_MODE` | local test only | เปิด mock path; ห้ามตั้งใน staging/production |
| `TELEGRAM_BOT_TOKEN` | secret | Bot API |
| `TELEGRAM_SUPPORT_CHAT_ID` | secret/config | supergroup ID ที่อนุญาต |
| `TELEGRAM_WEBHOOK_SECRET` | secret | ตรวจ header `X-Telegram-Bot-Api-Secret-Token` |
| `TELEGRAM_ALLOWED_USER_IDS` | restricted config | รายการ numeric user ID คั่น comma |
| `CHAT_RATE_LIMIT_SALT` | secret | hash key สำหรับ rate limit IP โดยไม่เก็บ IP ดิบ |
| `TURNSTILE_SITE_KEY` | public config | widget บนหน้าเว็บ |
| `TURNSTILE_SECRET_KEY` | secret | ตรวจ Turnstile ฝั่ง Worker |
| `CHAT_CANONICAL_ORIGIN` | public config | host HTTPS สำหรับลิงก์กู้คืน |

`CHAT_ENABLED=true` เปิดใน Worker production ตั้งแต่ 31 ต.ค. 2026 และเปิดใน Worker staging แยกต่างหาก; ตรวจ D1 binding, Telegram secrets, Turnstile และ canonical origin ของ environment นั้นก่อนเปลี่ยนค่านี้

## Webhook behavior และการดูแล

- ปกติทีมตอบด้วยข้อความธรรมดาภายใน Topic ของลูกค้าคนนั้นเท่านั้น; ข้อความคำสั่งไม่แสดงให้ลูกค้า
- `/available` และ `/away` ใช้ได้จากกลุ่มหรือ Topic โดยผู้ใช้ที่อยู่ใน allowlist
- `/close` ปิด Topic ผ่าน Bot API และปิดเคสในเว็บ; ปุ่มปิด Topic ใน Telegram จะ sync กลับเว็บ
- `/reopen` เปิดเคสในเว็บอีกครั้ง; Topic ที่ปิดต้องเปิดจาก UI Telegram ก่อน แล้ว service update จะ sync กลับ
- `/note` และคำสั่งอื่นไม่ส่งไปหน้าเว็บใน V1; ยังไม่มีที่เก็บ internal note
- หาก Topic creation/send มีผลลัพธ์กำกวม ระบบหยุด retry การสร้างอัตโนมัติเพื่อป้องกันห้อง/ข้อความซ้ำ ผู้ดูแลต้องตรวจ Telegram ด้วยเลข `#reference` และแก้ binding ผ่านเครื่องมือที่จำกัดสิทธิ์ (ยังไม่มี UI ซ่อม binding ใน V1)
- ตรวจสถานะ outbox และ error code จาก D1/Worker logs โดยห้าม log ข้อความลูกค้า, token, cookie หรือ bot token
- คำตอบ Telegram ที่แก้หรือลบในภายหลังยังไม่ sync กลับใน V1
- ข้อมูลแชตไม่มี TTL อัตโนมัติ เปิดกระบวนการลบตามคำขอแยกจากการ close; การลบ D1 ไม่ลบ screenshot หรือสำเนาใน Telegram โดยอัตโนมัติ

## ปิดและย้อนกลับ

- ตั้ง `CHAT_ENABLED=false` หยุด intake และการตอบผ่าน API; คง D1, webhook mapping และ pending outbox ไว้ระหว่างตรวจเหตุ
- หากต้องตอบข้อความระหว่างปิด Worker ให้แจ้งทีมว่าลูกค้าอาจยังไม่เห็นข้อความจนเปิดระบบอีกครั้ง ห้าม drop webhook updates หรือเคลียร์ pending outbox
- rollback UI/Worker ได้โดยคง migration และ D1 ไว้ ห้ามลบฐานข้อมูลเพื่อย้อนเวอร์ชันหน้าเว็บ
- ทดสอบ rollback บน staging และยืนยัน history/recovery ก่อนเปิด traffic กลับ

## เสียงแจ้งเตือนในหน้าเว็บ (28 ต.ค. 2026)

- เพิ่มปุ่มรูปโน้ตเพลงในหัวแชต ลูกค้าเลือกเปิด/ปิดเองได้; ค่าเริ่มต้นปิด และจำค่าบนเบราว์เซอร์เครื่องนั้น
- เมื่อเปิดเสียง จะเล่นเสียงสองโน้ตเฉพาะข้อความใหม่จากทีมที่พบระหว่าง polling; ข้อความลูกค้า ประวัติที่โหลดตอนเปิดหน้า และข้อความเดิมที่ polling ซ้ำจะไม่เล่นเสียง
- ใช้ Web Audio API จึงไม่ต้องดาวน์โหลดไฟล์เสียง; เบราว์เซอร์จะเริ่มเสียงหลังลูกค้ากดปุ่มหรือมีการโต้ตอบกับหน้าเว็บตามข้อกำหนด autoplay
- ทดสอบบน Edge แบบ isolated profile กับ local preview และ Telegram จำลอง: `PASS` เปิดแล้วมีเสียงครั้งเดียว, polling ซ้ำไม่เล่นซ้ำ, reload แล้วประวัติเก่าเงียบและค่าที่เลือกยังอยู่, ปิดแล้วข้อความใหม่เงียบ
- ณ 28 ต.ค. deploy เฉพาะ staging version `89ef1b56-b0f5-4ff8-b372-a0575af5a51d`; smoke test staging ได้ HTTP 200 สำหรับหน้าเว็บ/CSS/JS และ `/api/chat/config` ยัง `enabled=true`; production ถูกเปิดภายหลังตามหัวข้อด้านบน
- ทดสอบหน้า staging ใน IAB เพิ่มเติม: แท็บเดิมใช้ asset เก่า `20261027-1`; หลัง refresh โหลด `20261028-1`, ปุ่มแสดงและค่าเริ่มปิด, เปิดแล้วคงค่า `aria-pressed=true` หลัง reload พร้อมประวัติ 15 ข้อความ, จากนั้นปิดและ reload ซ้ำได้ `aria-pressed=false`; ช่องพิมพ์ว่างและไม่มี console error ที่ระบุ `live-chat.js`; การทดสอบนี้ไม่ได้ส่งข้อความหรือเพิ่มข้อมูลใน D1/Telegram

## เมื่อลบ Topic ใน Telegram

- Telegram Bot API ไม่ส่ง webhook event สำหรับการลบ Forum Topic โดยตรง หน้าเว็บจึงตรวจ Topic ที่ยังเปิดอยู่ด้วย `editForumTopic` แบบไม่ส่งชื่อหรือไอคอนใหม่ทุก 30 วินาทีขณะหน้าแชต polling; ถ้า Telegram ตอบว่า Topic ถูกลบ ระบบจะทำเครื่องหมายห้องว่า deleted ภายใน D1
- ถ้าลูกค้าส่งข้อความไปยัง Topic ที่ถูกลบก่อนรอบตรวจ ระบบใช้ error จาก `sendMessage` ตรวจพบและทำเครื่องหมายทันที; ความผิดพลาดทั่วไป เช่น timeout, Telegram ขัดข้อง หรือสิทธิ์บอตไม่พอ จะไม่ถูกตีความว่าเป็นการลบ
- เมื่อพบการลบ หน้าเว็บซ่อนห้อง ล้างชื่อ/ประเภทงาน/วันที่/ข้อความ และกลับสู่ฟอร์มเริ่มต้น; ลิงก์กู้คืนเดิมถูกเพิกถอนและ session จะไม่แสดงห้องเก่ากลับมา
- ข้อความเดิมยังคงอยู่ใน D1 เพื่อรักษาประวัติฝั่งระบบ ไม่มีการลบข้อมูลถาวรหรือข้อความใน Telegram อัตโนมัติ; ถ้าต้องการลบข้อมูลจริงให้ใช้ขั้นตอนลบข้อมูลแชตตามคำขอ
