# แผนส่งต่อ: Website Live Chat ↔ Telegram

วันที่: 28 ตุลาคม 2026 | สถานะ: staging verification update

เอกสารนี้เริ่มจากแผนพัฒนา; สถานะ staging ปัจจุบันและผลตรวจจริงอยู่ในหัวข้อด้านล่าง ส่วน production ยังไม่ deploy/เปิดใช้งาน และต้องแยกอนุมัติก่อนดำเนินการ

## สถานะล่าสุด ณ 28 ตุลาคม 2026

- โค้ด V1, พรีวิว local และ D1 staging พร้อม; migration `0001_chat.sql` ถูกใช้บน remote แล้ว
- Bot แยก `PepsProduction Live Chat` (`@PepsProductionLiveChatBot`) อยู่ใน Private Forum `PepsProduction Live Support`; กลุ่มเปิด Topics และบอตมีสิทธิ์แอดมินเฉพาะ `Manage topics`
- BotFather `setjoingroups` ปิดกลับหลังเพิ่มบอตเข้ากลุ่มแล้ว
- Worker staging แยก deploy ที่ `https://pepsproduction-chat-staging.bankkjchannel.workers.dev`; secrets ครบ, webhook ตั้งแล้ว, bootstrap route/secret ชั่วคราวถูกลบ และ `/api/chat/config` ตอบ `enabled=true`
- Smoke test staging ผ่าน: เว็บสร้าง Topic และส่งข้อความตัวอย่างเข้า Telegram; คำตอบจาก Topic กลับมาที่เว็บ; ทดสอบ unload หน้า staging แล้วเปิด URL กลับ พบว่าประวัติกลับมาหลัง Turnstile/client เริ่มทำงาน (ระหว่างเริ่มต้นอาจเห็นหน้า intake ชั่วคราว)
- `node scripts/test-worker-chat.mjs` ผ่านกับ SQLite in-memory/mock Telegram: 10 clients สร้างห้องชื่อซ้ำพร้อมกันโดยไม่อ่านข้ามห้องและได้ Topics จำลองแยกกัน, retry/idempotency, webhook filtering/deduplication, recovery/revoke/expiry, close/reopen และ transient outbox retry เมื่อ Telegram ตอบ 429; ไม่ใช่หลักฐาน staging
- Recovery link staging: ผู้ใช้รายงานว่าเปิด Chrome Guest วางลิงก์กลับมาคุยต่อในแท็บใหม่แล้วเห็นประวัติ จึง `PASS` ตามผลยืนยันของผู้ใช้; เก็บลิงก์เป็นส่วนตัว
- ตรวจ console แล้วพบ error-level 4 และ warning 4 รายการ; ทั้งหมดมาจาก Cloudflare Turnstile challenge iframe (`challenges.cloudflare.com`) และไม่พบ error จาก origin/ไฟล์แชตของเรา; deployed asset ใช้ Turnstile explicit rendering และ callbacks ตาม source จึงไม่มี source-level fix ที่ยืนยันได้โดยไม่ถอด/บัง security widget
- Cloudflare ระบุว่า console 401 ระหว่าง Private Access Token check อาจเป็นสิ่งที่คาดได้เมื่อ widget สำเร็จ แต่ชุด log นี้ไม่มี HTTP status จึงยืนยันสาเหตุเฉพาะไม่ได้: [Turnstile error codes](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/)
- บันทึกย้อนหลัง 27 ต.ค.: browser automation สร้าง session ใหม่ไม่ได้เพราะ Turnstile ไม่คืน token; วันที่ 28 ต.ค. ผู้ใช้ทดสอบจริงผ่าน Edge InPrivate สอง session แล้ว ผล staging ล่าสุดด้านล่าง supersede ข้อจำกัดจาก automation ครั้งนั้น
- console ของ Chrome session ทดสอบล่าสุดไม่มี error/warning แม้ challenge ไม่ได้ออก token; จึงไม่ควรสรุปว่า 4 error/4 warning จากอีก session เป็น exception ของ chat client
- วัด staging config route 12 ครั้งล่าสุดได้ HTTP 200 ทั้งหมด, p50 183.9 ms และ p95 348.1 ms; ยังไม่ใช่ latency ของการส่งข้อความ end-to-end
- D1 staging aggregate หลังทดสอบล่าสุด: 6 conversations, 6 Topics พร้อมใช้, 14 session-conversation links, 63 messages สถานะ sent, messages ที่ยังไม่ sent 0, recovery tokens active 4, active outbox 0 และ failed outbox 0; query อ่านเฉพาะจำนวน/สถานะ
- ผู้ใช้ยืนยันว่า Edge InPrivate สอง session ส่งข้อความแล้วสร้าง Topics แยกกัน, ตอบจาก Telegram ได้ และใช้ recovery link เปิดอีกแท็บเพื่อคุยต่อได้: `PASS` ตามรายงานผู้ใช้; D1 aggregate ยืนยันว่ามี 2 conversations/Topics เพิ่มจากค่าก่อนทดสอบ
- Close/reopen Topic จริงผ่าน Telegram, sync กลับ D1 และส่งข้อความสองทางหลัง reopen: `PASS`; recovery link ข้าม session: `PASS`
- ส่งข้อความตอบจาก Telegram ขณะหน้าเว็บถูก unload แล้วเปิด staging กลับ: `PASS`; D1 บันทึก team/sent, outbox ค้าง 0 และหน้าเว็บแสดงข้อความหลัง Turnstile/client เริ่มทำงาน
- Staging ปฏิเสธ synthetic expired/revoked recovery token ด้วย HTTP 404; recovery token ที่ยังใช้ได้คืน cookie อายุ 180 วัน พร้อม `Secure; HttpOnly; SameSite=Lax`; ลบ token/session สังเคราะห์แล้วและ D1 กลับสู่จำนวนเดิม
- Full browser-process restart: `PASS` ด้วย isolated headless Edge profile สอง process คนละ PID; synthetic recovery session และ marker กลับมาหลัง process ใหม่เปิด profile เดิม (ไม่ได้ทดสอบการผ่าน Turnstile ใหม่)
- Staging send path จริง 20 รายการผ่าน Worker → Telegram Bot API: `20/20 sent`, p50 `2,038 ms`, p95 `3,061 ms`, สูงสุด `4,627 ms`, ทั้งหมดต่ำกว่า 5 วินาที; วัดถึง Bot API acknowledgement ไม่ใช่เวลาที่ browser render
- Staging failure→recovery จริง: Topic ID สังเคราะห์ผิดทำให้ Telegram Bot API ตอบ `400` และ outbox/message เป็น failed; คืน Topic ID เดิมและ retry ด้วย client message ID เดิมจน sent; หลัง cleanup ไม่มี outbox failed/pending
- Multi-session/recovery และ Telegram → browser ทำงานเชิงฟังก์ชัน: `PASS` ตามการทดสอบของผู้ใช้; ยังไม่มีตัวจับเวลา Telegram webhook → browser render หรือ simultaneous-send benchmark
- Regression scripts วันที่ 28 ต.ค. ผ่าน: `test-booking-state`, `test-worker-analytics`, `test-worker-schedule`, `test-worker-visitor`, `test-worker-youtube`, `test-public-calendar`, `test-portfolio` และ `test-worker-chat`
- คง Topics สังเคราะห์ `Staging QA` และ `QA browser restart · #QAR6B93DB` ใน staging เพื่อเป็นหลักฐาน; ไม่มี session/recovery token ทดสอบตกค้าง และห้ามปะปนกับข้อความลูกค้าจริง
- Production deployment/configuration ไม่ได้เปลี่ยน
- ภาพหลักฐานสิทธิ์แอดมินหลังบันทึก: `C:/Users/bank_/.codex/visualizations/2026/10/27/01a17d0b-f22d-7f81-8248-17957920c7bb/telegram-admin-rights-proof-20261027.jpg`

## 1. เป้าหมายและข้อกำหนดที่ตัดสินใจแล้ว

- ลูกค้าใส่ชื่อและข้อความบนเว็บ ไม่ต้องมีบัญชี Telegram
- ทีมตอบผ่าน Topics ใน Telegram supergroup ส่วนตัว หนึ่ง Topic ต่อบทสนทนา
- ชื่อเป็น display name เท่านั้น แยกสิทธิ์ด้วย session ลับ และ conversation ID ที่สุ่มจากเซิร์ฟเวอร์
- ปิดเว็บ/เปิดใหม่บนเบราว์เซอร์เดิมแล้วกลับมาอ่านข้อความและตอบต่อได้ หาก cookie ยังอยู่และ session ยังไม่หมดอายุ
- ทีมตอบตอนลูกค้าไม่อยู่ได้ ข้อความถูกเก็บในฐานข้อมูลและโหลดเมื่อกลับมา
- ปิด Topic = ปิดเคส ไม่ลบประวัติ ลูกค้าอ่านย้อนหลังและเริ่มเรื่องใหม่ได้
- ไม่ลบข้อมูลอัตโนมัติเพียงเพราะปิด Topic หรือลูกค้าออกจากเว็บ
- คงสีดำ/เหลือง การ์ดกระจก typography และช่องทาง LINE/โทรศัพท์เดิม
- เวอร์ชันแรกเป็นข้อความล้วน ไม่มีไฟล์ เสียง บอต AI หรือการแจ้งเตือนหลังปิดเว็บ

## 2. หลักฐานโครงสร้างปัจจุบัน

ตรวจ source วันที่จัดทำแผน ยังไม่ได้ตรวจ production runtime:

- `index.html`: ฟอร์ม `[data-inquiry-form]`, ช่องประเภทงาน/วันที่/รายละเอียด และปุ่มคัดลอก
- `assets/booking-contact.js`: คัดลอกข้อความและรับวันที่จาก `window.PepsBookingState`
- `assets/booking-state.js`: state ร่วมกับปฏิทิน
- `assets/production-home.css`, `assets/production-home.js`: layout และพฤติกรรมหลัก
- `prototypes/studio-v2/src/BookingContactExperience.jsx` และ `booking-contact.css`: ภาพตกแต่งส่วน booking/contact; ห้ามให้ React และ vanilla JS เขียน DOM แชตเดียวกัน
- `src/worker.mjs`: Worker เดิม มี API ปฏิทิน YouTube portfolio visitor analytics และ scheduled handler
- `wrangler.jsonc`: Worker `pepsproduction-home`, D1 binding `ANALYTICS_DB`, assets `dist`, worker-first `/api/*`, cron เดิม `0 18 * * *`
- `scripts/build-cloudflare-site.mjs`: build Vite จาก `prototypes/studio-v2` แล้วรวม static assets; root ไม่มี package.json
- มี scripts ทดสอบ booking-state, portfolio, public-calendar และ worker analytics/schedule/visitor/youtube
- working tree มีไฟล์แก้ค้างและ untracked อยู่แล้ว รวม index, production-home, booking และ studio-v2: ห้าม reset/clean/stash ทับ หรือ commit รวมโดยไม่ตรวจ diff

ผู้ทำรอบถัดไปต้องอ่าน AGENTS.md และตรวจสถานะอีกครั้ง เพราะไฟล์อาจเปลี่ยนแล้ว

## 3. สถาปัตยกรรม V1

Browser UI → same-origin Worker API → D1 `CHAT_DB` แยกฐานใหม่ → Telegram Bot API

Telegram webhook → ตรวจ secret/group/admin/topic → D1 → browser ดึงข้อความใหม่

เลือก incremental polling สำหรับ V1: ทุก 2 วินาทีเฉพาะเปิดแชตและแท็บ visible; ย่อแชต 15 วินาที; hidden/offline หยุด polling และ sync ทันทีเมื่อกลับมา ใช้ backoff เมื่อ error และห้ามมี request ซ้อน

นี่คือ near-real-time ไม่ใช่ WebSocket push เป้าหมายข้อความทีมปรากฏภายใน 5 วินาทีในเครือข่ายปกติ ต้องวัดจริง ห้ามรับประกัน latency แน่นอน ข้อมูลปริมาณใช้: เปิดแชต 1 ชั่วโมงที่ 2 วินาที ≈ 1,800 read requests ต่อคน ต้องประเมินแพ็กเกจจากจำนวนผู้ใช้จริง

การเลือกนี้ลดส่วนระบบที่ต้องดูแลใน V1 และยังตอบโจทย์สนทนาสดได้ หากผลวัดหรือปริมาณผู้ใช้ไม่เหมาะ ค่อยเพิ่ม WebSocket + SQLite Durable Objects ภายหลัง โดยคง API/auth/data contract ไม่สร้างทั้งสองระบบพร้อมกัน

ใช้ HTTPS origin หลัก `https://pepsproduction.com` สำหรับแชต; ลิงก์กลับแชตใช้ origin นี้เสมอ ตรวจพฤติกรรม www ก่อนเปิดจริง ห้ามสมมติ cookie ข้าม host ได้

GitHub Pages/local file: ยังคงฟอร์มคัดลอก/LINE ที่ใช้งานได้ แต่แชตไม่ทำงานโดยไม่มี Worker แสดง fallback อย่างชัดเจน ไม่เปิด wildcard CORS เพื่อฝืนรองรับ

## 4. UX ที่ต้องทำ

### ก่อนเริ่ม

หัวข้อ “คุยกับทีม PepsProduction” + สถานะ “พร้อมรับแชต” หรือ “ฝากข้อความไว้ได้”

ลำดับช่อง: ชื่อที่ให้เรียก (จำเป็น 1–60 ตัวอักษร), ประเภทงาน (ไม่บังคับ), วันที่ (ไม่บังคับ), ข้อความแรก (จำเป็น 1–2,000 ตัวอักษร) → ปุ่ม “เริ่มแชตกับทีม”

วันที่เลือกจากปฏิทินต้องเข้าฟอร์มได้เช่นเดิม ข้อความแจ้งว่าข้อมูลจะส่งให้ทีมผ่าน Telegram ต้องปรากฏก่อนส่ง

### ระหว่างคุย

- หัวการ์ด: ชื่อทีม / สถานะ / เลขอ้างอิง / ย่อ
- พื้นที่ข้อความ: bubble ลูกค้าและทีม, เวลาไทย, โหลดประวัติเก่าเพิ่มครั้งละ 50
- ช่องพิมพ์: Enter ส่ง, Shift+Enter ขึ้นบรรทัด; ตรวจ IME composition ก่อนส่ง
- ข้อความสถานะต้องแยก “กำลังส่ง”, “บันทึกแล้ว กำลังส่งให้ทีม”, “ส่งให้ทีมแล้ว”, “ส่งไม่สำเร็จ ลองใหม่”
- “ส่งให้ทีมแล้ว” หมายถึง Telegram ยืนยันรับ ไม่ใช่ทีมอ่านแล้ว ห้ามแสดง read receipt ปลอม
- ปุ่ม “บันทึกลิงก์กลับมาคุยต่อ”, “เริ่มเรื่องใหม่” และช่องทาง LINE สำรอง
- เมื่อย่อ แสดงปุ่มมุมล่างและจำนวนข้อความใหม่; ใช้ UI/controller ชุดเดียว ไม่สร้างสอง listener
- เมื่อเปิดแชตให้ย่อภาพตกแต่งด้านบน แต่คงองค์ประกอบแบรนด์ ไม่มี animation หนักเพิ่ม
- ไม่เลื่อนลงล่างอัตโนมัติเมื่อผู้ใช้กำลังอ่านประวัติ ให้ปุ่มข้อความใหม่แทน
- รองรับ 360px, 390px, tablet, desktop, keyboard focus, screen reader และ reduced motion
- ปิดเคส: history ยังอยู่ ช่องส่ง disabled พร้อมปุ่มเริ่มเรื่องใหม่

สถานะ UI: loading, intake, active, minimized, offline, retrying, closed, unavailable, expired/revoked ต้องมีข้อความไทยที่ไม่สัญญาว่าข้อมูลยังอยู่เมื่อพิสูจน์ไม่ได้

## 5. Session และการกลับมา

- Cookie `__Host-peps_chat`: random อย่างน้อย 256 bits, Secure, HttpOnly, SameSite=Lax, Path=/; อายุเริ่มต้น 180 วัน ต่ออายุเมื่อใช้งานจริงพร้อม server expiry
- เก็บเฉพาะ hash token ใน DB; ไม่ส่ง token ผ่าน URL query, analytics หรือ log
- หนึ่ง browser session มีหลาย conversation และ active conversation หนึ่งรายการ เปิดเรื่องใหม่ไม่ทับเรื่องเก่า
- ทุก endpoint ตรวจ ownership ใน server ห้ามใช้ชื่อ เลขอ้างอิง หรือ conversation ID เป็นสิทธิ์
- ห้าม localStorage เก็บ auth token หรือข้อความสนทนา; ถ้าจะจำสถานะย่อให้เก็บเฉพาะ preference
- การกู้คืน: ผู้ใช้กดสร้างลิงก์ที่มี random recovery token ใน URL fragment (`#chat-recover=...`), server เก็บ hash ผูก conversation, อายุเริ่มต้น 180 วัน และเพิกถอนได้
- อ่าน fragment และลบทิ้งด้วย history.replaceState ก่อน analytics/third-party script ทำงาน แล้ว POST exchange เพื่อออก cookie/session สิทธิ์เฉพาะ conversation นั้น
- ลิงก์ใช้งานซ้ำได้จนหมดอายุ/ถูกเพิกถอน เพื่อเก็บกลับมาใช้ได้; ห้ามทำเป็น one-time โดยไม่บอกผู้ใช้
- หาก browser ปลายทางมีแชตอื่นอยู่ ให้เพิ่มสิทธิ์เฉพาะบทสนทนาที่กู้คืน ไม่คัดลอกสิทธิ์อื่นจาก session ต้นทาง
- ใครมีลิงก์สามารถอ่าน/ตอบแชตนั้นได้ ต้องมีคำเตือนสั้นก่อนคัดลอกและปุ่มเพิกถอนลิงก์
- session/recovery หมดอายุไม่เท่ากับลบข้อความ; หากล้างข้อมูลและไม่มีลิงก์ ไม่สามารถพิสูจน์ตัวตนจากชื่ออย่างเดียว
- browser อาจลบ cookie เองได้ ห้ามรับประกันการกลับมาอัตโนมัติทุกกรณี

## 6. Data model: D1 แยก CHAT_DB

เพิ่ม migration ใน `chat-migrations/` ไม่ใช้ analytics migrations เดิม

- `sessions`: id, token_hash UNIQUE, created_at, expires_at, revoked_at
- `conversations`: random id, display_ref UNIQUE, display_name, job_type, event_date, state(open/closed), topic_state(pending/ready/uncertain/failed), telegram_chat_id, telegram_thread_id, created_at, updated_at, closed_at
- `session_conversations`: session_id + conversation_id UNIQUE
- `messages`: monotonic integer id สำหรับ cursor, conversation_id, sender(customer/team/system), text, client_message_id, telegram_message_id, delivery_state, created_at
- `telegram_updates`: update_id UNIQUE, payload เฉพาะที่จำเป็น, processing_state, received_at; ล้าง payload ที่ประมวลผลแล้วโดยคง dedup key ตามระยะ retry ที่กำหนด
- `outbox`: id, conversation_id, message_id, operation, state, attempts, next_attempt_at, lease_until, last_error_code
- `recovery_tokens`: token_hash UNIQUE, conversation_id, expires_at, revoked_at
- `settings`: team_availability (available/away), updated_at
- ตาราง/กลไก rate limit แบบ durable ตาม session และ salted IP hash; ไม่ใช้ตัวแปร memory เป็นตัวจำกัดหลัก

unique constraints: (conversation_id, client_message_id) และ (telegram_chat_id, telegram_message_id) ตามความเหมาะสม; index (conversation_id, id), outbox(state,next_attempt_at), token_hash และ mapping (chat_id,thread_id)

ใช้ prepared statements และ atomic DB batch/transaction สำหรับ message+outbox และ intake+สิทธิ์+ข้อความแรก กำหนด idempotency ของ intake ด้วย request ID ต่อ session ก่อนสร้าง Topic; ห้าม network call อยู่ใน transaction

ไม่ใช้ browser timestamp เป็นลำดับข้อความ และไม่ดึงข้อความทุกห้องมา filter ฝั่ง client

## 7. HTTP contract

ทุก response ของ chat มี Cache-Control: no-store; error ใช้ code ที่ปลอดภัย ไม่สะท้อน secret/raw upstream

| Endpoint | หน้าที่ |
|---|---|
| GET /api/chat/config | enabled, availability, limits; ไม่มี secrets |
| GET /api/chat/session | คืน conversation ที่ session มีสิทธิ์; ไม่มี session คืน empty ไม่สร้างข้อมูลเอง |
| POST /api/chat/session | สร้าง anonymous session หลังผ่าน anti-abuse |
| POST /api/chat/conversations | intake + clientRequestId; บันทึกข้อความแรกและ outbox ก่อนตอบ accepted |
| GET /api/chat/conversations/:id/messages?after=... | incremental messages + state + delivery updates พร้อม cursor; จำกัด 50 และ hasMore |
| GET /api/chat/conversations/:id/messages?before=... | ประวัติเก่าแบบ pagination |
| POST /api/chat/conversations/:id/messages | text + clientMessageId; retry ID เดิมต้องได้ผลเดิม |
| POST /api/chat/conversations/:id/recovery | สร้างลิงก์/หมุน recovery token โดยผู้มีสิทธิ์ |
| DELETE /api/chat/conversations/:id/recovery | เพิกถอน recovery links |
| POST /api/chat/recover | แลก fragment token เป็น session access |
| POST /api/chat/telegram/webhook | Telegram-only webhook ตรวจ header secret |

สำคัญ: delivery_state ของข้อความเก่าอาจเปลี่ยนหลัง cursor ผ่านไปแล้ว ต้องมี revision cursor หรือแยก pending IDs เพื่อส่ง status updates กลับ ไม่ใช้ after message ID อย่างเดียวแล้ว UI ค้าง pending ตลอด

JSON body จำกัด 8KB, ตรวจชนิดและความยาวทุก field, ตรวจ date จริง, จำกัด cursor; unauthorized conversation คืน generic 404 ไม่บอกว่ามีห้องอยู่

## 8. Telegram contract

- ใช้ dedicated bot และ private forum-enabled supergroup ของทีมเท่านั้น ตรวจว่า bot เดิมมี webhook อยู่หรือไม่ ห้ามทับ integration เดิม
- Bot เป็น admin มีสิทธิ์จัดการ Topics และอ่านข้อความทีมตามการตั้งค่าจริง ตรวจด้วย integration test
- Secret/config: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, TELEGRAM_SUPPORT_CHAT_ID, TELEGRAM_ALLOWED_USER_IDS, CHAT_ENABLED และ anti-abuse config; ใช้ secret store ไม่ commit หรือพิมพ์ token
- Topic name: `<ชื่อลูกค้า> · #<reference>` ตัดความยาวปลอดภัย; ยืนยันชื่อลูกค้าไม่ได้
- Topic แรกมี summary ชื่อ ประเภทงาน วันที่ และเลขอ้างอิง ห้ามแนบ recovery token
- ทีมตอบ text ใน Topic → เว็บ รับเฉพาะ from.id ใน allowlist และ chat_id/thread_id ที่รู้จัก
- ไม่รองรับ anonymous admin (`sender_chat`) ใน V1; ignore bots, service messages, unknown topics, non-text และ unknown users
- กลุ่มนี้ทุกข้อความธรรมดาจากทีมใน Topic ถือเป็นคำตอบลูกค้า; `/note ...` สำหรับบันทึกภายใน ไม่ส่งออกเว็บ และคำสั่งทุกชนิดต้องไม่หลุดเป็นข้อความลูกค้า
- `/close`, `/reopen` เฉพาะ Topic; `/available`, `/away` เฉพาะผู้ดูแลที่อนุญาต
- รับ forum_topic_closed/reopened service events จากกลุ่มที่ถูกต้องเพื่อ sync การปิดผ่าน UI Telegram ด้วย ห้าม ignore service event เหล่านี้ทั้งหมด
- topic deletion อาจไม่มี event ที่เชื่อถือได้: เมื่อส่งแล้วเจอ topic missing ให้ mark unavailable แจ้ง fallback ไม่ลบ DB และไม่สร้าง Topic ใหม่เงียบ ๆ
- V1 ไม่ sync การแก้ไข/ลบข้อความ Telegram ย้อนหลัง ต้องแจ้งข้อจำกัดในคู่มือ; ส่งข้อความแก้ไขใหม่แทน
- ตรวจ X-Telegram-Bot-Api-Secret-Token ก่อนอ่าน payload; จำกัดขนาด payload
- webhook persist update ก่อนตอบ 2xx และใช้ update_id dedup; ถ้า DB ล่มให้ non-2xx เพื่อ Telegram retry ห้ามตอบสำเร็จแล้วทิ้งงานไว้ใน memory
- map ด้วย chat_id + message_thread_id เท่านั้น ไม่ parse ชื่อ Topic เพื่อหาเจ้าของ

## 9. Delivery และ failure handling

- D1 เป็นแหล่งประวัติหลัก Telegram เป็นช่องทางทีม ไม่ใช้ Topic เป็นฐานข้อมูลเว็บ
- บันทึกข้อความและ outbox ก่อน จากนั้นทดลองส่งทันที; durable retry ทำงานแม้ browser ปิดแล้ว
- เพิ่ม cron ทุกนาทีสำหรับ chat outbox ถ้าใช้งานจริง โดย dispatch ตาม cron expression; งาน cleanupAnalytics/syncPortfolio ต้องรันตามกำหนดเดิมเท่านั้น ห้ามเผลอรันทุกนาที
- claim outbox ด้วย atomic lease ป้องกัน concurrent dispatch; retry exponential backoff และเคารพ retry_after สำหรับ 429; จำกัด attempts/batch
- แยก definite failure ออกจาก timeout หลังส่ง ซึ่งอาจสำเร็จแล้วฝั่ง Telegram
- Telegram sendMessage/createForumTopic ไม่มี idempotency key ฝั่ง API ที่แผนนี้พึ่งพาได้ จึงห้ามอ้าง exactly-once end-to-end
- หากผล createTopic ไม่แน่ชัด: mark uncertain หยุดการสร้างซ้ำอัตโนมัติ ให้ผู้ดูแลตรวจและ bind topic ผ่านขั้นตอนซ่อมที่ตรวจสิทธิ์ เพื่อไม่สร้างห้องซ้ำ
- หาก sendMessage timeout แบบไม่ทราบผล: เก็บ uncertain ให้ทีมตรวจจาก reference/message ID ก่อน retry; อาจเพิ่ม reference สั้นท้ายข้อความเพื่อเทียบได้
- inbound retry และ customer double-click ต้อง dedup ได้แน่นอนที่ DB; external ambiguous delivery ต้องรายงานตามจริง
- หลัง retries หมด ข้อความยังอยู่ แสดงสถานะและ LINE/โทร fallback ไม่ลบทิ้ง
- ลำดับส่งต่อแต่ละห้องต้องคงที่ ห้ามข้อความสองข้ามข้อความแรกที่ยังสร้าง Topic ไม่เสร็จ

## 10. ความปลอดภัยและข้อมูล

- ตรวจ Origin แบบ exact สำหรับ browser mutation, same-origin JSON + custom header, ปฏิเสธ missing/foreign Origin ยกเว้น webhook ที่ใช้ secret แยก; ไม่ wildcard CORS
- Turnstile ก่อนสร้าง session/เริ่มห้อง พร้อมตรวจ token ฝั่ง server และ rate limit; challenge เพิ่มเมื่อผิดปกติ ไม่บังคับทุกข้อความ
- ค่าเริ่มต้น rate limit ที่ปรับได้: เริ่มห้อง 5 ครั้ง/ชั่วโมงต่อ session, ส่ง 20 ข้อความ/นาทีต่อ session; จำกัดระดับ IP แบบเผื่อ NAT และจำกัด global ตาม budget
- render text ด้วย textContent ไม่ใช้ HTML; ไม่ parse Markdown ของลูกค้า; Telegram ส่ง plain text ไม่เปิด parse_mode
- ห้าม analytics เก็บชื่อ/ข้อความ/เลขห้อง/fragment/token; ตรวจ scripts เดิมและ referrer policy ก่อนเพิ่ม recovery
- V1 เก็บ history จนมีการลบโดยผู้ดูแล ไม่มี TTL ลบข้อความแอบแฝง; ระบุใน notice และติดตาม storage usage ก่อนเปิดจริง
- มี runbook ลบตามคำขอ โดยลบ DB messages/access/recovery/outbox ที่เกี่ยวข้องและจัดการ Topic Telegram แยกกัน ไม่อ้างว่าลบสำเนาสำรอง/ภาพหน้าจอได้ทั้งหมด
- การปิดเคสและการลบข้อมูลเป็นคนละ operation; V1 ไม่ทำปุ่มลบรวดเดียวใน Telegram

## 11. แผนไฟล์

เพิ่ม:
- assets/live-chat.js — controller UI/polling/retry/recovery
- assets/live-chat.css — scoped .peps-chat-* styles
- src/chat/router.mjs — route/auth/input validation
- src/chat/store.mjs — DB access/ownership/cursors
- src/chat/telegram.mjs — Telegram client/webhook filtering
- src/chat/outbox.mjs — retry/lease/status
- chat-migrations/0001_chat.sql
- scripts/test-chat-*.mjs — regression tests ตามขั้นตอน
- docs/telegram-live-chat-operations.md — setup, secrets names, repair, retention, rollback

แก้เฉพาะจุด:
- index.html — intake/chat markup + relative assets; recovery bootstrap ก่อน analytics
- assets/booking-contact.js — รักษา fallback copy/LINE และ calendar handoff; ไม่ซ้ำ send handler
- src/worker.mjs — route delegation และ scheduled dispatch
- wrangler.jsonc — CHAT_DB และ cron/config โดยรักษา bindings/routes เดิม
- scripts/build-cloudflare-site.mjs — เฉพาะเมื่อมี public file ใหม่ที่ต้อง copy

ไม่แก้ generated bundle ด้วยมือ ไม่ rewrite production-home หรือ studio scene เพื่อทำแชต ถ้าต้องแก้ ให้ระบุเหตุผลและจำกัด diff

## 12. ขั้นตอนลงมือและ checkpoint

1. อ่าน AGENTS ตรวจ git status/diff และ instructions ล่าสุด; สร้าง branch codex/telegram-live-chat หากไม่มี branch ที่เหมาะสม เก็บ dirty work เดิมไว้ ตรวจทุก staged hunk ก่อน commit
2. ทำ mockup local ของ intake, active, closed, offline ในการ์ดจริงให้ตรวจได้ ไม่ต้องเรียก Telegram; ใช้ข้อความ demo ระบุชัดว่า demo ส่งภาพพร้อมเริ่ม logic ที่ไม่ผูกกับการอนุมัติภาพได้
3. ทำ schema/auth/history + local DB integration tests ให้ same-name isolation และ reopen browser ผ่านก่อน
4. ทำ mock Telegram adapter, inbound/outbound, idempotency, outbox และ recovery; ห้ามต่อ production bot ระหว่าง unit tests
5. ต่อ UI กับ local API และ calendar handoff; ตรวจ reload, multiple tabs, mobile keyboard, back/forward cache (pageshow) และไม่มี polling/listener ซ้ำ
6. รัน regression/build และทำเอกสาร setup/rollback พร้อม diff ที่ review ได้
7. หากยังไม่ได้อนุญาต deploy: ส่ง local result + รายการ config ที่ขาด + ผลทดสอบ ห้ามสร้าง resource production หรือ setWebhook จริงเอง
8. เมื่ออนุญาต integration: ใช้ staging Worker/DB/bot/group แยก ไม่ใช้ webhook bot เดียวกับ production; ตรวจบัญชี/แพ็กเกจ/ค่าใช้จ่ายและลง secrets ผ่านช่องทางปลอดภัย
9. ผ่าน staging แล้วเตรียม production rollout: backup config, migration แบบ additive, CHAT_ENABLED=false, ตรวจ feature เดิม แล้วจึงเปิดตามขอบเขตที่อนุญาต

ถ้าขาด credential ให้ทำ local mock/test และส่วนที่ไม่ขึ้นกับ credential ให้ครบก่อนรายงาน blocker ไม่หยุดเพียงเพราะยังไม่มี bot token

## 13. Acceptance tests (ต้องมีหลักฐาน)

1. A/B ชื่อเหมือนกัน คนละ browser ได้คนละ Topic; A อ่าน/ส่งห้อง B ไม่ได้แม้รู้ ID
2. 10 clients ส่งพร้อมกัน ไม่มีข้ามห้อง; mapping และลำดับถูกต้อง
3. Double-click, retry หลัง response หาย, webhook update ซ้ำ ไม่สร้างข้อความ DB/ห้องซ้ำ
4. ปิดแท็บ ปิด browser เปิดใหม่ และ restart browser process: history กลับมาเมื่อ cookie อยู่
5. ทีมตอบระหว่างลูกค้าปิดเว็บ เปิดกลับมาเห็นครบและเรียงถูกต้อง
6. ล้าง site data แล้วไม่เห็นแชตเดิมจากชื่อ; recovery link คืนเฉพาะ conversation ที่ผูกไว้; expired/revoked ถูกปฏิเสธ
7. close ผ่านคำสั่งและ Telegram UI: อ่านได้ ส่งไม่ได้; reopen ส่งต่อห้องเดิม; start new ไม่ทับ history
8. unknown admin/group/topic, anonymous admin, bot message, command/internal note ไม่หลุดไปหาลูกค้า
9. Telegram 429/500/timeout, DB error, offline/reconnect และ browser ปิดหลังส่ง: ไม่มี silent loss, สถานะไม่กล่าวอ้างเกินจริง
10. outbox lease แข่งกันและ cron ซ้ำปลอดภัย; analytics/portfolio cron ยังรันรอบเดิม
11. XSS text, oversize payload, forged conversation ID, forged webhook secret, CSRF และ rate limit ถูกป้องกัน
12. mutation/status updates ของข้อความก่อน cursor ทำให้ pending เปลี่ยนเป็น delivered ได้จริง
13. 360/390/768/1440px ไม่มีทับ/ล้น; keyboard/IME/scroll/aria ใช้ได้
14. ปฏิทิน→วันที่, copy/LINE, contact links, visitor/analytics, YouTube/portfolio ยังทำงาน; static-only host fallback ใช้ได้
15. production/staging real Telegram ↔ real browser วัด latency 20 ข้อความ เป้าหมาย 95% ภายใน 5 วินาทีขณะ healthy; บันทึกเงื่อนไขและความล้มเหลว ไม่แทนด้วย mock

รัน scripts เดิมที่เกี่ยวข้องโดยตรง เช่น `node scripts/test-booking-state.mjs`, `node scripts/test-worker-analytics.mjs`, `node scripts/test-worker-schedule.mjs`, `node scripts/test-worker-visitor.mjs`, `node scripts/test-worker-youtube.mjs`, `node scripts/test-public-calendar.mjs`, `node scripts/test-portfolio.mjs` แล้ว tests ใหม่และ `node scripts/build-cloudflare-site.mjs` ตรวจ dependencies/runtime ก่อนรัน ไม่มี root npm test ให้สมมติ

## 14. Rollback และส่งมอบ

- CHAT_ENABLED=false ปิด intake/send ใหม่และคืน copy/LINE โดยไม่ลบ DB/topic; ต้องระบุว่าจะยังรับ webhook/เก็บคำตอบทีมระหว่างปิด feature เพื่อไม่เสียข้อความ
- กรณีต้องหยุด backend ทั้งหมด ให้เก็บ pending outbox และแจ้งทีมว่าการตอบอาจยังไม่เข้าเว็บ ห้าม drop webhook updates
- rollback Worker/UI แบบ schema-compatible เก็บ CHAT_DB/migrations ไว้ ห้าม drop ตารางเพื่อย้อน UI
- ห้าม rollback ด้วย git reset --hard ใน dirty checkout
- ส่งมอบ changed files, screenshots, test commands/results, remaining risks, setup inputs และ rollback instructions
- รายงาน VERIFIED / FAILED / NOT VERIFIED แยก local, staging และ production อย่างชัดเจน
- ห้ามกล่าวว่าใช้งานจริงแล้วจาก unit tests/build หรือ mock Telegram เพียงอย่างเดียว

## 15. ข้อมูลที่ต้องมีเฉพาะตอนเชื่อมจริง

Dedicated bot token, support supergroup ID ที่เปิด Topics, numeric user IDs ของทีม, webhook secret, Cloudflare account/resource permissions, Turnstile keys และขอบเขตอนุญาต staging/production ใช้ secret store ไม่ใส่ค่าจริงในแผน/PR/chat log

## 16. เอกสารอ้างอิง

- Telegram Bot API: https://core.telegram.org/bots/api (createForumTopic, sendMessage, setWebhook, Update, Message)
- Telegram bot message visibility: https://core.telegram.org/bots/faq
- ทางเลือก WebSocket ระยะถัดไป: https://developers.cloudflare.com/durable-objects/best-practices/websockets/

ก่อน implement ตรวจ API/SDK กับเอกสาร official และ runtime ที่ติดตั้งจริงอีกครั้ง โดยเฉพาะ Telegram permissions และ Cloudflare deployment configuration
