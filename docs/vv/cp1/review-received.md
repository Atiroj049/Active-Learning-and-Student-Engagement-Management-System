# CP1 ข้อบกพร่องใน SRS ของทีมเราที่ได้รับจากการ inspection

## 1. ข้อมูลการตรวจที่ได้รับ

- **ทีมผู้ตรวจ:** T06
- **รายงานวันที่ 11 ธันวาคม 2569:** [Issue #6](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/6) 
- **SRS ที่ถูกตรวจ:** ฉบับ 1.0 วันที่ 6 ธันวาคม 2569; baseline คือ [srs-v1.0](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/tree/srs-v1.0) (commit [495d269](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/commit/495d269e1d80b1a57dbc0c76de82080003463d17)) ตรวจในคาบ ENGSE601 ครั้งที่ 3 วันที่ 8 ธันวาคม 2569
- **ฉบับแก้ 1.1 วันที่ 12 ธันวาคม 2569:** [Word](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/blob/srs-v1.1/docs/srs/SRS-T07.docx) · [PDF](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/blob/srs-v1.1/docs/srs/SRS-T07.pdf) (commit [7f44549](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/commit/7f44549e280211afaf1b45e0860df57a8764672d) จาก [PR #26](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/pull/26) ที่ปิด issue #7–#25; tag [srs-v1.1](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/tree/srs-v1.1) วันที่ 12 ธันวาคม 2569 ณ commit `7f44549`)
- **ผลสรุปของ T06:** ยอมรับเมื่อแก้แล้วตรวจยืนยัน

## 2. การจัดการข้อบกพร่องทีละข้อ

| รหัสของผู้ตรวจ | issue ของทีมเรา | ความรุนแรง | ผลการพิจารณา | สิ่งที่แก้ใน SRS ฉบับ 1.1 | ผู้แก้ |
|---|---|---|---|---|---|
| G-01 | [#7](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/7) | critical | แก้แล้ว · ระยะเวลาเก็บรักษาย้ายเป็น TBD-06 | DR-04 เขียนใหม่เป็นพฤติกรรมระบบ: ผู้จัดลบข้อมูลรายบุคคลและไฟล์หลักฐานเมื่อครบระยะเวลาเก็บรักษา และบันทึกผู้ดำเนินการกับเวลา ทวนสอบเปลี่ยนจาก I เป็น T · เพิ่มสิทธิ์การลบในภาคผนวก ง · ตัวเลขระยะเวลาเก็บรอผู้ตัดสินใน TBD-06 ภายในสิ้นสัปดาห์ที่ 14 | อติโรจน์ |
| G-02 | [#8](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/8) | major | แก้แล้ว | P5-FR01.02 ตัดคำว่า "ตามที่มี" และระบุว่าบังคับกรอกเลขอ้างอิงการอนุมัติเมื่อผู้จัดระบุว่ากิจกรรมต้องขออนุมัติ และเว้นว่างได้เมื่อไม่ต้องขออนุมัติ | อติโรจน์ |
| G-03 | [#9](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/9) | major | แก้แล้ว | P5-FR01.04 ระบุชั่วโมงสูงสุดต่อคนต่อวันเป็นจำนวนเต็ม 1–9 ไม่เกินกำหนดการ ตามประกาศ มทร.ล้านนา 2567 ข้อ 8 และตัดคำว่า "เงื่อนไข" · เพิ่ม P5-FR01.07 กรณีค่าไม่ผ่าน · เพิ่ม ASM-03 และ BRL-12 · ชนิดข้อมูลระดับคอลัมน์ไปอยู่ในเอกสารออกแบบฐานข้อมูล | อติโรจน์ |
| G-04 | [#10](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/10) | major | แก้แล้ว | P5-FR02.01 ระบุว่าผู้จัดเปิดหรือปิดรับด้วยตนเอง และสถานะใหม่มีผลกับคำขอที่ระบบได้รับหลังเวลาที่เปลี่ยน | อติโรจน์ |
| G-05 | [#11](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/11) | major | แก้แล้ว | P5-FR02.04 แสดงว่ากิจกรรมปิดรับแล้ว · P5-FR02.05 แสดงว่าไม่พบข้อมูลนักศึกษา · P5-FR02.03 มีเกณฑ์ยอมรับ "แจ้งว่าลงทะเบียนแล้ว" อยู่แล้ว · P5-FR02.02 ไม่มีการแจ้งจึงไม่แก้ · ถ้อยคำข้อความจริงอยู่ในเอกสารออกแบบ UI | อติโรจน์ |
| G-06 | [#12](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/12) | major | แก้แล้ว | เติม "(รองรับโดย …)" ท้าย BRL-01–BRL-11 ทุกข้อ และเพิ่ม BRL-12–13 พร้อมรหัสที่รองรับ · นิยาม P5-BR01–03 ในตารางที่ 1 | อติโรจน์ |
| G-07 | [#13](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/13) | major | แก้แล้ว | P5-N03 ระบุ 3 หน้าที่วัด (รายการกิจกรรม รายชื่อผู้ลงทะเบียน สรุปกิจกรรม) จุดเริ่มและจุดสิ้นสุดการวัด และอ้างสเปกเครื่องตาม TBD-04 ซึ่งต้องตัดสินภายในสิ้นสัปดาห์ที่ 12 | อติโรจน์ |
| G-08 | [#14](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/14) | major | แก้แล้ว | ภาคผนวก ข ประเด็นค้างแต่ละข้อ มีผู้ตัดสิน 1 ราย และกำหนดเวลาเป็นสัปดาห์ตามแผน 16 สัปดาห์ในตารางที่ 19 ของ SE02 (TBD-01, 02 สัปดาห์ที่ 2 · TBD-09 สัปดาห์ที่ 4 · TBD-03 สัปดาห์ที่ 6 · TBD-05, 06 เกณฑ์ไฟล์, 07 สัปดาห์ที่ 10 · TBD-04, 08 สัปดาห์ที่ 12 · TBD-06 ระยะเวลาเก็บ สัปดาห์ที่ 14) | อติโรจน์ |
| G-09 | [#15](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/15) | minor | แก้แล้ว | ย้าย P5-N02.01 และ P5-N02.02 ไปต่อจาก P5-N02 ในตารางที่ 24 | อติโรจน์ |
| G-10 | [#16](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/16) | minor | แก้แล้ว | ย้ายแถว P5-FR06.06 ไปต่อจาก P5-FR06.05 และ P5-N02.01–02 ไปต่อจาก P5-N02 ในตารางที่ 25 | อติโรจน์ |

หมายเหตุ G-01: ใน issue #6 ทีม T06 วางคอลัมน์ "ปัญหาที่พบ" ของ G-01 ซ้ำกับข้อความของ G-02 ทีมเราจึงยึดคำอธิบายของข้อเดียวกันใน issue #5 (G-11: ระยะเวลาเก็บรักษาและการลบข้อมูลส่วนบุคคลยังค้างใน TBD-06) ซึ่งตรงกับตำแหน่ง DR-04/TBD-06 และ Q15 ที่ระบุไว้

## 3. สรุปผล

- ได้รับทั้งหมด (critical / major / minor / รวม): 1 / 7 / 2 / 10
- แก้แล้ว / ไม่แก้พร้อมเหตุผล / ย้ายเป็นประเด็นค้าง (ภาคผนวก ข): 9 / 0 / 1 (G-01 ส่วนระยะเวลาเก็บรักษา → TBD-06)
- ข้อบกพร่องที่ทีมพบเองเพิ่มระหว่างแก้ (ถ้าไม่มี เขียนว่าไม่มี): คำว่า "ตรวจสอบครบ" ไม่มีนิยาม (เพิ่มนิยามสถานะรายการชั่วโมงในตารางที่ 1 และ P5-FR03.08) · P5-FR03.05 มี 2 พฤติกรรม (แยก P5-FR03.06) · ไม่มี FR มอบหรือถอนสิทธิ์ผู้บันทึก (เพิ่ม P5-FR03.09) · P5-N02, N02.01 และ N02.02 ซ้ำกับ P5-CFR01.04, CFR01.03 และ FR03.03 (ให้ทวนสอบผ่าน CFR/FR ตาม Master N02) · P5-N05 มี 2 พฤติกรรม (แยก N05.01–02) · P5-N07 บอกวิธีสร้าง (ย้ายไป CON-06) · ไม่มี NFR ความปลอดภัยเซสชัน (เพิ่ม P5-N08) · ข้อบกพร่องเพิ่มจาก AI รอบสอง 9 ข้อ บันทึกในหัวข้อ 4
- ปิด issue ส่งผลของทีมผู้ตรวจแล้ว พร้อมความเห็นสรุปการแก้ (ลิงก์ความเห็น): [ความเห็นปิด Issue #6](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/6#issuecomment-7663112839)

## 4. รอบ AI ตรวจ SRS ของทีมเอง

- AI ที่ใช้ และวันที่: Claude ตรวจรอบสองตามบัตรคำสั่ง AI รอบสอง 12 ธ.ค. 2569 
- ส่วนของ SRS ฉบับ 1.0 ที่ส่งให้ AI: ส่งไฟล์ SRS-T07.docx ฉบับ 1.0 ทั้งเล่ม AI ใช้เฉพาะหัวข้อ 1.3, 2–6 และภาคผนวก ก–ง ไม่ใช้หน้าปกและรายชื่อ
- ข้อจำกัด: AI เห็นผลตรวจของ T06 ก่อนตรวจ จึงไม่ใช่การตรวจแบบอิสระ (blind) และเน้นชี้ข้อที่ยังไม่มีในผลของ T06 ทำให้ไม่มีข้อที่ตรงกัน

| รหัส | ตำแหน่ง | AI ชี้ว่า | ข้อในรายการตรวจ | ตรงกับข้อของทีมผู้ตรวจ | ทีมตัดสิน | เหตุผลของทีม | issue หรือรหัสประเด็นค้าง |
|---|---|---|---|---|---|---|---|
| A-01 | ตาราง 2, ตาราง 7–13, ภาคผนวก ก | รหัส P5-BR01–03 และ MBR01/MBR08 ที่ใช้เป็นที่มา ไม่ได้นิยามในเอกสาร | Q13 | ใกล้เคียง G-06 (คนละประเด็น) | ยืนยัน · major | BR นิยามไว้ใน SE02 เท่านั้น ผู้อ่าน SRS อย่างเดียวจึงสอบย้อนไม่ได้ | [#17](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/17) |
| A-02 | DR-03, SI-03, P5-FR06.03 | ไม่บอกว่าชุดหลักฐานที่ส่ง P1 มีข้อมูลรายบุคคลอะไร และ P1 เก็บนานเท่าไร | Q15 | ใกล้เคียง G-01 (คนละประเด็น) | ยืนยัน · critical | ขาดข้อกำหนดเรื่องข้อมูลส่วนบุคคลที่ส่งออกนอกระบบ ใช้ระดับเดียวกับที่ทีมให้ข้อลักษณะนี้ตอนตรวจ T08 | [#18](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/18) |
| A-03 | P5-FR02.02, BRL-03 | ไม่มีจำนวนรับสูงสุดหรือคุณสมบัติผู้ลงทะเบียน | Q10 | – | ยืนยัน · major | ผู้จัดทำกำหนดให้ผู้จัดกรอกจำนวนรับสูงสุดต่อกิจกรรม แต่ SRS ยังไม่มีข้อกำหนดนี้และกรณีรับเต็ม ส่วนชนิดของเกณฑ์ผู้เข้าร่วมยังต้องยืนยันกับผู้จัดกิจกรรม จึงแยกเป็น TBD-09 | [#19](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/19) (เกณฑ์: TBD-09) |
| A-04 | P5-FR03.02 | ไม่บอกว่าตรวจค่าอะไร และทำอย่างไรเมื่อไม่ผ่าน | Q4 | – | ยืนยัน · major | ทีมตัดสินแล้ว 9 ธ.ค. ว่าใช้ประกาศ มทร.ล้านนา 2567 (≥1 ชม. และ ≤9 ชม./วัน) แต่ SRS ยังไม่ได้เขียนกฎและผลเมื่อไม่ผ่าน | [#20](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/20) |
| A-05 | P5-FR04.03 | "ข้อความหรือรุ่นคำถาม" ทดสอบได้สองแบบ | Q3 | – | ยืนยัน · major | คำว่า "หรือ" ทำให้ข้อนี้มีสองความหมาย แก้ถ้อยคำได้ทันทีโดยไม่ต้องรอ TBD-03 | [#21](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/21) |
| A-06 | P5-N06.02 | ไม่ระบุว่ารอกี่วินาทีจึงนับว่าหมดเวลา | Q12 | – | ยืนยัน · minor | ขาดตัวเลขเดียวที่ทำให้ทดสอบกรณีหมดเวลาได้ ส่วนรหัส 401/403/422/409 วัดได้แล้ว | [#22](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/22) |
| A-07 | UI-01 | ไม่ระบุว่า "งานหลัก" คือหน้าไหน และใช้อะไรตัดสินว่า "ถูกตัด" | Q3 | – | ยืนยัน · minor | ผู้ทดสอบสองคนจะเลือกหน้าและเกณฑ์ต่างกัน | [#23](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/23) |
| A-08 | SI-04 | ไม่บอกว่าใครเปิดใช้ P6 และเมื่อปิดอยู่ผู้ใช้เห็นอะไร | Q4 | – | ไม่ใช่ข้อบกพร่อง | ข้อนี้เป็นระดับ C และ TBD-07 รวบรวมเงื่อนไขการใช้งานกับวิธีเปิดลิงก์ P6 พร้อมผู้รับผิดชอบไว้แล้ว | TBD-07 |
| A-09 | ตาราง 1 | ตาราง 1 ไม่นิยาม IF01, IF09, activity_id และ MBR | Q11 | – | ยืนยัน · minor | คำเหล่านี้ใช้หลายหัวข้อแต่ไม่มีนิยาม (ใกล้เคียง A-01) | [#24](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/24) |
| A-10 | P5-FR05.03 | ไม่บอกว่าใครกำหนดช่วงเวลารวมยอด และค่าเริ่มต้นคืออะไร | Q4 | – | ยืนยัน · minor | ถ้าไม่มีค่าเริ่มต้น ผลรวมที่คาดไว้ในกรณีทดสอบจะกำหนดไม่ได้ | [#25](https://github.com/Atiroj049/Active-Learning-and-Student-Engagement-Management-System/issues/25) |

- สรุป (AI ชี้ / ยืนยัน: ตรงกับข้อของทีมผู้ตรวจ + ข้อใหม่ / ไม่ใช่ข้อบกพร่อง / ถามเจ้าของระบบ): AI ชี้ 10 / ยืนยัน 9 (ตรงกับข้อของทีมผู้ตรวจ 0 + ข้อใหม่ 9) / ไม่ใช่ข้อบกพร่อง 1 / ถามเจ้าของระบบ 0 (ส่วนเกณฑ์ผู้เข้าร่วมของ A-03 ย้ายเป็น TBD-09)
- ข้อที่ทีมผู้ตรวจพบแต่ AI ไม่ชี้ 1 ข้อ และเหตุที่ AI พลาด: G-04 (#10) P5-FR02.01 ไม่บอกว่าเปิดปิดรับด้วยตนเองหรือตั้งเวลา และไม่บอกผลเมื่อปิดรับระหว่างที่นักศึกษากำลังทำรายการ · เหตุที่พลาด: ข้อความของ FR02.01 ไม่มีคำกำกวมหรือตัวเลขที่ขาดให้เห็น AI ตรวจจากถ้อยคำที่มีอยู่ตามรายการตรวจ จึงไม่ได้ไล่สถานการณ์ด้านเวลาที่เอกสารไม่ได้เขียนไว้ เช่น การเปลี่ยนสถานะระหว่างคำขอที่กำลังทำงานอยู่ ข้อนี้ต้องใช้ผู้ตรวจที่นึกภาพการใช้งานจริง
