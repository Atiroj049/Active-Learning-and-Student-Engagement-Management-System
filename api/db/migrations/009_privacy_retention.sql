-- DR-07–DR-09. The text lives here, not in the code: publish a new version with `npm run publish-notice`.
CREATE TABLE privacy_notices (
  version         text PRIMARY KEY,
  content         text NOT NULL CHECK (content <> ''),
  effective_date  date NOT NULL,
  is_current      boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX privacy_notices_current ON privacy_notices (is_current) WHERE is_current;

CREATE TABLE privacy_acknowledgements (
  account_ref      text NOT NULL REFERENCES accounts(ref),
  notice_version   text NOT NULL REFERENCES privacy_notices(version),
  acknowledged_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_ref, notice_version)
);

-- DR-04: files to remove from disk after the transaction that dropped their rows; a leftover is retried when the API starts
CREATE TABLE files_to_delete (
  storage_key  text PRIMARY KEY,
  added_at     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO privacy_notices (version, effective_date, is_current, content) VALUES ('0.1-ร่าง', '2026-12-24', true, $notice$**ฉบับร่างสำหรับทดสอบระบบ** ยังไม่ใช่ประกาศที่ใช้จริง หัวข้อที่เขียนว่า "รอระบุ" ต้องกรอกและอนุมัติก่อนใช้กับข้อมูลจริง

## ข้อมูลที่ระบบเก็บ
- ข้อมูลบัญชี ได้แก่ รหัสอ้างอิง ชื่อที่ใช้แสดง และบทบาทในระบบ
- ข้อมูลการร่วมกิจกรรมของนักศึกษา ได้แก่ การลงทะเบียน การเข้าร่วมแต่ละวัน ชั่วโมง หลักฐานอ้างอิง ประวัติการแก้ไข และคำตอบ Reflection
- ข้อมูลการทำงานของผู้จัดและผู้บันทึก ได้แก่ ผู้ที่บันทึก แก้ไข รับรอง หรือลบข้อมูล และเวลาที่ทำ
- การรับทราบประกาศนี้ ได้แก่ รหัสอ้างอิง รุ่นของประกาศ และเวลาที่กด

## วัตถุประสงค์
- จัดกิจกรรม รับลงทะเบียน และบันทึกการเข้าร่วมกับชั่วโมงกิจกรรม
- ให้นักศึกษาตรวจประวัติและชั่วโมงของตนเอง
- สรุปผลและจัดทำรายงานกิจกรรมเพื่อปรับปรุงการจัดกิจกรรมของหลักสูตร

## ระยะเวลาเก็บ
ข้อมูลรายบุคคลและไฟล์หลักฐานของแต่ละกิจกรรมเก็บไว้ 4 ปีหลังวันสุดท้ายของกิจกรรม เมื่อครบกำหนดผู้จัดลบข้อมูลได้ รายงานที่มีเฉพาะข้อมูลรวมเก็บไว้ต่อได้

## ผู้ที่เห็นข้อมูล
- นักศึกษาเห็นข้อมูลรายบุคคลของตนเองเท่านั้น
- ผู้จัดเห็นข้อมูลของผู้ลงทะเบียนในกิจกรรมที่ตนรับผิดชอบ ผู้บันทึกเห็นเฉพาะข้อมูลที่ใช้บันทึกการเข้าร่วมในกิจกรรมที่ได้รับมอบสิทธิ์
- ระบบ P1+P2 ของหลักสูตรได้รับเฉพาะข้อมูลรวมระดับกิจกรรม ไม่มีรหัส ชื่อ หรือคำตอบรายบุคคล

## สิทธิของเจ้าของข้อมูล
ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 คุณขอเข้าถึงและขอสำเนา ขอแก้ไขให้ถูกต้อง ขอลบ ขอให้ระงับการใช้ คัดค้านการเก็บหรือใช้ข้อมูล และร้องเรียนต่อหน่วยงานที่กำกับดูแลได้ ภายใต้เงื่อนไขที่กฎหมายกำหนด

## ผู้รับผิดชอบข้อมูลและช่องทางติดต่อ
- ผู้รับผิดชอบข้อมูล: รอระบุ (TBD-06)
- ช่องทางติดต่อ: รอระบุ (TBD-06)
$notice$);
